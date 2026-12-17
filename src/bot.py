#!/usr/bin/env python3
"""
bot.py — Bot de Telegram que transcribe y resume videos de YouTube.
Pipeline: NoteGPT.io → youtube-transcript-api (fallback) → Gemini 3.5 Flash-Lite → Telegram.
"""

import logging
import os
import re
import signal
import sys
import threading
import time
from pathlib import Path

import requests

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s"
)
log = logging.getLogger("bot")

try:
    from .decisions import compose_judge
    from .i18n import t
    from .summarizer import (
        clean_result,
        redact_secrets,
        summarize_transcript,
        verify_summary,
    )
    from .transcriber import extract_video_id, fetch_transcript, note_login
except ImportError:
    from src.decisions import compose_judge
    from src.i18n import t
    from src.summarizer import (
        clean_result,
        redact_secrets,
        summarize_transcript,
        verify_summary,
    )
    from src.transcriber import extract_video_id, fetch_transcript, note_login

TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN")
GOOGLE_API_KEY = os.environ.get("GOOGLE_API_KEY")

running = True
# Track de video_ids:
# _processed_ids: set con clear-on-overflow (comportamiento legacy preservado).
# _failed_ids:    dict con FIFO cap (memory-bounded contra trolls/spam).
_processed_ids = set()
_MAX_PROCESSED = 100
_failed_ids: dict[str, bool] = {}
_MAX_FAILED = 200  # más permisivo que _MAX_PROCESSED: los fallos son útiles para /retry


class TelegramProgressTicker:
    """Hilo de segundo plano que actualiza el estado en Telegram cada 10s mientras se procesa un vídeo."""

    def __init__(
        self,
        chat_id: int,
        message_id: int | None = None,
        interval: float = 10.0,
        max_ticks: int | None = None,
    ):
        self.chat_id = chat_id
        self.message_id = message_id
        self.interval = interval
        self.max_ticks = max_ticks
        self._stop_event = threading.Event()
        self._thread = None
        self._start_time = 0

    def __enter__(self):
        self.start()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.stop()

    def start(self):
        self._start_time = time.time()
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self):
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=1.0)
        # El mensaje «⏳ Obteniendo transcripción…» no debe quedarse en
        # el chat al terminar (M-P3): el ticker es su dueño y lo borra.
        if self.message_id is not None:
            tg_delete(self.chat_id, self.message_id)

    def tick(self, elapsed: int, count: int = 0) -> bool:
        """Emite una actualización de progreso editando el mensaje en su lugar o enviando uno nuevo."""
        messages = [
            t("bot.ticker.1"),
            t("bot.ticker.2"),
            t("bot.ticker.3"),
            t("bot.ticker.4"),
        ]
        msg_text = messages[count % len(messages)]
        text = f"{msg_text} {t('bot.ticker.elapsed', elapsed=elapsed)}"
        if self.message_id is not None:
            return tg_edit(self.chat_id, self.message_id, text)
        # Sin id (el envío inicial falló): el primer tick que consiga
        # enviar ADOPTA ese message_id y los siguientes editan (M-P1;
        # antes salía un mensaje nuevo cada 10 s).
        new_id = tg_send(self.chat_id, text)
        if isinstance(new_id, int) and not isinstance(new_id, bool):
            self.message_id = new_id
        return new_id is not None

    def _run(self):
        count = 0
        while not self._stop_event.wait(self.interval):
            if self._stop_event.is_set():
                break
            if self.max_ticks is not None and count >= self.max_ticks:
                break
            elapsed = int(time.time() - self._start_time)
            try:
                self.tick(elapsed, count)
            except Exception as e:
                log.warning(f"Error actualizando progreso en Telegram: {e}")
            count += 1


def _mark_failed(video_id: str) -> None:
    """Registra un vídeo como fallido (con purga FIFO de la caché de fallos)."""
    _failed_ids[video_id] = True
    _fifo_purge(_failed_ids, _MAX_FAILED)


def _fifo_purge(d: dict, max_size: int) -> None:
    """Borra los más viejos (FIFO) hasta que len(d) <= max_size. O(1) amortizado."""
    while len(d) > max_size:
        d.pop(next(iter(d)))


def _signal_handler(signum, frame):
    global running
    signame = signal.Signals(signum).name
    log.info(f"Señal {signame} recibida, cerrando bot...")
    running = False


