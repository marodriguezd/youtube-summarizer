#!/usr/bin/env python3
"""
summarize.py — Orquestación del resumen: vía corta (call_gemini
directo) y vía jerárquica por bloques con jueces de salida y de
formato, espejo de app/core/summarize.ts. Todo resumen que sale de
aquí ya está en banda: la verificación es puerta dura en el
transporte (gemini.py).
"""

import logging
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

try:
    from .blocks import HIERARCHICAL_MIN_WORDS, count_words, split_into_blocks
    from .decisions import (
        BLOCK_MAX_OUTPUT_TOKENS,
        DetailedJudge,
        FormatJudge,
        JudgeVerdict,
    )
    from .gemini import (
        _DEFAULT_CONCURRENCY,
        _DEFAULT_MIN_INTERVAL_SECONDS,
        MODELS_TO_TRY,
        SUMMARY_TIME_BUDGET_SECONDS,
        GeminiModelUnavailable,
        Pacer,
        _CallCounter,
        call_gemini,
        generate_text,
        redact_secrets,
    )
    from .prompt import build_block_prompt
    from .verify import clean_result
except ImportError:
    from src.blocks import HIERARCHICAL_MIN_WORDS, count_words, split_into_blocks
    from src.decisions import (
        BLOCK_MAX_OUTPUT_TOKENS,
        DetailedJudge,
        FormatJudge,
        JudgeVerdict,
    )
    from src.gemini import (
        _DEFAULT_CONCURRENCY,
        _DEFAULT_MIN_INTERVAL_SECONDS,
        MODELS_TO_TRY,
        SUMMARY_TIME_BUDGET_SECONDS,
        GeminiModelUnavailable,
        Pacer,
        _CallCounter,
        call_gemini,
        generate_text,
        redact_secrets,
    )
    from src.prompt import build_block_prompt
    from src.verify import clean_result

# El logger conserva el nombre histórico «summarizer»: lo fijan los
# filtros de log y los tests (assertLogs) de todo el subsistema.
log = logging.getLogger("summarizer")


def chunk_message(text: str, max_len: int = 1980) -> list[str]:
    """
    Divide un mensaje en fragmentos donde cada uno es <= max_len (por defecto 1980: 99 % del límite de 2000 de Discord).
    Prioriza cortes en:
    1. Encabezados markdown (\\n\\n###  o \\n\\n## )
    2. Párrafos (\\n\\n)
    3. Saltos de línea (\\n)
    4. Fin de oraciones (. , ! , ? )
    5. Espacios (' ')
    6. Corte forzado si no hay delimitadores
    Mantiene balanceados los bloques de código (```) entre fragmentos.
    """
    if max_len <= 0:
        raise ValueError("max_len debe ser positivo")
    if not text:
        return [""]
    if len(text) <= max_len:
        return [text]

    chunks = []
    remaining = text
    in_code_block = False

    while remaining:
        prefix = "```\n" if in_code_block else ""
        if len(prefix) + len(remaining) <= max_len:
            chunks.append(prefix + remaining)
            break

        reserve_close = 5
        available = max_len - len(prefix) - reserve_close
        if available <= 0:
            available = max_len - len(prefix)

        target_slice = remaining[:available]

        split_idx = -1
        split_len = 0
        for pattern in ("\n\n### ", "\n\n## "):
            pos = target_slice.rfind(pattern)
            if pos > 0:
                split_idx = pos
                split_len = 2
                break

        if split_idx == -1:
            pos = target_slice.rfind("\n\n")
            if pos > 0:
                split_idx = pos
                split_len = 2

        if split_idx == -1:
            pos = target_slice.rfind("\n")
            if pos > 0:
                split_idx = pos
                split_len = 1

        if split_idx == -1:
            best_p = -1
            for punct in (". ", "! ", "? "):
                p = target_slice.rfind(punct)
                best_p = max(best_p, p)
            if best_p > 0:
                split_idx = best_p + 1
                split_len = 1

        if split_idx == -1:
            pos = target_slice.rfind(" ")
            if pos > 0:
                split_idx = pos
                split_len = 1

        if split_idx <= 0:
            split_idx = available
            split_len = 0

        head = remaining[:split_idx]
        tail = remaining[split_idx + split_len :]

        code_fence_count = head.count("```")
        if code_fence_count % 2 == 1:
            in_code_block = not in_code_block

        chunk = prefix + head
        if in_code_block:
            chunk += "\n```"

        chunks.append(chunk)
        remaining = tail

    verified_chunks = []
    for c in chunks:
        if len(c) <= max_len:
            verified_chunks.append(c)
        else:
            for sub in range(0, len(c), max_len):
                verified_chunks.append(c[sub : sub + max_len])

    return verified_chunks


