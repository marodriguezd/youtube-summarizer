#!/usr/bin/env python3
"""
decisions.py — Juez Decisions de la vía jerárquica (plan 0.4.0 §7).
Espejo del core TS (app/core/decisions.ts).

Implementa los jueces de la orquestación sobre la Gemini Decisions
API (POST /v1beta/decisions, misma API key que Gemini): el detallado
de bloque y de salida (create_detailed_judge) y el de formato
(create_format_judge), todos sobre el mismo núcleo de llamada
(_request_scores): una llamada por juicio con la fuente y el
candidato como entrada compartida etiquetada y dos preguntas
tipadas — fidelidad (noul) y cobertura (score) — cuyos números se
umbralean en código. La API no genera texto: devuelve
probabilidades calibradas, sin motivos.

El juez asesora, nunca bloquea: cualquier error de la API (red,
HTTP, respuesta malformada) deja pasar lo juzgado y queda contado
en el log; solo un veredicto numérico por debajo de los umbrales
suspende (y la orquestación regenera una sola vez). Ante un 429,
degradación elegante: se reintenta como máximo _MAX_429_RETRIES
veces y cada reintento vuelve a pasar por el TokenPacer, así que el
backoff es la propia rodaja TPM de la llamada; si el juez sigue sin
responder, lo juzgado procede sin juzgar, contado como un error
más. Quien compone varios jueces (compose_judges) les inyecta UN
solo TokenPacer: un único presupuesto TPM por vídeo.
"""

import json
import logging
import math
import threading
import time
from collections.abc import Callable
from typing import NamedTuple

import requests

try:
    from .gemini import GENERATION_MAX_OUTPUT_TOKENS
except ImportError:
    from src.gemini import GENERATION_MAX_OUTPUT_TOKENS

log = logging.getLogger("decisions")

# Juez de bloque de la vía jerárquica: contrasta el resumen de un
# bloque contra su fuente y devuelve si lo aprueba. La implementación
# sobre la Decisions API vive en src/decisions.py (create_block_judge).
BlockJudge = Callable[[str, str, int], bool]


class JudgeVerdict(NamedTuple):
    """
    Veredicto detallado de un juez: aprobación y las dos puntuaciones
    (None si el juez no pudo puntuar, p. ej. por un error de la API,
    que nunca suspende). Lo usa la jerarquía completa del juez
    (decisión de Miguel, 17 dic): el resumen de la vía corta y la
    síntesis final también se juzgan, con una regeneración como
    máximo, y se entrega el candidato de mejor puntuación.
    """

    approved: bool
    faithfulness: float | None
    coverage: float | None


# Juez detallado: (fuente, candidato, índice) -> JudgeVerdict.
DetailedJudge = Callable[[str, str, int], JudgeVerdict]


# Juez de formato (opción A): (fuente, salida formateada) -> veredicto
# con puntuaciones, o None si la API falló (error ≠ suspenso: la
# salida procede sin juzgar). Espejo del FormatJudge del core TS; la
# implementación sobre Decisions vive en src/decisions.py
# (create_format_judge).
FormatJudge = Callable[[str, str], JudgeVerdict | None]


# Tope de salida de cada resumen de bloque: es el tope de generación
# compartido (gemini.GENERATION_MAX_OUTPUT_TOKENS, 8192); la salida
# visible la sigue acotando el formato de extracción (12 puntos x 240
# caracteres) y el margen extra es sitio para el pensamiento MEDIUM.
BLOCK_MAX_OUTPUT_TOKENS = GENERATION_MAX_OUTPUT_TOKENS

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
# Los mismos niveles con el sustantivo genérico «source»: los usan
# los jueces cuya fuente no es un bloque (el de formato), como los
# OUTPUT_COVERAGE_LEVELS del core TS.
OUTPUT_COVERAGE_LEVELS = [
    "Omits most key points of the source; only a minor part is covered.",
    "Covers some key points, but several important ones are missing.",
    "Covers most key points; only minor details are missing.",
    "Covers all key points of the source.",
]

