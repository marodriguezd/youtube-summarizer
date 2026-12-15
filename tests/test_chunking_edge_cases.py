#!/usr/bin/env python3
"""
test_chunking_edge_cases.py — Edge-case tests for message chunking (Requirement R4).
Tests chunk_message and tg_send_long in src/bot.py under hostile edge cases:
- Boundary conditions (0, 1, 1899, 1900, 1901 chars)
- Unbroken tokens (10,000+ chars without delimiters)
- Codeblock fence balancing spanning across chunk boundaries
- Huge inputs (50,000+ chars) with mixed markdown, emojis, Spanish accents
- Pathological delimiter placements
- Randomized fuzz testing (100 iterations)
- tg_send_long integration with mock Telegram API
"""

import os
import random
import re
import sys
import time
import unittest
from unittest.mock import patch

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.bot import chunk_message, tg_send_long


class ChunkingBoundaryTest(unittest.TestCase):
    """Test precise boundary conditions around the 1900-char limit."""

    def test_0_chars_empty_string(self):
        chunks = chunk_message("", max_len=1900)
        self.assertEqual(chunks, [""])
        self.assertTrue(all(len(c) <= 1900 for c in chunks))

    def test_1_char(self):
        chunks = chunk_message("X", max_len=1900)
        self.assertEqual(chunks, ["X"])
        self.assertEqual(len(chunks[0]), 1)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))

    def test_1899_chars(self):
        text = "A" * 1899
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0], text)
        self.assertEqual(len(chunks[0]), 1899)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))

    def test_1900_chars_exact(self):
        text = "B" * 1900
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0], text)
        self.assertEqual(len(chunks[0]), 1900)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))

    def test_1901_chars_unbroken(self):
        text = "C" * 1901
        chunks = chunk_message(text, max_len=1900)
        self.assertGreaterEqual(len(chunks), 2)
        for i, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900, f"Chunk {i} exceeded 1900: len={len(c)}")
        self.assertEqual(
            "".join(chunks), text, "Unbroken 1901 token should reconstruct exactly"
        )

    def test_1901_chars_with_space(self):
        part1 = "D" * 1000
        part2 = "E" * 900
        text = f"{part1} {part2}"  # Exactly 1901 chars
        self.assertEqual(len(text), 1901)
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 2)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))
        self.assertEqual(chunks[0], part1)
        self.assertEqual(chunks[1], part2)

    def test_1901_chars_with_newline(self):
        part1 = "F" * 1200
        part2 = "G" * 700
        text = f"{part1}\n{part2}"  # Exactly 1901 chars
        self.assertEqual(len(text), 1901)
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 2)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))
        self.assertEqual(chunks[0], part1)
        self.assertEqual(chunks[1], part2)

    def test_1901_chars_with_paragraph_break(self):
        part1 = "H" * 1000
        part2 = "I" * 899
        text = f"{part1}\n\n{part2}"  # Exactly 1901 chars
        self.assertEqual(len(text), 1901)
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 2)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))
        self.assertEqual(chunks[0], part1)
        self.assertEqual(chunks[1], part2)

    def test_1901_chars_with_section_header(self):
        part1 = "J" * 1000
        part2 = "### 🚨 Punto clave\n" + ("K" * 881)
        text = f"{part1}\n\n{part2}"  # Exactly 1901 chars
        self.assertEqual(len(text), 1901)
        chunks = chunk_message(text, max_len=1900)
        self.assertEqual(len(chunks), 2)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))
        self.assertEqual(chunks[0], part1)
        self.assertTrue(
            chunks[1].startswith("### 🚨 Punto clave"),
            "Second chunk must retain section header",
        )


class ChunkingUnbrokenTokenTest(unittest.TestCase):
    """Test unbroken tokens (no spaces, no newlines) with huge lengths."""

    def test_10000_char_single_token(self):
        text = "M" * 10000
        chunks = chunk_message(text, max_len=1900)
        self.assertGreaterEqual(len(chunks), 5)
        for i, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900, f"Chunk {i} exceeded 1900: {len(c)}")
            self.assertGreater(len(c), 0, f"Chunk {i} is empty")
        reconstructed = "".join(chunks)
        self.assertEqual(
            reconstructed,
            text,
            "Unbroken 10,000 char token must preserve all characters",
        )

    def test_25000_char_single_token(self):
        text = "Z" * 25000
        chunks = chunk_message(text, max_len=1900)
        self.assertGreaterEqual(len(chunks), 13)
        for i, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900, f"Chunk {i} exceeded 1900: {len(c)}")
        self.assertEqual(
            "".join(chunks),
            text,
            "Unbroken 25,000 char token must preserve all characters",
        )