def format_for_delivery(summary: str) -> str:
    """
    Texto formateado para el canal: el resumen troceado por
    chunk_message y recompuesto en una sola cadena, que es lo que
    juzga el juez de formato (con un resumen en banda es un único
    fragmento, idéntico al canónico). La entrega sigue siendo el
    resumen canónico ganador, como en la app con toWhatsAppFormat.
    """
    return "\n\n".join(chunk_message(summary))


def _verdict_key(verdict: JudgeVerdict) -> tuple[bool, float, float]:
    return (
        verdict.approved,
        verdict.coverage if verdict.coverage is not None else -1.0,
        verdict.faithfulness if verdict.faithfulness is not None else -1.0,
    )


def _judge_with_retry(
    judge: DetailedJudge,
    source: str,
    candidate: str,
    index: int,
    regenerate: Callable[[], str],
    subject: str,
    stats: dict | None = None,
) -> str:
    """
    Jerarquía completa del juez (decisión de Miguel, 17 dic): juzga
    el candidato contra su fuente; si suspende, lo regenera una sola
    vez y se entrega el de mejor puntuación de los dos. El juez
    asesora, nunca bloquea: un veredicto de error llega como aprobado
    sin puntuaciones y no provoca regeneración. Con `stats`, cuenta
    juicios, reintentos y errores (un veredicto sin puntuaciones es
    un error de la API) para la línea estructurada del flujo.
    """
    verdict = judge(source, candidate, index)
    if stats is not None:
        stats["judgments"] += 1
        if verdict.faithfulness is None:
            stats["errors"] += 1
    if verdict.approved:
        return candidate
    log.warning(f"Juez: {subject} suspenso, se regenera (único reintento)")
    if stats is not None:
        stats["retries"] += 1
    regenerated = regenerate()
    second = judge(source, regenerated, index)
    if stats is not None:
        stats["judgments"] += 1
        if second.faithfulness is None:
            stats["errors"] += 1
    if _verdict_key(second) > _verdict_key(verdict):
        return regenerated
    log.warning(f"Juez: {subject} suspenso de nuevo; se entrega el de mejor puntuación")
    return candidate


def _verdict_beats(candidate: JudgeVerdict, current: JudgeVerdict) -> bool:
    """
    Orden de verdictBeats del core TS: un aprobado siempre gana a un
    suspenso; a igualdad de aprobación, manda la fidelidad y
    desempata la cobertura. El empate total no gana: se queda el
    primer resumen generado. (La etapa de salida usa _verdict_key,
    el orden con el que nació en la pieza 2C; la de formato espeja
    el verdictBeats de su etapa en TS.)
    """
    if candidate.approved != current.approved:
        return candidate.approved
    cand_f = candidate.faithfulness if candidate.faithfulness is not None else -1.0
    cur_f = current.faithfulness if current.faithfulness is not None else -1.0
    if cand_f != cur_f:
        return cand_f > cur_f
    cand_c = candidate.coverage if candidate.coverage is not None else -1.0
    cur_c = current.coverage if current.coverage is not None else -1.0
    return cand_c > cur_c


