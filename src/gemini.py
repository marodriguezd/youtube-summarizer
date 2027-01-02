#!/usr/bin/env python3
"""
gemini.py — Transporte Gemini: llamada REST directa a
generateContent (sin google-generativeai, como siempre), cadena de
modelos con fallback, ritmo de generación (Pacer) y presupuesto
global de tiempo por vídeo. Espejo de app/core/gemini.ts.
"""

import logging
import os
import re
import threading
import time
from collections.abc import Callable

import requests

try:
    from .prompt import SUMMARIZER_PROMPT, language_name
    from .verify import (
        SUMMARY_MAX_CHARS,
        SUMMARY_MIN_CHARS,
        clean_result,
        verify_summary,
    )
except ImportError:
    from src.prompt import SUMMARIZER_PROMPT, language_name
    from src.verify import (
        SUMMARY_MAX_CHARS,
        SUMMARY_MIN_CHARS,
        clean_result,
        verify_summary,
    )

# El logger conserva el nombre histórico «summarizer»: lo fijan los
# filtros de log y los tests (assertLogs) de todo el subsistema.
log = logging.getLogger("summarizer")


_SECRET_RE = re.compile(r"(?i)\b(key|api_key|apikey|token|password|secret)=[^&\s\"']+")


def redact_secrets(text: str) -> str:
    """Oculta credenciales (key=…, token=…) de un texto antes de mostrarlo.

    Las excepciones de red pueden arrastrar URLs o parámetros con
    secretos; ningún texto que acabe en un log, en la terminal o en un
    mensaje debe contenerlos.
    """
    return _SECRET_RE.sub(r"\1=***", text)


# Modelo Gemini primario configurable vía .env (por defecto: gemini-3.5-flash-lite)
DEFAULT_GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
FALLBACK_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
]
MODELS_TO_TRY = list(dict.fromkeys([DEFAULT_GEMINI_MODEL, *FALLBACK_MODELS]))
MAX_SUMMARY_ATTEMPTS = 10

# Nivel de pensamiento y tope de salida de las llamadas de resumen
# (decisión de Miguel, 2 ene 2027, a partir del experimento de niveles
# de pensamiento de ese día): el modelo corre por defecto en MINIMAL
# y con el tope histórico de 2048 el nivel MEDIUM truncaba siempre —
# el pensamiento consume ~1.960 tokens y el resumen salía a ~300
# caracteres —; con MEDIUM y tope 8192 aprobó 3/3 y 3/3 en los
# materiales de 3,9K y 8K tokens con las mejores coberturas del
# experimento, y HIGH salió peor. El tope es único y compartido por
# la llamada final y la de bloque: en la de bloque la salida visible
# la sigue tapando el formato de extracción (12 puntos x 240
# caracteres) y el margen extra es sitio para el pensamiento. La
# latencia x5-7 por llamada queda asumida por la misma decisión.
THINKING_LEVEL = "medium"
GENERATION_MAX_OUTPUT_TOKENS = 8192


# Presupuesto global de tiempo por vídeo (auditoría I-P3): sin él, la
# cadena 4 modelos x 10 intentos x 3 reintentos HTTP podía bloquear al
# llamante (el bot es de hilo único) ~110 min con un solo vídeo. Al
# agotarse se corta el trabajo y sube su error claro; la banda es una
# puerta dura (precisión de Miguel, 19 dic): nunca se entrega un
# intento fuera de banda, ni siquiera al agotar el presupuesto.
SUMMARY_TIME_BUDGET_SECONDS = 600


class GeminiModelUnavailable(Exception):
    """Señal interna: el modelo probado devolvió 404. call_gemini() salta al siguiente."""


class VerificationFailedError(RuntimeError):
    """Señal interna: el resumen no superó la verificación tras agotar reintentos con este modelo."""


_GENERATION_RPM = 15
_DEFAULT_MIN_INTERVAL_SECONDS = 60.0 / _GENERATION_RPM
_DEFAULT_CONCURRENCY = 3


def _budget_error() -> RuntimeError:
    return RuntimeError(
        f"Tiempo máximo por vídeo agotado ({SUMMARY_TIME_BUDGET_SECONDS} s) "
        "sin obtener un resumen entregable."
    )