class ChunkingCodeblockBalancingTest(unittest.TestCase):
    """Test markdown code block fence balancing (```) across chunk boundaries."""

    def test_single_huge_codeblock_10000_chars(self):
        inner_code = "\n".join(
            [f"line_{i:04d} = process_data({i})" for i in range(400)]
        )
        text = f"```python\n{inner_code}\n```"
        self.assertGreater(len(text), 10000)

        chunks = chunk_message(text, max_len=1900)
        self.assertGreaterEqual(len(chunks), 5)

        for i, c in enumerate(chunks):
            self.assertLessEqual(
                len(c), 1900, f"Chunk {i} exceeded 1900 chars: len={len(c)}"
            )
            fence_count = c.count("```")
            self.assertEqual(
                fence_count % 2,
                0,
                f"Chunk {i} has unbalanced code fences ({fence_count}):\n{c[:80]}...{c[-80:]}",
            )
            if i > 0:
                self.assertTrue(
                    c.startswith("```\n"), f"Chunk {i} must open with code fence"
                )
            if i < len(chunks) - 1:
                self.assertTrue(
                    c.endswith("\n```"), f"Chunk {i} must close with code fence"
                )

    def test_alternating_codeblocks_spanning_boundaries(self):
        blocks = []
        for i in range(60):
            code = f"def function_{i}():\n    return 'output_{i}' * 20\n" * 5
            blocks.append(
                f"### Section {i}\nExplanation of step {i} in summary.\n```python\n{code}```"
            )
        text = "\n\n".join(blocks)
        self.assertGreater(len(text), 15000)

        chunks = chunk_message(text, max_len=1900)
        self.assertGreater(len(chunks), 8)

        for i, c in enumerate(chunks):
            self.assertLessEqual(
                len(c), 1900, f"Chunk {i} exceeded 1900 chars: len={len(c)}"
            )
            fence_count = c.count("```")
            self.assertEqual(
                fence_count % 2,
                0,
                f"Chunk {i} has unbalanced code fences ({fence_count}):\n{c}",
            )

    def test_codeblock_fence_placed_near_boundary(self):
        # Place code fence exactly at character 1888, 1890, 1892, 1895
        for offset in range(-5, 6):
            pad = "a" * (1890 + offset)
            text = f"{pad}\n```python\nprint('edge')\n```\nMore text after code block."
            chunks = chunk_message(text, max_len=1900)
            for i, c in enumerate(chunks):
                self.assertLessEqual(
                    len(c),
                    1900,
                    f"Chunk {i} exceeded 1900 for offset {offset}: len={len(c)}",
                )
                fence_count = c.count("```")
                self.assertEqual(
                    fence_count % 2,
                    0,
                    f"Chunk {i} unbalanced at offset {offset}: fence_count={fence_count}",
                )


