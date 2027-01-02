#!/usr/bin/env python3
"""
pipeline.py — Pipeline CLI: transcripción + resumen con Gemini.
"""

import os
import sys

try:
    from .blocks import SINGLE_PASS_MAX_TOKENS, estimate_tokens
    from .config import load_env
    from .decisions import compose_judges
    from .gemini import create_token_counter, redact_secrets
    from .i18n import t
    from .summarize import summarize_transcript
    from .transcriber import extract_video_id, fetch_transcript, note_login
    from .verify import verify_summary
except ImportError:
    from src.blocks import SINGLE_PASS_MAX_TOKENS, estimate_tokens
    from src.config import load_env
    from src.decisions import compose_judges
    from src.gemini import create_token_counter, redact_secrets
    from src.i18n import t
    from src.summarize import summarize_transcript
    from src.transcriber import extract_video_id, fetch_transcript, note_login
    from src.verify import verify_summary


def run_pipeline(url: str, output: str | None = None):
    load_env()
    note_login()
    api_key = os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        print(t("pipeline.no_api_key"), file=sys.stderr)
        sys.exit(1)

    video_id = extract_video_id(url)
    if not video_id:
        print(t("pipeline.no_video_id", url=url), file=sys.stderr)
        sys.exit(1)

    print(t("pipeline.video", url=url), file=sys.stderr)
    print(t("pipeline.fetching"), file=sys.stderr)

    transcript = fetch_transcript(video_id)
    if not transcript:
        print(t("pipeline.no_transcript"), file=sys.stderr)
        sys.exit(1)

    print(t("pipeline.transcript_chars", count=len(transcript)), file=sys.stderr)
    if estimate_tokens(transcript) > SINGLE_PASS_MAX_TOKENS:
        print(t("pipeline.long_summary_note"), file=sys.stderr)
    print(t("pipeline.summarizing"), file=sys.stderr)

    judge, format_judge = compose_judges(api_key)
    try:
        summary = summarize_transcript(
            transcript,
            url,
            api_key,
            os.environ.get("SUMMARY_LANGUAGE", "es"),
            judge=judge,
            format_judge=format_judge,
            token_counter=create_token_counter(api_key),
        )
    except RuntimeError as e:
        print(t("pipeline.error", error=redact_secrets(str(e))), file=sys.stderr)
        sys.exit(1)

    # Criterio único del «casi»: si el mejor intento quedó fuera de
    # banda, se entrega igual, con el aviso visible en stderr.
    is_valid, _errors = verify_summary(summary)
    if not is_valid:
        print(t("pipeline.out_of_band", chars=len(summary)), file=sys.stderr)

    if output:
        with open(output, "w", encoding="utf-8") as f:
            f.write(summary)
        print(t("pipeline.saved", path=output), file=sys.stderr)
    else:
        print()
        print(summary)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(t("pipeline.usage"), file=sys.stderr)
        sys.exit(1)
    run_pipeline(
        sys.argv[1], sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "-o" else None
    )
