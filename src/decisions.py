#!/usr/bin/env python3
"""
decisions.py — Juez Decisions de la vía jerárquica (plan 0.4.0 §7).
Espejo del core TS (app/core/decisions.ts).

Implementa el juez de bloque de la orquestación jerárquica sobre la
Gemini Decisions API (POST /v1beta/decisions, misma API key que
Gemini): una llamada por bloque con el bloque fuente y el resumen
candidato como entrada compartida etiquetada y dos preguntas tipadas
— fidelidad (noul) y cobertura (score) — cuyos números se umbralean
en código. La API no genera texto: devuelve probabilidades
calibradas, sin motivos.

El juez asesora, nunca bloquea: cualquier error de la API (red,
HTTP, respuesta malformada) deja pasar el bloque y queda contado
en el log; solo un veredicto numérico por debajo de los umbrales
suspende (y la orquestación regenera ese bloque una sola vez).
Ante un 429, degradación elegante: se reintenta como máximo
_MAX_429_RETRIES veces y cada reintento vuelve a pasar por el
TokenPacer, así que el backoff es la propia rodaja TPM de la
llamada; si el juez sigue sin responder, el bloque o resumen
procede sin juzgar, contado como un error más.
"""

import json
import logging
import math
import threading
import time
from collections.abc import Callable

import requests

try:
    from .summarizer import BlockJudge, DetailedJudge, JudgeVerdict
except ImportError:
    from src.summarizer import BlockJudge, DetailedJudge, JudgeVerdict

log = logging.getLogger("decisions")

DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions"
DECISIONS_MODEL = "gemini-decision-2"

_REQUEST_TIMEOUT_SECONDS = 45

# Reintentos acotados ante un 429 del juez: sin tormentas de llamadas.
_MAX_429_RETRIES = 2

# P(sí) mínima de fidelidad: el resumen solo afirma lo que el bloque sostiene.
FAITHFULNESS_MIN = 0.7
# Media mínima de cobertura sobre la rúbrica de 0 a 3 (punto medio entre
# «faltan varios puntos importantes» y «cubre la mayoría»).
COVERAGE_MIN_SCORE = 1.5
COVERAGE_LEVELS = [
    "Omits most key points of the source block; only a minor part is covered.",
    "Covers some key points, but several important ones are missing.",
    "Covers most key points; only minor details are missing.",
    "Covers all key points of the source block.",
]

# En Free el cuello del juez es TPM (50.000/min), no RPM: el pacing
# presupuesta 40.000 TPM (margen del 20 %) y cada llamada consume
# una rodaja de tiempo proporcional a sus tokens estimados.
_TPM_BUDGET = 40_000
_CHARS_PER_TOKEN = 4


class TokenPacer:
    """
    Como el Pacer de summarizer.py, pero la rodaja entre arranques la
    fija el coste estimado de cada llamada: dos llamadas no pueden
    arrancar más cerca de lo que la primera necesita para que la suma
    en cualquier ventana de un minuto no supere el presupuesto TPM.
    Reloj y sueño inyectables para fijarlo con tests.
    """

    def __init__(self, sleep=time.sleep, now=time.monotonic):
        self._sleep = sleep
        self._now = now
        self._next_start = 0.0
        self._lock = threading.Lock()

    def wait(self, estimated_tokens: int) -> None:
        interval = (estimated_tokens / _TPM_BUDGET) * 60.0
        with self._lock:
            t = self._now()
            start = max(t, self._next_start)
            self._next_start = start + interval
            delay = start - t
        if delay > 0:
            self._sleep(delay)


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _build_judge_body(block: str, block_summary: str) -> dict:
    return {
        "model": DECISIONS_MODEL,
        "input": [
            {"type": "text", "text": f"SOURCE BLOCK:\n{block}\n"},
            {"type": "text", "text": f"CANDIDATE SUMMARY:\n{block_summary}"},
        ],
        "questions": {
            "faithfulness": {
                "type": "noul",
                "instructions": (
                    "Is every claim in the CANDIDATE SUMMARY supported by "
                    "the SOURCE BLOCK?"
                ),
                "criteria": {
                    "true_description": (
                        "Every fact, figure, name, and claim in the candidate "
                        "summary appears in or follows directly from the "
                        "source block."
                    ),
                    "false_description": (
                        "The candidate summary states facts, figures, names, "
                        "or claims that the source block does not support."
                    ),
                },
            },
            "coverage": {
                "type": "score",
                "instructions": (
                    "How completely does the CANDIDATE SUMMARY cover the "
                    "key points of the SOURCE BLOCK?"
                ),
                "criteria": list(COVERAGE_LEVELS),
            },
        },
    }


