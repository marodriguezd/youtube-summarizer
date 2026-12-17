#!/usr/bin/env python3
"""
blocks.py — Divisor determinista de transcripciones en bloques para la
vía jerárquica (plan 0.4.0 §7). Sin estado ni azar: la misma entrada
produce siempre los mismos bloques. Espejo del core TS
(app/core/blocks.ts); la especificación es la de allí:

- Palabra: tramo maximal de caracteres que no son blanco; el conteo
  trocea por blancos y descarta los tramos vacíos.
- El disparador de la vía jerárquica es el conteo de palabras de la
  transcripción limpia: HIERARCHICAL_MIN_WORDS (4.000).
- Bloque objetivo: BLOCK_TARGET_WORDS (2.000) palabras, con corte
  blando: nunca se corta a mitad de frase ni de párrafo.
  - Si el corte cae dentro de una frase, se retrocede al final de
    la frase anterior y el resto pasa al bloque siguiente (las
    frases son las unidades de empaquetado).
  - Si al párrafo en curso le quedan ≤ PARAGRAPH_STRETCH_WORDS
    (250) palabras para acabar, se incluye entero y el bloque se
    alarga hasta ese margen.
- Frase: texto hasta un tramo de puntuación terminal [.!?…] (con
  comillas/corchetes de cierre opcionales) seguido de blanco o de
  fin de párrafo. Un punto sin blanco detrás (decimales, «3.5»)
  no es frontera.
- Párrafo: tramos separados por líneas en blanco.
- Única excepción al corte blando: una frase que por sí sola
  supera el objetivo se trocea por palabras en piezas de ≤
  objetivo (una transcripción sin puntuación no tiene otro corte).
- El texto de cada bloque normaliza los blancos internos de cada
  frase a un espacio; las frases se unen con « » y los párrafos
  con «\\n\\n». La unión de los bloques conserva todas las palabras
  de la entrada, en orden, sin duplicar ninguna.
"""

import re
from typing import NamedTuple

HIERARCHICAL_MIN_WORDS = 4000
BLOCK_TARGET_WORDS = 2000
PARAGRAPH_STRETCH_WORDS = 250

_WHITESPACE_RE = re.compile(r"\s+")
_SENTENCE_END_RE = re.compile(r"""[.!?…]+["'»”’)\]]*(?=\s|$)""")
_PARAGRAPH_SPLIT_RE = re.compile(r"\n\s*\n")


def count_words(text: str) -> int:
    """Conteo de palabras de la especificación: tramos sin blanco."""
    return len([w for w in _WHITESPACE_RE.split(text) if w != ""])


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


class _Unit(NamedTuple):
    paragraph: int
    text: str
    words: int


def _to_units(text: str) -> list[_Unit]:
    units = []
    paragraphs = [p.strip() for p in _PARAGRAPH_SPLIT_RE.split(text)]
    for pi, paragraph in enumerate(p for p in paragraphs if p != ""):
        for sentence in _split_sentences(paragraph):
            units.append(_Unit(pi, sentence, count_words(sentence)))
    return units


def _render_block(units: list[_Unit]) -> str:
    out = ""
    for i, u in enumerate(units):
        if i == 0:
            out = u.text
        else:
            out += (" " if u.paragraph == units[i - 1].paragraph else "\n\n") + u.text
    return out


def split_into_blocks(
    text: str,
    target_words: int = BLOCK_TARGET_WORDS,
    stretch_words: int = PARAGRAPH_STRETCH_WORDS,
) -> list[str]:
    """
    Trocea la transcripción en bloques de ~target_words palabras con la
    especificación de corte blando de la cabecera. Texto vacío o solo
    blancos → sin bloques.
    """
    units = _to_units(text)
    blocks: list[list[_Unit]] = []
    current: list[_Unit] = []
    current_words = 0

    def flush() -> None:
        nonlocal current, current_words
        if current:
            blocks.append(current)
            current = []
            current_words = 0

    i = 0
    while i < len(units):
        u = units[i]
        if u.words > target_words:
            flush()
            words = [w for w in _WHITESPACE_RE.split(u.text) if w != ""]
            j = 0
            while len(words) - j > target_words:
                blocks.append(
                    [
                        _Unit(
                            u.paragraph,
                            " ".join(words[j : j + target_words]),
                            target_words,
                        )
                    ]
                )
                j += target_words
            current = [_Unit(u.paragraph, " ".join(words[j:]), len(words) - j)]
            current_words = len(words) - j
            i += 1
            continue
        if current_words + u.words <= target_words:
            current.append(u)
            current_words += u.words
            i += 1
            continue
        last = current[-1] if current else None
        if last is not None and last.paragraph == u.paragraph:
            remaining = 0
            k = i
            while k < len(units) and units[k].paragraph == u.paragraph:
                remaining += units[k].words
                k += 1
            if remaining <= stretch_words:
                while i < k:
                    current.append(units[i])
                    current_words += units[i].words
                    i += 1
                flush()
                continue
        flush()
    flush()
    return [_render_block(b) for b in blocks]