def _judge_formatted_output(
    format_judge: FormatJudge,
    source_of: Callable[[str], str],
    summary: str,
    regenerate: Callable[[], str],
    stats: dict,
) -> str:
    """
    Etapa final de formato (opción A, espejo de judgeFormattedOutput
    del core TS): aplica el juez de formato a la salida formateada
    de un resumen ya en banda — aprobado, se entrega; sin juicio
    (error de API), se entrega igualmente y se cuenta; suspenso, se
    regenera el RESUMEN una sola vez por el camino verificado y se
    entrega el resumen cuya salida formateada gane según
    _verdict_beats; si el reintento no puede juzgarse, el mejor
    disponible es el original juzgado y se anota. La fuente se
    calcula por candidato (source_of): en la vía jerárquica es
    externa y fija (los resúmenes de bloque); en la corta, el propio
    resumen canónico pre-formato de cada candidato. El formato en
    sí es determinista y no se regenera.
    """
    stats["judgments"] += 1
    first = format_judge(source_of(summary), format_for_delivery(summary))
    if first is None:
        stats["errors"] += 1
        log.warning(
            "Juez de formato: sin juicio (error de API); se entrega el resumen sin juzgar"
        )
        return summary
    if first.approved:
        return summary
    log.warning(
        f"Juez de formato: salida suspensa (fidelidad {first.faithfulness}, "
        f"cobertura {first.coverage}); se regenera el resumen (único reintento)"
    )
    stats["retries"] += 1
    regenerated = regenerate()
    stats["judgments"] += 1
    second = format_judge(source_of(regenerated), format_for_delivery(regenerated))
    if second is None:
        stats["errors"] += 1
        log.warning(
            "Juez de formato: el reintento no pudo juzgarse (error de API); "
            "se entrega el original, el mejor juzgado disponible"
        )
        return summary
    if _verdict_beats(second, first):
        log.warning(
            f"Juez de formato: se entrega el reintento "
            f"(fidelidad {second.faithfulness}, cobertura {second.coverage})"
        )
        return regenerated
    log.warning(
        f"Juez de formato: se entrega el original "
        f"(fidelidad {first.faithfulness}, cobertura {first.coverage})"
    )
    return summary


def summarize_transcript(
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str = "es",
    *,
    judge: DetailedJudge | None = None,
    format_judge: FormatJudge | None = None,
    min_interval_seconds: float = _DEFAULT_MIN_INTERVAL_SECONDS,
    concurrency: int = _DEFAULT_CONCURRENCY,
    sleep: Callable[[float], None] = time.sleep,
) -> str:
    """
    Punto de entrada del resumen (espejo de summarizeTranscript del
    core TS). Por debajo de HIERARCHICAL_MIN_WORDS palabras delega
    intacto en call_gemini (la vía única de siempre); por encima
    trocea la transcripción con el divisor determinista de blocks.py,
    resume cada bloque en paralelo con el prompt de bloque y alimenta
    la síntesis final con los puntos concatenados a través de
    call_gemini: el prompt v3 resume los resúmenes, con su
    verificador y su banda sin tocar.

    Con juez (jerarquía completa): los bloques se juzgan contra su
    fuente (suspenso → una regeneración, como en el core TS), el
    resumen de la vía corta se juzga contra la transcripción completa
    y la síntesis final contra los resúmenes de bloque, estos dos con
    una regeneración como máximo y entrega del de mejor puntuación.
    Y con juez de formato (opción A), una etapa final tras el juez de
    salida juzga la salida ya formateada contra su fuente — los
    resúmenes de bloque en la jerárquica, el canónico pre-formato de
    cada candidato en la corta — y un suspenso regenera el resumen
    una sola vez, entregando el mejor. Todo resumen que llega a un
    juez ya está en banda: call_gemini solo devuelve resúmenes
    verificados o lanza. Todo el proceso comparte el presupuesto
    global por vídeo.
    """
    if count_words(transcript) < HIERARCHICAL_MIN_WORDS:
        if judge is None and format_judge is None:
            return call_gemini(transcript, video_url, api_key, output_language)
        deadline = time.monotonic() + SUMMARY_TIME_BUDGET_SECONDS
        counter = _CallCounter()

        def generate() -> str:
            return call_gemini(
                transcript,
                video_url,
                api_key,
                output_language,
                deadline=deadline,
                counter=counter,
            )

        summary = generate()
        judge_log = ""
        if judge is not None:
            stats = {"judgments": 0, "retries": 0, "errors": 0}
            summary = _judge_with_retry(
                judge, transcript, summary, 0, generate, "resumen", stats
            )
            judge_log = (
                f" output_judgments={stats['judgments']}"
                f" output_judge_retries={stats['retries']}"
                f" output_judge_errors={stats['errors']}"
            )
        if format_judge is not None:
            stats = {"judgments": 0, "retries": 0, "errors": 0}
            summary = _judge_formatted_output(
                format_judge, lambda s: s, summary, generate, stats
            )
            judge_log += (
                f" format_judgments={stats['judgments']}"
                f" format_judge_retries={stats['retries']}"
                f" format_judge_errors={stats['errors']}"
            )
        log.info(f"single_summary{judge_log} total_generation_calls={counter.calls}")
        return summary
    return _summarize_hierarchical(
        transcript,
        video_url,
        api_key,
        output_language,
        judge=judge,
        format_judge=format_judge,
        min_interval_seconds=min_interval_seconds,
        concurrency=concurrency,
        sleep=sleep,
    )


