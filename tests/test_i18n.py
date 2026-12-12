#!/usr/bin/env python3
"""
tests/test_i18n.py — Paridad de catálogos i18n y conjunto cerrado de idiomas.

Estándar de idiomas completo: los seis catálogos (es, en, de, fr, it, zh)
deben tener exactamente las mismas claves, sin cadenas vacías y con los
mismos placeholders en los seis idiomas.
"""

import os
import unittest
from unittest.mock import patch

from src.i18n import CATALOGS, SUPPORTED_LANGUAGES, normalize_language, t
from src.summarizer import LANGUAGE_NAMES, language_name

CLOSED_SET = {"es", "en", "de", "fr", "it", "zh"}


class TestCatalogParity(unittest.TestCase):
    def test_all_languages_same_keys(self):
        for lang in CLOSED_SET:
            self.assertEqual(
                set(CATALOGS[lang]), set(CATALOGS["es"]), f"claves difieren en {lang}"
            )

    def test_no_empty_strings(self):
        for lang in CLOSED_SET:
            for key, value in CATALOGS[lang].items():
                self.assertTrue(value.strip(), f"{lang}:{key} vacío")

    def test_catalogs_cover_closed_set(self):
        self.assertEqual(set(CATALOGS), CLOSED_SET)
        self.assertEqual(set(SUPPORTED_LANGUAGES), CLOSED_SET)

    def test_placeholders_match_in_all_languages(self):
        import re

        def placeholders(s):
            return set(re.findall(r"\{(\w+)\}", s))

        for lang in CLOSED_SET:
            for key in CATALOGS["es"]:
                self.assertEqual(
                    placeholders(CATALOGS["es"][key]),
                    placeholders(CATALOGS[lang][key]),
                    f"placeholders difieren en {lang}:{key}",
                )


class TestFallbackChain(unittest.TestCase):
    def test_phase2_languages_have_own_catalogs(self):
        # de/fr/it/zh tienen catálogo propio completo: t() devuelve su
        # traducción, no la reserva a en.
        for lang in ("de", "fr", "it", "zh"):
            self.assertEqual(
                t("bot.processing", lang=lang), CATALOGS[lang]["bot.processing"]
            )
            self.assertNotEqual(
                CATALOGS[lang]["bot.processing"], CATALOGS["en"]["bot.processing"]
            )

    def test_format_params_in_phase2_languages(self):
        self.assertEqual(
            t("bot.ticker.elapsed", lang="de", elapsed=7), "(7s vergangen)"
        )
        self.assertEqual(t("bot.ticker.elapsed", lang="zh", elapsed=7), "(已耗时 7 秒)")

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