class Pacer:
    """
    Espacia los arranques de generación al ritmo dado: cada wait()
    reserva el siguiente hueco y duerme hasta él si aún no llegó.
    Reloj y sueño inyectables para fijarlo con tests. La reserva es
    atómica (varios hilos de bloque lo comparten); el sueño va fuera
    del cerrojo y, si hay deadline, nunca lo cruza.
    """

    def __init__(
        self,
        min_interval_seconds: float,
        sleep: Callable[[float], None] = time.sleep,
        now: Callable[[], float] = time.monotonic,
    ):
        self._min_interval = min_interval_seconds
        self._sleep = sleep
        self._now = now
        self._next_start = 0.0
        self._lock = threading.Lock()

    def wait(self, deadline: float | None = None) -> None:
        with self._lock:
            t = self._now()
            start = max(t, self._next_start)
            self._next_start = start + self._min_interval
            delay = start - t
        if deadline is not None:
            remaining = deadline - self._now()
            if remaining <= 0:
                raise _budget_error()
            delay = min(delay, remaining)
        if delay > 0:
            self._sleep(delay)


class _CallCounter:
    """Contador de llamadas HTTP de generación, seguro entre hilos."""

    def __init__(self):
        self.calls = 0
        self._lock = threading.Lock()

    def add(self) -> None:
        with self._lock:
            self.calls += 1


def call_gemini(
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str = "es",
    *,
    deadline: float | None = None,
    counter: _CallCounter | None = None,
) -> str:
    """Prueba MODELS_TO_TRY secuencialmente hasta que uno funcione.

    Todo el proceso comparte el presupuesto global
    SUMMARY_TIME_BUDGET_SECONDS: ningún vídeo tarda más que eso.
    `deadline` (time.monotonic) permite a la vía jerárquica imponer
    su propio presupuesto compartido en vez de abrir uno nuevo;
    `counter`, contar las llamadas HTTP de generación que hace.
    """
    if deadline is None:
        deadline = time.monotonic() + SUMMARY_TIME_BUDGET_SECONDS
    last_err: Exception | None = None
    expired = False
    for model in MODELS_TO_TRY:
        if time.monotonic() >= deadline:
            expired = True
            break
        try:
            return _call_gemini_single_model(
                model,
                transcript,
                video_url,
                api_key,
                output_language,
                deadline=deadline,
                counter=counter,
            )
        except Exception as e:
            log.warning(
                f"Modelo {model} falló ({redact_secrets(str(e))}), probando siguiente modelo de la lista fallback"
            )
            last_err = e
    if expired:
        raise _budget_error()
    raise RuntimeError(
        f"Todos los modelos Gemini fallaron. Probados: {MODELS_TO_TRY}. Último error: {redact_secrets(str(last_err))}"
    )


