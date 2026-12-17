#!/usr/bin/env python3
"""
tests/test_pipeline_out_of_band.py — Criterio único del «casi» en la
CLI (decisión de Miguel, 14 dic): si el mejor intento queda fuera de
banda, la CLI lo entrega igual que el bot, con el aviso visible en
stderr; si está en banda, no hay aviso.

Se parchea verify_summary en el namespace de pipeline: lo que se fija
aquí es el cableado de la CLI ante cada veredicto (el verificador en sí
tiene su propia batería en test_harness).
"""

import io
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src import pipeline


def _run_with_verdict(is_valid: bool) -> tuple[str, str]:
    out, err = io.StringIO(), io.StringIO()
    with (
        mock.patch.object(pipeline, "load_env", lambda: None),
        mock.patch.object(pipeline, "note_login", lambda: None),
        mock.patch.object(
            pipeline, "fetch_transcript", lambda _vid: "Transcripción..."
        ),
        mock.patch.object(
            pipeline, "summarize_transcript", lambda *_a, **_k: "Resumen de prueba."
        ),
        mock.patch.object(pipeline, "verify_summary", lambda _s: (is_valid, [])),
        mock.patch.dict("os.environ", {"GOOGLE_API_KEY": "test_key"}),
        redirect_stdout(out),
        redirect_stderr(err),
    ):
        pipeline.run_pipeline("https://youtu.be/xyz12345678")
    return out.getvalue(), err.getvalue()


class TestPipelineOutOfBand(unittest.TestCase):
    def test_out_of_band_summary_is_delivered_with_warning(self):
        out, err = _run_with_verdict(False)
        self.assertIn("Resumen de prueba.", out)
        self.assertIn("banda objetivo", err)

    def test_in_band_summary_is_delivered_without_warning(self):
        out, err = _run_with_verdict(True)
        self.assertIn("Resumen de prueba.", out)
        self.assertNotIn("banda objetivo", err)


if __name__ == "__main__":
    unittest.main()
