# Project: Telegram YouTube Summarizer Bot Refactoring

## Architecture
The application is a lightweight, asynchronous-polling Telegram bot and CLI pipeline designed for Termux / Linux. It accepts YouTube URLs via Telegram messages or CLI arguments, fetches video transcripts via NoteGPT (with `youtube-transcript-api` fallback), generates high-density structured summaries using Google Gemini REST API (`gemini-3.5-flash-lite`), and sends clean, chunked Markdown summaries back to Telegram users formatted for copy-pasting into Discord.

### Data Flow
1. **Telegram Polling (`src/bot.py`)**: Continuously polls Telegram Bot API via `getUpdates` (long-polling, 30s timeout).
2. **URL & Deduplication**: Detects YouTube URLs, extracts 11-char `video_id`, and checks in-memory `_processed_ids` cache.
3. **Status Feedback & In-Place Ticker (`src/bot.py`)**: Sends initial status message (`"⏳ Obteniendo transcripción y resumiendo..."`) capturing `message_id`, and spawns `TelegramProgressTicker` to edit this message in place via `editMessageText` every ~10 seconds.
4. **Transcript Acquisition (`src/transcriber.py`)**: Queries NoteGPT API session; falls back to `youtube_transcript_api` across Spanish and English tracks.
5. **Prompt & AI Summarization (`src/summarizer.py`)**: Invokes Google Gemini REST API using `DEFAULT_GEMINI_MODEL` (`gemini-3.5-flash-lite`), strictly preserving the user-tuned `SUMMARIZER_PROMPT`.
6. **Verification Harness (`src/summarizer.py`)**: Validates generated summary against length, title, key points, conclusion, and formatting gates.
7. **Delivery & Discord Chunking (`src/bot.py`)**: Cleans outer markdown wrappers, chunks messages into segments <= 1900 characters preserving markdown structure and code fences, and sends them sequentially via `tg_send_long`.

---

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Skill Execution & Anti-Slop (R1) | Execute `code-review` and `antislop-code` skills via `npx`, redirect output to temporary files, and eliminate slop, workflow narration comments, decorative emojis, and Fowler code smells. | M1 | ORIGINAL_REQUEST §R1 |
| 2 | Gemini Model & Credentials (R2) | Configure primary Gemini model to `gemini-3.5-flash-lite` in code and `.env`, preserving existing API keys and fallback chain. | M1 | ORIGINAL_REQUEST §R2 |
| 3 | Original Prompt Preservation (User Constraint) | Preserve `SUMMARIZER_PROMPT` in `src/summarizer.py` verbatim in tone, structure, 5-section layout, and Discord format. | M1 | ORIGINAL_REQUEST Follow-up |
| 4 | In-Place Status Feedback (R3) | Update Telegram status message in place via `editMessageText` every ~10s during video transcription and summarization, removing the 4-tick cap. | M1 | ORIGINAL_REQUEST §R3 |
| 5 | Discord Formatting & <=1900 Chars (R4) | Implement semantic chunking (`chunk_message`) ensuring all sent messages are strictly <= 1900 chars, cleanly split at structural boundaries for Discord copy-pasting. | M1 | ORIGINAL_REQUEST §R4 |
| 6 | Automated Test Suite & Isolation | Pass all existing 30 tests, mock `note_login` in `test_invalid_summary_rejected_and_not_sent` to isolate network, and add comprehensive unit tests for R3 and R4. | M1 | ORIGINAL_REQUEST Acceptance Criteria |

---

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | Production Refactoring & Verification (M1) | All requirements R1, R2, R3, R4, prompt preservation, anti-slop cleanup, and automated test suite hardening | Survey Complete | DONE (45/45 unit tests pass, 48/48 adversarial tests pass, audit CLEAN, gate PASS) |


---

## Interface Contracts

### `src/bot.py` ↔ Telegram Bot API
- `tg_send(chat_id: int, text: str, parse_mode: str | None = "HTML") -> int | None`:
  Sends message via `sendMessage`. Returns `message_id: int` on success, `None` on failure.
- `tg_edit(chat_id: int, message_id: int, text: str, parse_mode: str | None = "HTML") -> bool`:
  Edits existing message via `editMessageText`. Returns `True` on success (or if Telegram returns 400 "message is not modified"), `False` on failure.
- `chunk_message(text: str, max_len: int = 1900) -> list[str]`:
  Splits text into chunks where `all(len(c) <= max_len)`. Splits on markdown headers (`\n\n### `), paragraph breaks (`\n\n`), newlines (`\n`), sentences (`. `), spaces (` `), and balances code fences (` ``` `).
- `tg_send_long(chat_id: int, text: str, parse_mode: str | None = None) -> bool`:
  Dispatches chunked messages with a 0.3s delay. Guarantees no message exceeds 1900 characters.
- `TelegramProgressTicker(chat_id: int, message_id: int | None = None, interval: float = 10.0)`:
  Background thread updating `message_id` in place every ~10s.

### `src/summarizer.py` ↔ Gemini API
- `DEFAULT_GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")`
- `MODELS_TO_TRY = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-3.1-flash-lite"]`
- `SUMMARIZER_PROMPT`: Preserved verbatim.

---

## Code Layout
- `src/bot.py`: Telegram polling loop, `TelegramProgressTicker`, `tg_send`, `tg_edit`, `chunk_message`, `tg_send_long`.
- `src/summarizer.py`: Gemini REST client, model constants, `SUMMARIZER_PROMPT`, `verify_summary`, `clean_result`.
- `src/transcriber.py`: `extract_video_id`, NoteGPT API client, `youtube-transcript-api` fallback.
- `src/config.py`: `.env` parser, `load_env`, `FIELDS` (including `GEMINI_MODEL`).
- `src/daemon.py`: Background daemon management.
- `tests/test_harness.py`: Offline unit test suite covering gates, retries, bot dispatch, chunking, and in-place progress editing.
