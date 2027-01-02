#!/usr/bin/env python3
"""
blocks.py — Divisor determinista de transcripciones en bloques para la
vía jerárquica (plan 0.4.0 §7; contabilidad por tokens de la decisión
de Miguel del 2 ene 2027). Sin estado ni azar: la misma entrada
produce siempre los mismos bloques. Espejo del core TS
(app/core/blocks.ts); la especificación es la de allí:

- Palabra: tramo maximal de caracteres que no son blanco; el conteo
  trocea por blancos y descarta los tramos vacíos.
- La unidad de decisión es el TOKEN ESTIMADO, no la palabra:
  estimate_tokens(texto) = ceil(len(texto) / CHARS_PER_TOKEN), con
  CHARS_PER_TOKEN = 3.6 (medición real con countTokens sobre
  gemini-3.5-flash-lite, 2 ene 2027: transcripción hablada ≈ 1,8
  tokens/palabra ≈ 3,6 caracteres/token). Las puertas de la
  orquestación cuentan exacto con la API (countTokens) y degradan a
  este estimador; el divisor y el agrupador trabajan siempre con el
  estimador, que es determinista y no necesita red.
- El disparador de la vía jerárquica es el conteo de tokens de la
  transcripción limpia: por encima de SINGLE_PASS_MAX_TOKENS
  (12.000) se trocea; por debajo, pase único. El mismo techo acota
  la entrada de cada síntesis de la vía jerárquica (la recursión por
  niveles vive en summarize.py y agrupa con group_summaries).
- Bloque objetivo: BLOCK_TARGET_TOKENS (8.000) tokens estimados,
  con corte blando: nunca se corta a mitad de frase ni de párrafo.
  La contabilidad de un bloque es la del texto RENDERIZADO (las
  frases unidas con « » y los párrafos con «\\n\\n»): el coste de un
  bloque es estimate_tokens de su texto final, separadores incluidos.
  - Si el corte cae dentro de una frase, se retrocede al final de
    la frase anterior y el resto pasa al bloque siguiente (las
    frases son las unidades de empaquetado).
  - Si al párrafo en curso le quedan ≤ PARAGRAPH_STRETCH_TOKENS
    (450) tokens estimados para acabar (su cola renderizada sola),
    se incluye entero y el bloque se alarga hasta ese margen.
- Frase: texto hasta un tramo de puntuación terminal [.!?…] (con
  comillas/corchetes de cierre opcionales) seguido de blanco o de
  fin de párrafo. Un punto sin blanco detrás (decimales, «3.5»)
  no es frontera.
- Párrafo: tramos separados por líneas en blanco.
- Única excepción al corte blando: una frase que por sí sola
  supera el objetivo se trocea por palabras en piezas de ≤
  objetivo en tokens estimados (una transcripción sin puntuación
  no tiene otro corte); una palabra que sola ya supera el objetivo
  forma pieza por sí misma, es el mínimo troceable.
- El texto de cada bloque normaliza los blancos internos de cada
  frase a un espacio; las frases se unen con « » y los párrafos
  con «\\n\\n». La unión de los bloques conserva todas las palabras
  de la entrada, en orden, sin duplicar ninguna.
"""

import math
import re
from typing import NamedTuple

SINGLE_PASS_MAX_TOKENS = 12000
BLOCK_TARGET_TOKENS = 8000
PARAGRAPH_STRETCH_TOKENS = 450
CHARS_PER_TOKEN = 3.6

_WHITESPACE_RE = re.compile(r"\s+")
_SENTENCE_END_RE = re.compile(r"""[.!?…]+["'»”’)\]]*(?=\s|$)""")
_PARAGRAPH_SPLIT_RE = re.compile(r"\n\s*\n")


def count_words(text: str) -> int:
    """Conteo de palabras de la especificación: tramos sin blanco."""
    return len([w for w in _WHITESPACE_RE.split(text) if w != ""])


def estimate_tokens(text: str) -> int:
    """
    Tokens estimados de un texto: ceil(caracteres / CHARS_PER_TOKEN).
    Función pura y determinista, idéntica en ambos espejos; es la
    unidad de contabilidad del divisor y del agrupador, y la
    degradación de las puertas cuando countTokens no responde.
    """
    return math.ceil(len(text) / CHARS_PER_TOKEN)


class _Unit(NamedTuple):
    paragraph: int
    text: str
    chars: int