def _tg_post_send(
    chat_id: int, text: str, parse_mode: str | None = "HTML"
) -> tuple[bool, int | None]:
    """POST a sendMessage: (éxito, message_id si Telegram lo dio)."""
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    try:
        payload = {
            "chat_id": chat_id,
            "text": text,
            "disable_web_page_preview": True,
        }
        if parse_mode is not None:
            payload["parse_mode"] = parse_mode
        resp = requests.post(url, json=payload, timeout=15)
        data = resp.json()
        if not data.get("ok"):
            return False, None
        msg_id = data.get("result", {}).get("message_id")
        return True, msg_id if isinstance(msg_id, int) else None
    except Exception as e:
        log.warning(f"sendMessage error: {e}")
        return False, None


def tg_send(chat_id: int, text: str, parse_mode: str | None = "HTML") -> int | None:
    """Envía un mensaje por Telegram y devuelve su message_id si tiene éxito, o None si falla."""
    # Sin centinela (M-P2): antes devolvía 1 si faltaba el id y el
    # ticker acababa editando el mensaje 1 del chat.
    ok, msg_id = _tg_post_send(chat_id, text, parse_mode)
    return msg_id if ok else None


def tg_edit(
    chat_id: int, message_id: int, text: str, parse_mode: str | None = "HTML"
) -> bool:
    """Edita un mensaje existente en su lugar vía editMessageText."""
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/editMessageText"
    try:
        payload = {
            "chat_id": chat_id,
            "message_id": message_id,
            "text": text,
            "disable_web_page_preview": True,
        }
        if parse_mode is not None:
            payload["parse_mode"] = parse_mode
        resp = requests.post(url, json=payload, timeout=15)
        data = resp.json()
        if data.get("ok"):
            return True
        description = data.get("description", "")
        if "message is not modified" in description.lower():
            return True
        log.warning(f"editMessageText API error: {description}")
        return False
    except Exception as e:
        log.warning(f"editMessageText error: {e}")
        return False


def tg_delete(chat_id: int, message_id: int) -> bool:
    """Borra un mensaje vía deleteMessage (limpieza del de estado, M-P3)."""
    if not TELEGRAM_BOT_TOKEN:
        return False
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/deleteMessage"
    try:
        resp = requests.post(
            url, json={"chat_id": chat_id, "message_id": message_id}, timeout=10
        )
        return bool(resp.json().get("ok"))
    except Exception as e:
        log.warning(f"deleteMessage error: {e}")
        return False


def chunk_message(text: str, max_len: int = 1980) -> list[str]:
    """
    Divide un mensaje en fragmentos donde cada uno es <= max_len (por defecto 1980: 99 % del límite de 2000 de Discord).
    Prioriza cortes en:
    1. Encabezados markdown (\\n\\n###  o \\n\\n## )
    2. Párrafos (\\n\\n)
    3. Saltos de línea (\\n)
    4. Fin de oraciones (. , ! , ? )
    5. Espacios (' ')
    6. Corte forzado si no hay delimitadores
    Mantiene balanceados los bloques de código (```) entre fragmentos.
    """
    if max_len <= 0:
        raise ValueError("max_len debe ser positivo")
    if not text:
        return [""]
    if len(text) <= max_len:
        return [text]

    chunks = []
    remaining = text
    in_code_block = False

    while remaining:
        prefix = "```\n" if in_code_block else ""
        if len(prefix) + len(remaining) <= max_len:
            chunks.append(prefix + remaining)
            break

        reserve_close = 5
        available = max_len - len(prefix) - reserve_close
        if available <= 0:
            available = max_len - len(prefix)

        target_slice = remaining[:available]

        split_idx = -1
        split_len = 0
        for pattern in ("\n\n### ", "\n\n## "):
            pos = target_slice.rfind(pattern)
            if pos > 0:
                split_idx = pos
                split_len = 2
                break

        if split_idx == -1:
            pos = target_slice.rfind("\n\n")
            if pos > 0:
                split_idx = pos
                split_len = 2

        if split_idx == -1:
            pos = target_slice.rfind("\n")
            if pos > 0:
                split_idx = pos
                split_len = 1

        if split_idx == -1:
            best_p = -1
            for punct in (". ", "! ", "? "):
                p = target_slice.rfind(punct)
                best_p = max(best_p, p)
            if best_p > 0:
                split_idx = best_p + 1
                split_len = 1

        if split_idx == -1:
            pos = target_slice.rfind(" ")
            if pos > 0:
                split_idx = pos
                split_len = 1

        if split_idx <= 0:
            split_idx = available
            split_len = 0

        head = remaining[:split_idx]
        tail = remaining[split_idx + split_len :]

        code_fence_count = head.count("```")
        if code_fence_count % 2 == 1:
            in_code_block = not in_code_block

        chunk = prefix + head
        if in_code_block:
            chunk += "\n```"

        chunks.append(chunk)
        remaining = tail

    verified_chunks = []
    for c in chunks:
        if len(c) <= max_len:
            verified_chunks.append(c)
        else:
            for sub in range(0, len(c), max_len):
                verified_chunks.append(c[sub : sub + max_len])

    return verified_chunks