def _call_gemini_single_model(
    model: str,
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str = "es",
    deadline: float | None = None,
    counter: _CallCounter | None = None,
) -> str:
    """Llama a Gemini con UN modelo, preservando la lógica interna de length/http retries.

    `deadline` (time.monotonic) acota TODO el trabajo del modelo: al
    agotarse se corta y sube VerificationFailedError. La banda es una
    puerta dura: ningún camino devuelve un intento fuera de banda.
    """
    # Banda objetivo: 1780-1980 caracteres (89-99 % del límite de 2000 de
    # Discord). El modelo no sabe contar caracteres, así que la convergencia
    # la fuerza el bucle: se reintenta con refuerzo hasta que la medición
    # programática (verify_summary) entra en banda. MAX_SUMMARY_ATTEMPTS es
    # la red de seguridad; si se agota sin entrar en banda, sube
    # VerificationFailedError y call_gemini releva de modelo.
    BAND_MIN = SUMMARY_MIN_CHARS
    BAND_MAX = SUMMARY_MAX_CHARS

    base_prompt = SUMMARIZER_PROMPT.format(
        transcript=transcript,
        video_url=video_url,
        output_language=language_name(output_language),
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    reinforce = ""  # acumulamos refuerzos entre length_attempt para no perderlos

    def _sleep_capped(seconds: float) -> None:
        # Ninguna espera de reintento puede cruzar el presupuesto global.
        if deadline is not None:
            seconds = min(seconds, max(0.0, deadline - time.monotonic()))
        if seconds > 0:
            time.sleep(seconds)

    deadline_hit = False

    for length_attempt in range(1, MAX_SUMMARY_ATTEMPTS + 1):
        if deadline is not None and time.monotonic() >= deadline:
            deadline_hit = True
            break
        prompt = base_prompt + reinforce
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": GENERATION_MAX_OUTPUT_TOKENS,
                "thinkingConfig": {"thinkingLevel": THINKING_LEVEL},
            },
        }

        result = None
        for http_attempt in range(1, 4):
            if deadline is not None and time.monotonic() >= deadline:
                deadline_hit = True
                break
            timeout = 45
            if deadline is not None:
                timeout = min(45, max(1.0, deadline - time.monotonic()))
            try:
                if counter is not None:
                    counter.add()
                resp = requests.post(
                    url,
                    json=payload,
                    timeout=timeout,
                    headers={"x-goog-api-key": api_key},
                )
                if resp.status_code == 404:
                    raise GeminiModelUnavailable(model)
                resp.raise_for_status()
                data = resp.json()
                candidates = data.get("candidates", [])
                if not candidates:
                    if http_attempt < 3:
                        log.warning(
                            f"Gemini sin candidatos (intento {http_attempt}/3), reintentando..."
                        )
                        _sleep_capped(3)
                        continue
                    raise RuntimeError("Gemini respuesta sin candidatos")

                parts = candidates[0].get("content", {}).get("parts", [])
                result = parts[0].get("text", "") if parts else ""
                if "link_placeholder" in result:
                    result = result.replace("link_placeholder", video_url)
                break
            except GeminiModelUnavailable:
                raise
            except requests.exceptions.HTTPError as e:
                code = e.response.status_code
                if code == 404:
                    raise GeminiModelUnavailable(model) from e
                if code in (429, 500, 502, 503, 504) and http_attempt < 3:
                    wait = 10 * (2 ** (http_attempt - 1))
                    log.warning(
                        f"Gemini HTTP {code} (intento {http_attempt}/3), reintento en {wait}s"
                    )
                    _sleep_capped(wait)
                    continue
                raise RuntimeError(
                    f"Gemini HTTP {code}: {redact_secrets(str(e))[:200]}"
                ) from e
            except Exception as e:
                if http_attempt < 3:
                    wait = 10 * (2 ** (http_attempt - 1))
                    log.warning(
                        f"Gemini error (intento {http_attempt}/3), reintento en {wait}s: {redact_secrets(str(e))[:100]}"
                    )
                    _sleep_capped(wait)
                    continue
                raise RuntimeError(redact_secrets(str(e))) from e

        if deadline_hit:
            break
        if result is None:
            raise RuntimeError(
                "Gemini no devolvió respuesta válida tras reintentos HTTP"
            )

        is_valid, errors = verify_summary(result)
        if is_valid:
            return clean_result(result)

        log.warning(
            f"Summary verification failed (attempt {length_attempt}/{MAX_SUMMARY_ATTEMPTS}): {errors}"
        )
        if length_attempt < MAX_SUMMARY_ATTEMPTS:
            nl = chr(10)
            feedback_details = nl.join(f"- {e}" for e in errors)
            reinforce += (
                f"{nl}{nl}⚠️ IMPORTANTE (Reintento {length_attempt}/{MAX_SUMMARY_ATTEMPTS}): "
                f"El resumen anterior falló la verificación por los siguientes motivos:{nl}"
                f"{feedback_details}{nl}"
                f"Por favor, genera un nuevo resumen corrigiendo todos los errores. "
                f"La longitud final debe quedar entre {BAND_MIN} y {BAND_MAX} caracteres: "
                f"si te quedaste corto, desarrolla más cada punto con datos de la transcripción; "
                f"si te pasaste, condensa. Incluye todas las secciones "
                f"requeridas (título 📊, puntos principales ###, conclusión ### 🎯, enlace '[Video completo]'), "
                f"cierra todos los bloques de código y no dejes oraciones sin terminar."
            )

    if deadline_hit:
        log.warning(
            f"Presupuesto de tiempo por vídeo agotado con {model}; "
            "sin un intento dentro de banda que entregar."
        )
    else:
        log.warning(
            f"Ningún intento entró en banda tras {MAX_SUMMARY_ATTEMPTS} intentos con {model}; "
            "no se entrega nada fuera de banda."
        )
    raise VerificationFailedError(
        "Gemini falló tras todos los intentos con este modelo"
    )