class ChunkingHugeInputsAndUnicodeTest(unittest.TestCase):
    """Test 50,000+ characters with mixed markdown, UTF-8 emojis, accents, and headers."""

    def test_55000_char_realistic_full_document(self):
        sections = []
        emojis = ["📊", "🚨", "💡", "🎯", "⚙️", "🔥", "🚀", "🇪🇸", "👍🏽", "🧠"]
        spanish_phrases = [
            "El rendimiento de la red neuronal convolucional superó las expectativas iniciales.",
            "La optimización basada en gradiente descendente estocástico redujo la latencia drásticamente.",
            "En conclusión, la metodología propuesta garantiza estabilidad y reproducibilidad completa.",
            "¿Cuáles son las implicaciones prácticas para el despliegue en entornos embebidos y móviles?",
            "¡Atención a las dependencias cíclicas en arquitecturas distribuidas de microservicios!",
        ]

        # Build ~55,000 chars of structured content
        total_len = 0
        sec_num = 1
        while total_len < 55000:
            emoji = emojis[sec_num % len(emojis)]
            phrase = spanish_phrases[sec_num % len(spanish_phrases)]
            sec_header = f"\n\n### {emoji} Sección {sec_num:03d}: {phrase[:40]}\n\n"
            paragraph = (
                (phrase + " ") * 8
                + f"\n- Clave {sec_num}a: Detalle técnico con acentos (canción, código, análisis).\n- Clave {sec_num}b: Resultado empírico."
            )
            code_block = f"\n```bash\ncurl -X POST https://api.service.internal/v1/analyze -d '{{\"id\": {sec_num}}}'\n```\n"
            section = sec_header + paragraph + code_block
            sections.append(section)
            total_len += len(section)
            sec_num += 1

        full_document = "📊 **Resumen Global del Simposio Tecnológico**\n" + "".join(
            sections
        )
        self.assertGreater(len(full_document), 50000)

        t0 = time.perf_counter()
        chunks = chunk_message(full_document, max_len=1900)
        elapsed = time.perf_counter() - t0

        self.assertLess(
            elapsed,
            0.5,
            f"Chunking 50k+ chars should be sub-second, took {elapsed:.4f}s",
        )
        self.assertGreater(len(chunks), 25)

        for i, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900, f"Chunk {i} exceeded 1900: len={len(c)}")
            self.assertGreater(len(c), 0, f"Chunk {i} is empty")
            self.assertEqual(
                c.count("```") % 2, 0, f"Chunk {i} has unbalanced code fences"
            )

        # Content preservation check: verify key section identifiers exist across chunks
        for check_sec in [1, 10, 25, 40, sec_num - 2]:
            marker = f"Sección {check_sec:03d}"
            found = any(marker in c for c in chunks)
            self.assertTrue(
                found, f"Section marker '{marker}' was lost during chunking"
            )

    def test_multi_byte_utf8_emojis_at_boundary(self):
        # Emojis with varying byte lengths (e.g. skin tone modifiers 8 bytes, family 25 bytes)
        complex_emoji = "👨‍👩‍👧‍👦"  # Multiple code points + ZWJ
        text = ("Texto preliminar con emoji " + complex_emoji + ". ") * 100
        self.assertGreater(len(text), 3000)

        chunks = chunk_message(text, max_len=1900)
        for i, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900, f"Chunk {i} exceeded 1900: {len(c)}")
            # Must be valid UTF-8 string that encodes and decodes cleanly
            c.encode("utf-8").decode("utf-8")

    def test_50000_char_unbroken_token(self):
        text = "U" * 50000
        chunks = chunk_message(text, max_len=1900)
        self.assertGreater(len(chunks), 25)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))
        self.assertEqual(
            "".join(chunks), text, "50k unbroken token must reconstruct byte-for-byte"
        )

    def test_crlf_windows_line_endings(self):
        text = (
            "📊 **Título**\r\n\r\n### 🚨 Punto\r\n- Línea con CRLF 1\r\n- Línea con CRLF 2\r\n\r\n"
            * 30
        )
        chunks = chunk_message(text, max_len=1900)
        self.assertGreaterEqual(len(chunks), 2)
        for i, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900, f"Chunk {i} exceeded 1900 with CRLF")


class ChunkingPathologicalDelimitersTest(unittest.TestCase):
    """Test strings consisting entirely of delimiters or unusual repetitions."""

    def test_thousands_of_newlines(self):
        text = "\n" * 4000
        chunks = chunk_message(text, max_len=1900)
        for _, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900)

    def test_thousands_of_spaces(self):
        text = " " * 4000
        chunks = chunk_message(text, max_len=1900)
        for _, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900)

    def test_repeated_periods_and_spaces(self):
        text = ". " * 2000
        chunks = chunk_message(text, max_len=1900)
        for _, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900)

    def test_repeated_section_headers_without_content(self):
        text = "\n\n### Header\n\n" * 200
        chunks = chunk_message(text, max_len=1900)
        for _, c in enumerate(chunks):
            self.assertLessEqual(len(c), 1900)

    def test_word_content_preservation_oracle(self):
        """Verify that every word token in original text exists in chunks (zero text drop)."""
        rng = random.Random(1337)
        words = [
            "palabra",
            "resumen",
            "inteligencia",
            "artificial",
            "red",
            "convolucional",
            "métricas",
            "precisión",
            "análisis",
            "despliegue",
        ]
        sample_doc = []
        for i in range(120):
            sample_doc.append(f"### Sección {i}")
            sentence = " ".join(rng.choices(words, k=rng.randint(15, 30))) + "."
            sample_doc.append(sentence)
        full_text = "\n\n".join(sample_doc)

        chunks = chunk_message(full_text, max_len=1900)
        self.assertGreater(len(chunks), 2)
        self.assertTrue(all(len(c) <= 1900 for c in chunks))

        # Compare original non-whitespace words against chunk non-whitespace words
        original_words = [w for w in re.split(r"\s+", full_text) if w]
        chunk_words = []
        for c in chunks:
            chunk_words.extend([w for w in re.split(r"\s+", c) if w and w != "```"])

        self.assertEqual(
            original_words,
            chunk_words,
            "Every word in original document must appear in exact order in chunks",
        )


