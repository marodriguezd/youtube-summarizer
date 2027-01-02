#!/usr/bin/env python3
"""
tests/test_blocks.py — Espejo de app/tests/blocks.test.ts: el divisor
determinista de la vía jerárquica (src/blocks.py) contra las mismas
tablas de casos e invariantes que fija el core TS, con la
contabilidad por tokens estimados de la decisión del 2 ene 2027.
"""

import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.blocks import (
    BLOCK_TARGET_TOKENS,
    CHARS_PER_TOKEN,
    PARAGRAPH_STRETCH_TOKENS,
    SINGLE_PASS_MAX_TOKENS,
    count_words,
    estimate_tokens,
    group_summaries,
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


class TestEstimateTokens(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("vacío", "", 0),
            ("un carácter", "a", 1),
            ("36 caracteres: 10 exactos", "a" * 36, 10),
            ("4 caracteres: el ceil redondea hacia arriba", "a" * 4, 2),
            # La fila medida del informe (2 ene 2027): 12.000
            # caracteres de prosa ES contaron 3.321 tokens reales;
            # el estimador calibrado da 3.334 (error ~0,4 %).
            ("12.000 caracteres de la medición", "a" * 12000, 3334),
            # Caracteres astrales cuentan 1 (puntos de código, como
            # el len() de Python y el charCount del core TS).
            ("emoji astrales cuentan uno", "📊" * 36, 10),
        ]
        for name, text, expected in cases:
            with self.subTest(name=name):
                self.assertEqual(estimate_tokens(text), expected)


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
                16,
                8,
                [
                    "Uno dos tres cuatro cinco. Seis siete ocho nueve diez.",
                    "Once doce trece catorce quince.",
                ],
            ),
            (
                "párrafo cerca de acabar: se incluye entero y el bloque se alarga",
                "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.\n\n"
                "La síntesis final llega.",
                17,
                10,
                [
                    "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.",
                    "La síntesis final llega.",
                ],
            ),
            (
                "sin estiramiento suficiente: el párrafo se parte entre bloques",
                "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.\n\n"
                "La síntesis final llega.",
                17,
                9,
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
                25,
                5,
                [
                    "palabra1 palabra2 palabra3 palabra4 palabra5 "
                    "palabra6 palabra7 palabra8 palabra9 palabra10",
                    "palabra11 palabra12 palabra13 palabra14 palabra15 "
                    "palabra16 palabra17 palabra18 palabra19",
                    "palabra20 palabra21 palabra22 palabra23 palabra24 palabra25",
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
        blocks = split_into_blocks(text, 153, 75)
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
        blocks = split_into_blocks(text, 15, 8)
        self.assertGreater(len(blocks), 1)
        self.assertEqual(" ".join(blocks).split(), text.replace("\n\n", " ").split())
        for b in blocks:
            self.assertLessEqual(estimate_tokens(b), 15 + 8)

    def test_deterministic(self):
        text = "Una frase breve. Otra frase breve más. Y una tercera para cerrar."
        self.assertEqual(split_into_blocks(text, 12, 5), split_into_blocks(text, 12, 5))

    def test_default_blocks_for_1200_sentences(self):
        sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez."
        text = " ".join([sentence] * 1200)
        blocks = split_into_blocks(text)
        self.assertEqual([count_words(b) for b in blocks], [5330, 5330, 1340])
        for b in blocks:
            self.assertLessEqual(estimate_tokens(b), BLOCK_TARGET_TOKENS)

    def test_decided_constants(self):
        self.assertEqual(SINGLE_PASS_MAX_TOKENS, 12000)
        self.assertEqual(BLOCK_TARGET_TOKENS, 8000)
        self.assertEqual(PARAGRAPH_STRETCH_TOKENS, 450)
        self.assertEqual(CHARS_PER_TOKEN, 3.6)


class TestGroupSummaries(unittest.TestCase):
    def test_empty_input_no_groups(self):
        self.assertEqual(group_summaries([]), [])

    def test_groups_under_ceiling_preserving_order(self):
        # 10.800 caracteres ≈ 3.000 tokens estimados por resumen:
        # el unido de 3 estima 9.002 (con separadores) y el de 4 se
        # pasa del techo (12.002), así que el cuarto abre grupo.
        summaries = ["x" * 10800, "y" * 10800, "z" * 10800, "w" * 10800]
        groups = group_summaries(summaries)
        self.assertEqual(
            groups,
            [["x" * 10800, "y" * 10800, "z" * 10800], ["w" * 10800]],
        )
        for group in groups:
            self.assertLessEqual(estimate_tokens("\n\n".join(group)), 12000)

    def test_exact_ceiling_stays_together(self):
        # Unido de 43.200 caracteres = 12.000 tokens estimados
        # exactos: en el techo, mismo grupo. Un carácter más de
        # cada lado (43.204) ya lo parte.
        pair = ["a" * 21599, "b" * 21599]
        self.assertEqual(group_summaries(pair), [pair])
        over = ["a" * 21601, "b" * 21601]
        self.assertEqual(group_summaries(over), [[over[0]], [over[1]]])

    def test_single_summary_over_ceiling_forms_its_own_group(self):
        big = "q" * 50000
        groups = group_summaries([big, "a" * 100])
        self.assertEqual(groups, [[big], ["a" * 100]])


if __name__ == "__main__":
    unittest.main()