def create_detailed_judge(
    api_key: str,
    log_fn: Callable[[str], None] | None = None,
    sleep=time.sleep,
    now=time.monotonic,
) -> DetailedJudge:
    """
    Factoría del juez detallado: como create_block_judge, pero el
    veredicto lleva las dos puntuaciones, para que la orquestación
    pueda entregar el candidato de mejor puntuación entre el original
    y el regenerado (jerarquía completa del juez). Ante un error de
    la API el veredicto es aprobado sin puntuaciones: el error nunca
    suspende.
    """
    if log_fn is None:
        log_fn = log.warning
    pacer = TokenPacer(sleep=sleep, now=now)
    state = {"errors": 0}
    lock = threading.Lock()

    def _error_verdict(e: Exception, block_index: int) -> JudgeVerdict:
        with lock:
            state["errors"] += 1
            errors = state["errors"]
        log_fn(
            f"Juez Decisions: error {errors} en el bloque {block_index + 1} "
            f"({e}); el bloque sigue igualmente"
        )
        return JudgeVerdict(True, None, None)

    def judge(block: str, block_summary: str, block_index: int) -> JudgeVerdict:
        body = _build_judge_body(block, block_summary)
        estimated = math.ceil(
            len(json.dumps(body, ensure_ascii=False)) / _CHARS_PER_TOKEN
        )
        retries_429 = 0
        while True:
            try:
                pacer.wait(estimated)
                resp = requests.post(
                    DECISIONS_URL,
                    json=body,
                    headers={"x-goog-api-key": api_key},
                    timeout=_REQUEST_TIMEOUT_SECONDS,
                )
                if resp.status_code == 429 and retries_429 < _MAX_429_RETRIES:
                    retries_429 += 1
                    log_fn(
                        f"Juez Decisions: 429 en el bloque {block_index + 1}; "
                        f"reintento {retries_429}/{_MAX_429_RETRIES} con backoff TPM"
                    )
                    continue
                if not 200 <= resp.status_code < 300:
                    raise RuntimeError(f"Decisions HTTP {resp.status_code}")
                data = resp.json()
            except Exception as e:
                return _error_verdict(e, block_index)
            break
        try:
            answers = data.get("answers") if isinstance(data, dict) else None
            faithfulness = (
                answers.get("faithfulness") if isinstance(answers, dict) else None
            )
            coverage = answers.get("coverage") if isinstance(answers, dict) else None
            if (
                not isinstance(faithfulness, dict)
                or faithfulness.get("type") != "noul"
                or not _is_number(faithfulness.get("noul"))
                or not isinstance(coverage, dict)
                or coverage.get("type") != "score"
                or not _is_number(coverage.get("score"))
            ):
                raise RuntimeError("Decisions respuesta malformada")
        except Exception as e:
            return _error_verdict(e, block_index)
        approved = (
            faithfulness["noul"] >= FAITHFULNESS_MIN
            and coverage["score"] >= COVERAGE_MIN_SCORE
        )
        if not approved:
            log_fn(
                f"Juez Decisions: bloque {block_index + 1} suspenso "
                f"(fidelidad {faithfulness['noul']}, cobertura {coverage['score']})"
            )
        return JudgeVerdict(approved, faithfulness["noul"], coverage["score"])

    return judge


def create_block_judge(
    api_key: str,
    log_fn: Callable[[str], None] | None = None,
    sleep=time.sleep,
    now=time.monotonic,
) -> BlockJudge:
    """
    Factoría del juez de bloque: dada la API key, devuelve el juez
    booleano listo para los bloques de la vía jerárquica (espejo del
    createBlockJudge del core TS).
    """
    detailed = create_detailed_judge(api_key, log_fn=log_fn, sleep=sleep, now=now)

    def judge(block: str, block_summary: str, block_index: int) -> bool:
        return detailed(block, block_summary, block_index).approved

    return judge


def compose_judge(api_key: str) -> DetailedJudge | None:
    """
    Juez por defecto de los flujos reales (bot y pipeline): si no hay
    clave o la composición falla, devuelve None y el flujo procede
    sin juez — el juez asesora, nunca bloquea.
    """
    if not api_key:
        return None
    try:
        return create_detailed_judge(api_key)
    except Exception as e:
        log.warning(f"Juez Decisions no disponible ({e}); se procede sin juez")
        return None
