#!/usr/bin/env python3
"""
tests/test_i18n.py — Paridad de catálogos i18n y conjunto cerrado de idiomas.

Fase 1 del estándar de idiomas: mecanismo + extracción completa + catálogos
es/en. Los catálogos de/fr/it/zh son fase 2 (llegan vacíos a propósito y la
reserva cae a en/es), así que la paridad exigible hoy es es ↔ en.
"""

import os
import unittest
from unittest.mock import patch

from src.i18n import CATALOGS, SUPPORTED_LANGUAGES, normalize_language, t
from src.summarizer import LANGUAGE_NAMES, language_name

CLOSED_SET = {"es", "en", "de", "fr", "it", "zh"}


class TestCatalogParity(unittest.TestCase):
    def test_es_en_same_keys(self):
        self.assertEqual(set(CATALOGS["es"]), set(CATALOGS["en"]))

    def test_no_empty_strings(self):
        for lang in ("es", "en"):
            for key, value in CATALOGS[lang].items():
                self.assertTrue(value.strip(), f"{lang}:{key} vacío")

    def test_catalogs_cover_closed_set(self):
        self.assertEqual(set(CATALOGS), CLOSED_SET)
        self.assertEqual(set(SUPPORTED_LANGUAGES), CLOSED_SET)

    def test_placeholders_match_between_es_and_en(self):
        import re

        def placeholders(s):
            return set(re.findall(r"\{(\w+)\}", s))

        for key in CATALOGS["es"]:
            self.assertEqual(
                placeholders(CATALOGS["es"][key]),
                placeholders(CATALOGS["en"][key]),
                f"placeholders difieren en {key}",
            )


class TestFallbackChain(unittest.TestCase):
    def test_phase2_languages_fall_back_to_en(self):
        # de/fr/it/zh aún no tienen catálogo: la reserva cae a en.
        for lang in ("de", "fr", "it", "zh"):
            self.assertEqual(
                t("bot.processing", lang=lang), CATALOGS["en"]["bot.processing"]
            )

    def test_unknown_key_returns_key(self):
        self.assertEqual(t("no.existe.esta.clave"), "no.existe.esta.clave")

    def test_format_params(self):
        self.assertEqual(
            t("bot.ticker.elapsed", lang="es", elapsed=7), "(7s transcurridos)"
        )
        self.assertEqual(t("bot.ticker.elapsed", lang="en", elapsed=7), "(7s elapsed)")

    def test_normalize_language(self):
        self.assertEqual(normalize_language("en-US"), "en")
        self.assertEqual(normalize_language("ZH_cn"), "zh")
        self.assertEqual(normalize_language("pt"), "es")  # fuera del conjunto cerrado
        self.assertEqual(normalize_language(None), "es")
        self.assertEqual(normalize_language(""), "es")

    def test_ui_language_env_drives_default(self):
        with patch.dict(os.environ, {"UI_LANGUAGE": "en"}):
            self.assertEqual(t("bot.processing"), CATALOGS["en"]["bot.processing"])
        with patch.dict(os.environ, {"UI_LANGUAGE": "es"}):
            self.assertEqual(t("bot.processing"), CATALOGS["es"]["bot.processing"])


class TestClosedSummaryLanguageSet(unittest.TestCase):
    def test_language_names_is_exactly_the_closed_set(self):
        self.assertEqual(set(LANGUAGE_NAMES), CLOSED_SET)

    def test_zh_is_simplified_chinese(self):
        self.assertEqual(LANGUAGE_NAMES["zh"], "简体中文")
        self.assertEqual(language_name("zh"), "简体中文")

    def test_removed_codes_pass_through(self):
        # pt/ca salieron del mapa con el conjunto cerrado; language_name()
        # mantiene su contrato de paso directo para códigos fuera del mapa.
        self.assertEqual(language_name("pt"), "pt")
        self.assertEqual(language_name("ca"), "ca")


if __name__ == "__main__":
    unittest.main()