# En Free el cuello del juez es TPM (50.000/min), no RPM: el pacing
# presupuesta 40.000 TPM (margen del 20 %) y cada llamada consume
# una rodaja de tiempo proporcional a sus tokens estimados.
# Caracteres por token del estimador: 3,6, la calibración medida
# con countTokens el 2 ene 2027 (la misma de blocks.py; el 4
# anterior infraestimaba los tokens ~10 %).
_TPM_BUDGET = 40_000
_CHARS_PER_TOKEN = 3.6


class TokenPacer:
    """
    Como el Pacer de gemini.py, pero la rodaja entre arranques la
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


def _build_judge_body(
    source: str, candidate: str, heading: str, noun: str, levels: list
) -> dict:
    return {
        "model": DECISIONS_MODEL,
        "input": [
            {"type": "text", "text": f"{heading}:\n{source}\n"},
            {"type": "text", "text": f"CANDIDATE SUMMARY:\n{candidate}"},
        ],
        "questions": {
            "faithfulness": {
                "type": "noul",
                "instructions": (
                    f"Is every claim in the CANDIDATE SUMMARY supported by "
                    f"the {heading}?"
                ),
                "criteria": {
                    "true_description": (
                        "Every fact, figure, name, and claim in the candidate "
                        f"summary appears in or follows directly from the {noun}."
                    ),
                    "false_description": (
                        "The candidate summary states facts, figures, names, "
                        f"or claims that the {noun} does not support."
                    ),
                },
            },
            "coverage": {
                "type": "score",
                "instructions": (
                    f"How completely does the CANDIDATE SUMMARY cover the "
                    f"key points of the {heading}?"
                ),
                "criteria": list(levels),
            },
        },
    }


def _request_scores(
    api_key: str,
    source: str,
    candidate: str,
    heading: str,
    noun: str,
    levels: list,
    pacer: TokenPacer,
    log_fn: Callable[[str], None],
    subject: str,
) -> tuple[float, float]:
    """
    Núcleo compartido de los jueces: pacing por TPM (la rodaja la
    fija el coste estimado de la llamada), petición a Decisions con
    reintentos acotados ante 429 y parseo de las dos respuestas
    tipadas. Devuelve (fidelidad, cobertura); ante cualquier error
    (red, HTTP, 429 persistente, respuesta malformada) lanza, y cada
    factoría decide cómo degradar.
    """
    body = _build_judge_body(source, candidate, heading, noun, levels)
    estimated = math.ceil(len(json.dumps(body, ensure_ascii=False)) / _CHARS_PER_TOKEN)
    retries_429 = 0
    while True:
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
                f"Juez Decisions: 429 en {subject}; "
                f"reintento {retries_429}/{_MAX_429_RETRIES} con backoff TPM"
            )
            continue
        if not 200 <= resp.status_code < 300:
            raise RuntimeError(f"Decisions HTTP {resp.status_code}")
        data = resp.json()
        break
    answers = data.get("answers") if isinstance(data, dict) else None
    faithfulness = answers.get("faithfulness") if isinstance(answers, dict) else None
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
    return faithfulness["noul"], coverage["score"]


def create_detailed_judge(
    api_key: str,
    log_fn: Callable[[str], None] | None = None,
    sleep=time.sleep,
    now=time.monotonic,
    pacer: TokenPacer | None = None,
) -> DetailedJudge:
    """
    Factoría del juez detallado: como create_block_judge, pero el
    veredicto lleva las dos puntuaciones, para que la orquestación
    pueda entregar el candidato de mejor puntuación entre el original
    y el regenerado (jerarquía completa del juez). Ante un error de
    la API el veredicto es aprobado sin puntuaciones: el error nunca
    suspende. Con `pacer` inyectado, comparte el presupuesto TPM con
    los demás jueces de la composición; sin él, crea el suyo.
    """
    if log_fn is None:
        log_fn = log.warning
    if pacer is None:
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
        try:
            faithfulness, coverage = _request_scores(
                api_key,
                block,
                block_summary,
                "SOURCE BLOCK",
                "source block",
                COVERAGE_LEVELS,
                pacer,
                log_fn,
                f"el bloque {block_index + 1}",
            )
        except Exception as e:
            return _error_verdict(e, block_index)
        approved = faithfulness >= FAITHFULNESS_MIN and coverage >= COVERAGE_MIN_SCORE
        if not approved:
            log_fn(
                f"Juez Decisions: bloque {block_index + 1} suspenso "
                f"(fidelidad {faithfulness}, cobertura {coverage})"
            )
        return JudgeVerdict(approved, faithfulness, coverage)

    return judge


def create_block_judge(
    api_key: str,
    log_fn: Callable[[str], None] | None = None,
    sleep=time.sleep,
    now=time.monotonic,
    pacer: TokenPacer | None = None,
) -> BlockJudge:
    """
    Factoría del juez de bloque: dada la API key, devuelve el juez
    booleano listo para los bloques de la vía jerárquica (espejo del
    createBlockJudge del core TS).
    """
    detailed = create_detailed_judge(
        api_key, log_fn=log_fn, sleep=sleep, now=now, pacer=pacer
    )

    def judge(block: str, block_summary: str, block_index: int) -> bool:
        return detailed(block, block_summary, block_index).approved

    return judge


def create_format_judge(
    api_key: str,
    log_fn: Callable[[str], None] | None = None,
    sleep=time.sleep,
    now=time.monotonic,
    pacer: TokenPacer | None = None,
) -> FormatJudge:
    """
    Factoría del juez de formato (opción A; espejo del
    createFormatJudge del core TS): mismo núcleo, mismos umbrales y
    textos SOURCE que el juez de salida — la candidata es la salida
    ya formateada — y, como él en TS, devuelve None ante un error de
    la API: la salida procede sin juzgar y el error queda contado.
    """
    if log_fn is None:
        log_fn = log.warning
    if pacer is None:
        pacer = TokenPacer(sleep=sleep, now=now)
    state = {"errors": 0}
    lock = threading.Lock()

    def judge(source: str, formatted_output: str) -> JudgeVerdict | None:
        try:
            faithfulness, coverage = _request_scores(
                api_key,
                source,
                formatted_output,
                "SOURCE",
                "source",
                OUTPUT_COVERAGE_LEVELS,
                pacer,
                log_fn,
                "la salida formateada",
            )
        except Exception as e:
            with lock:
                state["errors"] += 1
                errors = state["errors"]
            log_fn(
                f"Juez Decisions: error {errors} en la salida formateada "
                f"({e}); la salida sigue sin juzgar"
            )
            return None
        approved = faithfulness >= FAITHFULNESS_MIN and coverage >= COVERAGE_MIN_SCORE
        if not approved:
            log_fn(
                f"Juez Decisions: salida formateada suspensa "
                f"(fidelidad {faithfulness}, cobertura {coverage})"
            )
        return JudgeVerdict(approved, faithfulness, coverage)

    return judge


def compose_judges(api_key: str) -> tuple[DetailedJudge | None, FormatJudge | None]:
    """
    Composición de los flujos reales (bot y pipeline): el juez
    detallado (bloques y salida) y el de formato sobre UN MISMO
    TokenPacer — un solo presupuesto TPM por vídeo para todos los
    juicios, como en la composición de la app. Si no hay clave o la
    composición falla, devuelve (None, None) y el flujo procede sin
    jueces — el juez asesora, nunca bloquea.
    """
    if not api_key:
        return None, None
    try:
        pacer = TokenPacer()
        return create_detailed_judge(api_key, pacer=pacer), create_format_judge(
            api_key, pacer=pacer
        )
    except Exception as e:
        log.warning(f"Juez Decisions no disponible ({e}); se procede sin juez")
        return None, None


def compose_judge(api_key: str) -> DetailedJudge | None:
    """
    Juez por defecto de los flujos reales (bot y pipeline): si no hay
    clave o la composición falla, devuelve None y el flujo procede
    sin juez — el juez asesora, nunca bloquea.
    """
    return compose_judges(api_key)[0]