def generate_text(
    model: str,
    prompt_text: str,
    api_key: str,
    max_output_tokens: int = GENERATION_MAX_OUTPUT_TOKENS,
    *,
    sleep: Callable[[float], None] = time.sleep,
    deadline: float | None = None,
    counter: _CallCounter | None = None,
) -> str:
    """
    Una generación con un prompt ya construido contra un modelo, con
    los reintentos HTTP de la casa y sin bucle de verificación. La
    usa la vía jerárquica para los resúmenes de bloque; el resumen
    final sigue pasando por call_gemini y su verificador. `deadline`
    acota esperas y timeouts al presupuesto global del vídeo.
    """
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": prompt_text}]}],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": max_output_tokens,
            "thinkingConfig": {"thinkingLevel": THINKING_LEVEL},
        },
    }

    def _sleep_capped(seconds: float) -> None:
        if deadline is not None:
            seconds = min(seconds, max(0.0, deadline - time.monotonic()))
        if seconds > 0:
            sleep(seconds)

    for http_attempt in range(1, 4):
        if deadline is not None and time.monotonic() >= deadline:
            raise _budget_error()
        timeout = 45
        if deadline is not None:
            timeout = min(45, max(1.0, deadline - time.monotonic()))
        try:
            if counter is not None:
                counter.add()
            resp = requests.post(
                url,
                json=payload,
                timeout=timeout,
                headers={"x-goog-api-key": api_key},
            )
            if resp.status_code == 404:
                raise GeminiModelUnavailable(model)
            resp.raise_for_status()
            data = resp.json()
            candidates = data.get("candidates", [])
            if not candidates:
                if http_attempt < 3:
                    log.warning(
                        f"Gemini sin candidatos (intento {http_attempt}/3), reintentando..."
                    )
                    _sleep_capped(3)
                    continue
                raise RuntimeError("Gemini respuesta sin candidatos")
            parts = candidates[0].get("content", {}).get("parts", [])
            result = parts[0].get("text", "") if parts else ""
            return result.replace("link_placeholder", "")
        except GeminiModelUnavailable:
            raise
        except requests.exceptions.HTTPError as e:
            code = e.response.status_code
            if code == 404:
                raise GeminiModelUnavailable(model) from e
            if code in (429, 500, 502, 503, 504) and http_attempt < 3:
                wait = 10 * (2 ** (http_attempt - 1))
                log.warning(
                    f"Gemini HTTP {code} (intento {http_attempt}/3), reintento en {wait}s"
                )
                _sleep_capped(wait)
                continue
            raise RuntimeError(
                f"Gemini HTTP {code}: {redact_secrets(str(e))[:200]}"
            ) from e
        except Exception as e:
            if http_attempt < 3:
                wait = 10 * (2 ** (http_attempt - 1))
                log.warning(
                    f"Gemini error (intento {http_attempt}/3), reintento en {wait}s: {redact_secrets(str(e))[:100]}"
                )
                _sleep_capped(wait)
                continue
            raise RuntimeError(redact_secrets(str(e))) from e
    raise RuntimeError("Gemini no devolvió respuesta válida tras reintentos HTTP")


# Contador exacto de tokens (decisión de Miguel, 2 ene 2027): las
# puertas de la orquestación (disparador de la vía jerárquica y
# techo de la síntesis) cuentan con la API countTokens del modelo
# por defecto — conteo exacto, gratis y fuera de la cuota de
# inferencia — y degradan al estimador de blocks.py si no responde.
# Contar nunca bloquea: cualquier fallo devuelve None.
TokenCounter = Callable[[str], int | None]

_COUNT_TOKENS_TIMEOUT_SECONDS = 15


def create_token_counter(api_key: str) -> TokenCounter:
    """
    Factoría del contador exacto: dada la API key, devuelve el
    callable (texto) -> tokens | None listo para las puertas de
    summarize.py (espejo de createTokenCounter del core TS). Sin
    reintentos: es una medición auxiliar, no una generación; si
    falla, la orquestación estima, y el error queda en el log.
    """
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{DEFAULT_GEMINI_MODEL}:countTokens"
    )

    def count(text: str) -> int | None:
        try:
            resp = requests.post(
                url,
                json={"contents": [{"parts": [{"text": text}]}]},
                timeout=_COUNT_TOKENS_TIMEOUT_SECONDS,
                headers={"x-goog-api-key": api_key},
            )
            resp.raise_for_status()
            total = resp.json().get("totalTokens")
        except Exception as e:
            log.warning(
                f"countTokens no respondió ({redact_secrets(str(e))[:100]}); "
                "las puertas estiman con el calibrado local"
            )
            return None
        if isinstance(total, bool) or not isinstance(total, int) or total < 0:
            log.warning(
                "countTokens devolvió una respuesta sin totalTokens válido; se estima"
            )
            return None
        return total

    return count