class ChunkingFuzzTesting(unittest.TestCase):
    """100 random fuzz iterations with varying structures, lengths, and delimiters."""

    def test_100_random_fuzz_scenarios(self):
        rng = random.Random(42)  # Deterministic seed
        emojis = ["📊", "🚨", "💡", "🎯", "🚀", "🇪🇸"]

        for iteration in range(100):
            target_len = rng.randint(50, 12000)
            parts = []
            cur_len = 0
            in_code = False

            while cur_len < target_len:
                action = rng.choice(
                    ["word", "newline", "header", "fence", "emoji", "long_word"]
                )
                if action == "word":
                    w = "".join(rng.choices("abcdefghijkl", k=rng.randint(2, 12))) + " "
                elif action == "newline":
                    w = "\n\n" if rng.random() > 0.5 else "\n"
                elif action == "header":
                    w = "\n\n### " + "".join(rng.choices("ABCDEF", k=5)) + "\n"
                elif action == "fence":
                    in_code = not in_code
                    w = "\n```\n"
                elif action == "emoji":
                    w = rng.choice(emojis) + " "
                elif action == "long_word":
                    w = "W" * rng.randint(500, 2500)

                parts.append(w)
                cur_len += len(w)

            # Ensure code fences are balanced in source input
            if in_code:
                parts.append("\n```\n")

            fuzz_text = "".join(parts)
            chunks = chunk_message(fuzz_text, max_len=1900)

            for i, c in enumerate(chunks):
                self.assertLessEqual(
                    len(c),
                    1900,
                    f"Fuzz iteration {iteration} chunk {i} failed <= 1900 constraint (len={len(c)})",
                )
                self.assertEqual(
                    c.count("```") % 2,
                    0,
                    f"Fuzz iteration {iteration} chunk {i} had unbalanced code fences:\n{c}",
                )


class ChunkingTgSendLongTest(unittest.TestCase):
    """Test tg_send_long behavior under edge-case conditions."""

    @patch("src.bot._tg_post_send")
    @patch("src.bot.time.sleep")
    def test_tg_send_long_boundary_dispatch(self, mock_sleep, mock_tg_send):
        mock_tg_send.return_value = (True, 101)

        # Test boundary cases through tg_send_long
        for test_len in [0, 1, 1899, 1900, 1901, 5000, 25000]:
            mock_tg_send.reset_mock()
            text = "X" * test_len
            ok = tg_send_long(9999, text)
            self.assertTrue(ok, f"tg_send_long failed for length {test_len}")

            sent_calls = mock_tg_send.call_args_list
            for call_idx, call in enumerate(sent_calls):
                chat_id_arg, text_arg = call[0][0], call[0][1]
                self.assertEqual(chat_id_arg, 9999)
                self.assertLessEqual(
                    len(text_arg),
                    1980,
                    f"tg_send_long sent text > 1980 chars on call {call_idx} (len={len(text_arg)})",
                )

    @patch("src.bot._tg_post_send")
    @patch("src.bot.time.sleep")
    def test_tg_send_long_reports_failure_if_any_chunk_fails(
        self, mock_sleep, mock_tg_send
    ):
        # 1st chunk succeeds, 2nd fails
        mock_tg_send.side_effect = [(True, 101), (False, None)]
        long_text = "A" * 1500 + "\n\n" + "B" * 1500
        ok = tg_send_long(9999, long_text)
        self.assertFalse(
            ok, "tg_send_long must return False if any chunk fails to send"
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