def _split_sentences(paragraph: str) -> list[str]:
    sentences = []
    start = 0
    for m in _SENTENCE_END_RE.finditer(paragraph):
        end = m.end()
        sentence = _WHITESPACE_RE.sub(" ", paragraph[start:end]).strip()
        if sentence != "":
            sentences.append(sentence)
        start = end
    tail = _WHITESPACE_RE.sub(" ", paragraph[start:]).strip()
    if tail != "":
        sentences.append(tail)
    return sentences


def _to_units(text: str) -> list[_Unit]:
    units = []
    paragraphs = [p.strip() for p in _PARAGRAPH_SPLIT_RE.split(text)]
    for pi, paragraph in enumerate(p for p in paragraphs if p != ""):
        for sentence in _split_sentences(paragraph):
            units.append(_Unit(pi, sentence, len(sentence)))
    return units


def _render_block(units: list[_Unit]) -> str:
    out = ""
    for i, u in enumerate(units):
        if i == 0:
            out = u.text
        else:
            out += (" " if u.paragraph == units[i - 1].paragraph else "\n\n") + u.text
    return out


def _separator_chars(previous: _Unit, unit: _Unit) -> int:
    """Caracteres del separador al renderizar `unit` tras `previous`."""
    return 1 if unit.paragraph == previous.paragraph else 2


def split_into_blocks(
    text: str,
    target_tokens: int = BLOCK_TARGET_TOKENS,
    stretch_tokens: int = PARAGRAPH_STRETCH_TOKENS,
) -> list[str]:
    """
    Trocea la transcripción en bloques de ~target_tokens tokens
    estimados con la especificación de corte blando de la cabecera.
    Texto vacío o solo blancos → sin bloques.
    """
    units = _to_units(text)
    blocks: list[list[_Unit]] = []
    current: list[_Unit] = []
    current_chars = 0

    def flush() -> None:
        nonlocal current, current_chars
        if current:
            blocks.append(current)
            current = []
            current_chars = 0

    i = 0
    while i < len(units):
        u = units[i]
        if estimate_tokens(u.text) > target_tokens:
            flush()
            words = [w for w in _WHITESPACE_RE.split(u.text) if w != ""]
            pieces: list[tuple[str, int]] = []
            piece_words: list[str] = []
            piece_chars = 0
            for w in words:
                added = len(w) if not piece_words else piece_chars + 1 + len(w)
                if piece_words and math.ceil(added / CHARS_PER_TOKEN) > target_tokens:
                    pieces.append((" ".join(piece_words), piece_chars))
                    piece_words = [w]
                    piece_chars = len(w)
                else:
                    piece_words.append(w)
                    piece_chars = added
            if piece_words:
                pieces.append((" ".join(piece_words), piece_chars))
            for piece_text, piece_len in pieces[:-1]:
                blocks.append([_Unit(u.paragraph, piece_text, piece_len)])
            last_text, last_len = pieces[-1]
            current = [_Unit(u.paragraph, last_text, last_len)]
            current_chars = last_len
            i += 1
            continue
        added = u.chars
        if current:
            added += _separator_chars(current[-1], u)
        if math.ceil((current_chars + added) / CHARS_PER_TOKEN) <= target_tokens:
            current.append(u)
            current_chars += added
            i += 1
            continue
        last = current[-1] if current else None
        if last is not None and last.paragraph == u.paragraph:
            tail_chars = 0
            count = 0
            k = i
            while k < len(units) and units[k].paragraph == u.paragraph:
                tail_chars += units[k].chars + (1 if count else 0)
                count += 1
                k += 1
            if math.ceil(tail_chars / CHARS_PER_TOKEN) <= stretch_tokens:
                while i < k:
                    unit = units[i]
                    sep = _separator_chars(current[-1], unit)
                    current.append(unit)
                    current_chars += sep + unit.chars
                    i += 1
                flush()
                continue
        flush()
    flush()
    return [_render_block(b) for b in blocks]


def group_summaries(
    summaries: list[str],
    max_tokens: int = SINGLE_PASS_MAX_TOKENS,
) -> list[list[str]]:
    """
    Agrupa resúmenes consecutivos en grupos cuyo texto unido
    («\\n\\n») no supere max_tokens tokens estimados, conservando el
    orden. Lo usa la recursión de la síntesis: cada grupo se sintetiza
    y los resultados forman el nivel siguiente. Un resumen que solo ya
    supera el techo forma grupo por sí mismo (no hay troceo menor).
    Lista vacía → sin grupos.
    """
    groups: list[list[str]] = []
    current: list[str] = []
    for summary in summaries:
        candidate = [*current, summary]
        if current and estimate_tokens("\n\n".join(candidate)) > max_tokens:
            groups.append(current)
            current = [summary]
        else:
            current = candidate
    if current:
        groups.append(current)
    return groups