def tg_send_long(chat_id: int, text: str, parse_mode: str | None = None) -> bool:
    """Envía texto dividiéndolo en fragmentos limpios de máximo 1980 caracteres."""
    chunks = chunk_message(text, max_len=1980)
    success = True
    for chunk in chunks:
        # Éxito por el booleano, no por el id: un envío bueno sin
        # message_id parseable no es un fallo de entrega (M-P2).
        ok, _msg_id = _tg_post_send(chat_id, chunk, parse_mode=parse_mode)
        if not ok:
            success = False
        time.sleep(0.3)
    return success


def parse_allowed_chat_ids(raw: str | None) -> set[int]:
    """Parsea ALLOWED_CHAT_IDS (ids separados por comas o punto y coma).

    Una entrada no numérica se ignora con aviso: un typo no debe tumbar
    el bot, pero tampoco autoriza a nadie por accidente.
    """
    ids: set[int] = set()
    for part in (raw or "").replace(";", ",").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            ids.add(int(part))
        except ValueError:
            log.warning(f"ALLOWED_CHAT_IDS: entrada no numérica ignorada: {part!r}")
    return ids


def chat_allowed(chat_id: int, allowed: set[int]) -> bool:
    """Con lista blanca configurada, solo pasan los chats que estén en ella.

    Sin lista (set vacío) el bot atiende a cualquier chat, como siempre;
    main() avisa de ese estado al arrancar para que nunca sea silencioso.
    """
    return not allowed or chat_id in allowed


# Chats ya anunciados en el log cuando no hay lista blanca (para que el
# dueño pueda copiar su chat_id sin que el aviso se repita por mensaje).
_seen_open_chats: set[int] = set()


