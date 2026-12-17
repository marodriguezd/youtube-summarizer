#!/usr/bin/env python3
"""
tests/test_blocks.py — Espejo de app/tests/blocks.test.ts: el divisor
determinista de la vía jerárquica (src/blocks.py) contra las mismas
tablas de casos e invariantes que fija el core TS.
"""

import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.blocks import (
    BLOCK_TARGET_WORDS,
    HIERARCHICAL_MIN_WORDS,
    PARAGRAPH_STRETCH_WORDS,
    count_words,
    split_into_blocks,
)


class TestCountWords(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("vacío", "", 0),
            ("solo blancos", "   \n\t  \n\n ", 0),
            ("una palabra", "resumen", 1),
            ("espacios y saltos mezclados", "uno  dos\ntres\tcuatro", 4),
            ("puntuación pegada a la palabra", "3.5 millones.", 2),
            ("frase ordinaria", "El zorro marrón salta muy alto.", 6),
        ]
        for name, text, expected in cases:
            with self.subTest(name=name):
                self.assertEqual(count_words(text), expected)


class TestSplitIntoBlocksCases(unittest.TestCase):
    def test_cases(self):
        cases = [
            (
                "texto corto: un solo bloque, texto normalizado",
                "Hola mundo.   Esto es\ncorto.",
                2000,
                250,
                ["Hola mundo. Esto es corto."],
            ),
            ("vacío: sin bloques", "", 10, 5, []),
            ("solo blancos: sin bloques", "  \n\n   \t ", 10, 5, []),
            (
                "retroceso a fin de frase: el bloque nunca corta una frase",
                "Uno dos tres cuatro cinco. Seis siete ocho nueve diez. "
                "Once doce trece catorce quince.",
                12,
                4,
                [
                    "Uno dos tres cuatro cinco. Seis siete ocho nueve diez.",
                    "Once doce trece catorce quince.",
                ],
            ),
            (
                "párrafo cerca de acabar: se incluye entero y el bloque se alarga",
                "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.\n\n"
                "La síntesis final llega.",
                10,
                6,
                [
                    "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.",
                    "La síntesis final llega.",
                ],
            ),
            (
                "sin estiramiento suficiente: el párrafo se parte entre bloques",
                "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.\n\n"
                "La síntesis final llega.",
                10,
                5,
                [
                    "El zorro marrón salta muy alto.",
                    "El perro perezoso duerme bajo sol.\n\nLa síntesis final llega.",
                ],
            ),
            (
                "decimal con punto no es frontera de frase",
                "El valor es 3.5 millones de euros. Se mantiene estable.",
                2000,
                250,
                ["El valor es 3.5 millones de euros. Se mantiene estable."],
            ),
            (
                "sin puntuación: corte duro por palabras, sin perder ninguna",
                " ".join(f"palabra{i + 1}" for i in range(25)),
                10,
                5,
                [
                    "palabra1 palabra2 palabra3 palabra4 palabra5 "
                    "palabra6 palabra7 palabra8 palabra9 palabra10",
                    "palabra11 palabra12 palabra13 palabra14 palabra15 "
                    "palabra16 palabra17 palabra18 palabra19 palabra20",
                    "palabra21 palabra22 palabra23 palabra24 palabra25",
                ],
            ),
        ]
        for name, text, target, stretch, expected in cases:
            with self.subTest(name=name):
                self.assertEqual(split_into_blocks(text, target, stretch), expected)


class TestSplitIntoBlocksInvariants(unittest.TestCase):
    def test_giant_paragraph_packs_by_sentences(self):
        sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez."
        text = " ".join([sentence] * 30)
        blocks = split_into_blocks(text, 100, 25)
        self.assertEqual(len(blocks), 3)
        for b in blocks:
            self.assertEqual(count_words(b), 100)
            self.assertTrue(b.endswith("."))

    def test_preserves_all_words_in_order(self):
        text = (
            "Primera frase del primer párrafo. Segunda frase con más datos.\n\n"
            "Otro párrafo empieza aquí. Y sigue con otra frase. "
            "La última cierra el texto."
        )
        blocks = split_into_blocks(text, 7, 3)
        self.assertGreater(len(blocks), 1)
        self.assertEqual(" ".join(blocks).split(), text.replace("\n\n", " ").split())
        for b in blocks:
            self.assertLessEqual(count_words(b), 7 + 3)

    def test_deterministic(self):
        text = "Una frase breve. Otra frase breve más. Y una tercera para cerrar."
        self.assertEqual(split_into_blocks(text, 4, 2), split_into_blocks(text, 4, 2))

    def test_default_blocks_for_4500_words(self):
        sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez."
        text = " ".join([sentence] * 450)
        self.assertEqual(count_words(text), 4500)
        blocks = split_into_blocks(text)
        self.assertEqual([count_words(b) for b in blocks], [2000, 2000, 500])

    def test_decided_constants(self):
        self.assertEqual(HIERARCHICAL_MIN_WORDS, 4000)
        self.assertEqual(BLOCK_TARGET_WORDS, 2000)
        self.assertEqual(PARAGRAPH_STRETCH_WORDS, 250)


if __name__ == "__main__":
    unittest.main()