def _summarize_hierarchical(
    transcript: str,
    video_url: str,
    api_key: str,
    output_language: str,
    *,
    judge: DetailedJudge | None,
    format_judge: FormatJudge | None,
    min_interval_seconds: float,
    concurrency: int,
    sleep: Callable[[float], None],
) -> str:
    deadline = time.monotonic() + SUMMARY_TIME_BUDGET_SECONDS
    blocks = split_into_blocks(transcript)
    models = MODELS_TO_TRY
    if not models:
        raise RuntimeError("Sin modelos Gemini configurados")
    counter = _CallCounter()
    pacer = Pacer(min_interval_seconds, sleep=sleep)
    counts = {"block_generations": 0, "judge_retries": 0}
    counts_lock = threading.Lock()

    def generate_block(block_index: int) -> str:
        pacer.wait(deadline)
        with counts_lock:
            counts["block_generations"] += 1
        prompt_text = build_block_prompt(
            blocks[block_index], block_index + 1, len(blocks)
        )
        last_err: Exception | None = None
        for model in models:
            try:
                raw = generate_text(
                    model,
                    prompt_text,
                    api_key,
                    BLOCK_MAX_OUTPUT_TOKENS,
                    sleep=sleep,
                    deadline=deadline,
                    counter=counter,
                )
                return clean_result(raw)
            except GeminiModelUnavailable:
                log.warning(
                    f"Modelo {model} no disponible para el bloque {block_index + 1}, probando siguiente"
                )
                last_err = GeminiModelUnavailable(model)
            except Exception as e:
                log.warning(
                    f"Bloque {block_index + 1} falló con {model} ({redact_secrets(str(e))}), probando siguiente modelo"
                )
                last_err = e
        raise RuntimeError(
            f"Todos los modelos Gemini fallaron en el bloque {block_index + 1}. "
            f"Último error: {redact_secrets(str(last_err))}"
        )

    def summarize_block(block_index: int) -> str:
        block = blocks[block_index]
        summary = generate_block(block_index)
        if judge is not None and not judge(block, summary, block_index).approved:
            with counts_lock:
                counts["judge_retries"] += 1
            log.warning(
                f"Juez: bloque {block_index + 1} suspenso, se regenera (único reintento)"
            )
            summary = generate_block(block_index)
            if not judge(block, summary, block_index).approved:
                log.warning(
                    f"Juez: bloque {block_index + 1} suspenso de nuevo; sigue a la síntesis igualmente"
                )
        return summary

    with ThreadPoolExecutor(max_workers=min(concurrency, len(blocks))) as pool:
        summaries = list(pool.map(summarize_block, range(len(blocks))))

    joined = "\n\n".join(summaries)
    calls_before_synthesis = counter.calls

    def synthesize() -> str:
        # Toda generación del resumen final (síntesis y
        # regeneraciones de los jueces) pasa por el mismo Pacer de
        # 15 RPM que los bloques: un solo presupuesto de generación
        # por vídeo, como fijó la pieza TS.
        pacer.wait(deadline)
        return call_gemini(
            joined,
            video_url,
            api_key,
            output_language,
            deadline=deadline,
            counter=counter,
        )

    result = synthesize()
    if judge is not None:

        def regenerate_synthesis() -> str:
            with counts_lock:
                counts["judge_retries"] += 1
            return synthesize()

        result = _judge_with_retry(
            judge, joined, result, len(blocks), regenerate_synthesis, "síntesis"
        )
    format_log = ""
    if format_judge is not None:
        format_stats = {"judgments": 0, "retries": 0, "errors": 0}
        result = _judge_formatted_output(
            format_judge, lambda _s: joined, result, synthesize, format_stats
        )
        format_log = (
            f" format_judgments={format_stats['judgments']}"
            f" format_judge_retries={format_stats['retries']}"
            f" format_judge_errors={format_stats['errors']}"
        )
    log.info(
        f"hierarchical_summary blocks={len(blocks)} "
        f"block_generations={counts['block_generations']} "
        f"judge_retries={counts['judge_retries']} "
        f"synthesis_calls={counter.calls - calls_before_synthesis}"
        f"{format_log} "
        f"total_generation_calls={counter.calls}"
    )
    return result