def main():

    try:
        from .config import load_env
    except ImportError:
        from src.config import load_env
    load_env()

    global TELEGRAM_BOT_TOKEN, GOOGLE_API_KEY
    TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN")
    GOOGLE_API_KEY = os.environ.get("GOOGLE_API_KEY")

    if not TELEGRAM_BOT_TOKEN:
        log.error("TELEGRAM_BOT_TOKEN no configurado. Ejecuta: python run.py setup")
        sys.exit(1)
    if not GOOGLE_API_KEY:
        log.error("GOOGLE_API_KEY no configurado. Ejecuta: python run.py setup")
        sys.exit(1)

    # Sin efectos laterales al importar (M-P13): las señales y el aviso
    # de arranque viven aquí, en el arranque real — el health-check del
    # daemon busca «Bot iniciado» en el log de ESTA ejecución.
    signal.signal(signal.SIGTERM, _signal_handler)
    signal.signal(signal.SIGINT, _signal_handler)
    log.info("Bot iniciado")

    allowed_chats = parse_allowed_chat_ids(os.environ.get("ALLOWED_CHAT_IDS"))
    if allowed_chats:
        log.info(f"Lista blanca de chats activa: {sorted(allowed_chats)}")
    else:
        log.warning(
            "ALLOWED_CHAT_IDS no configurado: el bot responderá a CUALQUIER "
            "chat que lo encuentre. Pon tu chat_id en .env para restringirlo; "
            "lo verás en este log al escribir al bot."
        )

    note_login()

    offset = 0
    last_gemini_time = 0

    while running:
        try:
            url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/getUpdates"
            resp = requests.get(
                url,
                params={
                    "offset": offset,
                    "timeout": 30,
                    "allowed_updates": ["message"],
                },
                timeout=35,
            )
            data = resp.json()

            if not data.get("ok"):
                time.sleep(5)
                continue

            for update in data.get("result", []):
                offset = update["update_id"] + 1
                message = update.get("message")
                if not message:
                    continue

                chat_id = message["chat"]["id"]
                if not chat_allowed(chat_id, allowed_chats):
                    log.warning(f"Chat no autorizado ignorado: chat_id={chat_id}")
                    continue
                if not allowed_chats and chat_id not in _seen_open_chats:
                    _seen_open_chats.add(chat_id)
                    log.info(
                        f"Chat atendido sin lista blanca: chat_id={chat_id} "
                        "(ese es el id a poner en ALLOWED_CHAT_IDS)"
                    )
                text = message.get("text", "").strip()

                if not text:
                    continue

                if text == "/start":
                    tg_send(chat_id, t("bot.start"))
                    continue

                if text == "/help":
                    tg_send(chat_id, t("bot.help"))
                    continue

                if text == "/retry":
                    if not _failed_ids and not _processed_ids:
                        tg_send(chat_id, t("bot.retry.empty"))
                        continue

                    _failed_ids.clear()
                    _processed_ids.clear()

                    tg_send(chat_id, t("bot.retry.cleared"))
                    continue

                if not re.search(r"(youtube\.com|youtu\.be)", text):
                    continue

                video_id = extract_video_id(text)
                if not video_id:
                    tg_send(chat_id, t("bot.no_video_id"))
                    continue

                # Control de duplicados: solo bloquea IDs EXITOSOS, no fallidos.
                # Si el video ya se procesó con éxito, avisamos y ofrecemos /retry.
                if video_id in _processed_ids:
                    log.warning(f"Saltando {video_id} (ya procesado exitosamente)")
                    tg_send(chat_id, t("bot.already_processed", video_id=video_id))
                    continue

                log.info(f"Procesando {video_id}")

                now = time.time()
                wait = 4 - (now - last_gemini_time)
                if wait > 0 and last_gemini_time > 0:
                    time.sleep(wait)

                status_msg_id = tg_send(chat_id, t("bot.processing"))

                with TelegramProgressTicker(
                    chat_id, message_id=status_msg_id, interval=10.0
                ):
                    transcript = fetch_transcript(video_id)
                    if not transcript:
                        _mark_failed(video_id)
                        tg_send(chat_id, t("bot.no_transcript"))
                        continue

                    log.info(f"Transcripción: {len(transcript)} chars")

                    video_url = f"https://youtu.be/{video_id}"
                    try:
                        summary = summarize_transcript(
                            transcript,
                            video_url,
                            GOOGLE_API_KEY,
                            os.environ.get("SUMMARY_LANGUAGE", "es"),
                            judge=compose_judge(GOOGLE_API_KEY),
                        )
                    except RuntimeError as e:
                        log.error(f"Gemini error: {redact_secrets(str(e))}")
                        _mark_failed(video_id)
                        tg_send(
                            chat_id,
                            t("bot.gemini_error", error=redact_secrets(str(e))[:200]),
                        )
                        continue
                    finally:
                        last_gemini_time = time.time()

                    cleaned = clean_result(summary)
                    is_valid, errors = verify_summary(cleaned)
                    if not is_valid:
                        # Criterio único del «casi» (decisión de Miguel,
                        # 14 dic): se entrega el mejor intento, avisando
                        # de que quedó fuera de banda — no se rechaza.
                        log.warning(
                            f"Resumen fuera de banda para {video_id} "
                            f"(se entrega el mejor intento): {errors}"
                        )
                        tg_send(chat_id, t("bot.out_of_band", chars=len(cleaned)))

                    # Solo marcar como procesado si el resumen se envió con
                    # éxito (en banda o como mejor intento entregado)
                    sent_ok = tg_send_long(chat_id, cleaned)
                    if sent_ok:
                        _processed_ids.add(video_id)
                        _failed_ids.pop(video_id, None)
                        if len(_processed_ids) > _MAX_PROCESSED:
                            _processed_ids.clear()
                        log.info(f"Resumen enviado ({len(cleaned)} chars)")
                    else:
                        _mark_failed(video_id)
                        log.error(
                            f"Fallo al enviar resumen por Telegram para {video_id}"
                        )

        except requests.exceptions.Timeout:
            continue
        except requests.exceptions.ConnectionError as e:
            log.warning(f"Connection error, reintento en 10s: {str(e)[:80]}")
            time.sleep(10)
            continue
        except KeyboardInterrupt:
            log.info("Bot detenido por el usuario")
            break
        except Exception as e:
            log.error(f"Error inesperado: {str(e)[:200]}")
            time.sleep(5)

    log.info("Bot finalizado")


if __name__ == "__main__":
    if __package__ is None:
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    main()
