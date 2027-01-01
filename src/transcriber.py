#!/usr/bin/env python3
"""
transcriber.py — Obtiene transcripciones de YouTube.
Métodos: NoteGPT.io (login automático con re-login si expira) → youtube-transcript-api (fallback).
Prioridad de idiomas: es > es-ES > es-419 > en > en-US > en-GB.

NoteGPT se usa con la cuenta personal del propio usuario (NG_EMAIL / NG_PASSWORD
en su .env local), igual que si iniciara sesión en la web. Es opcional: sin
credenciales se usa directamente youtube-transcript-api.
"""

import logging
import os
import re
import time
from urllib.parse import parse_qs, urlparse

import requests

log = logging.getLogger("transcriber")

NOTE_SESSION = None
NOTE_TOKEN_TIME = 0

LANG_PRIORITY = ("es", "es-ES", "es-419", "en", "en-US", "en-GB")
_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


def extract_video_id(text: str) -> str | None:
    urls = re.findall(r"(https?://[^\s]+)", text)
    for url in urls:
        parsed = urlparse(url)
        if parsed.hostname in ("youtu.be",):
            vid = parsed.path.lstrip("/").split("?")[0]
            if _VIDEO_ID_RE.match(vid):
                return vid
        if parsed.hostname in (
            "www.youtube.com",
            "youtube.com",
            "m.youtube.com",
            "music.youtube.com",
            "www.youtube-nocookie.com",
            "youtube-nocookie.com",
        ):
            if parsed.path == "/watch":
                vid = parse_qs(parsed.query).get("v", [None])[0]
                if vid and _VIDEO_ID_RE.match(vid):
                    return vid
            for prefix in ("/embed/", "/v/", "/shorts/", "/live/"):
                if parsed.path.startswith(prefix):
                    vid = parsed.path[len(prefix) :].split("?")[0]
                    if _VIDEO_ID_RE.match(vid):
                        return vid
    return None


def note_login(force: bool = False) -> bool:
    """Inicia sesión en NoteGPT con la cuenta del usuario y reutiliza la sesión ~25 min."""
    global NOTE_SESSION, NOTE_TOKEN_TIME
    now = time.time()
    if not force and NOTE_SESSION is not None and (now - NOTE_TOKEN_TIME) < 1500:
        return True
    try:
        email = os.environ.get("NG_EMAIL")
        password = os.environ.get("NG_PASSWORD")
        if not email or not password:
            log.warning("NoteGPT: NG_EMAIL/NG_PASSWORD no configurados")
            return False
        s = requests.Session()
        s.headers.update(
            {
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
                "Accept": "application/json, text/plain, */*",
                "Origin": "https://notegpt.io",
                "Referer": "https://notegpt.io/youtube-transcript-generator",
            }
        )
        r = s.post(
            "https://notegpt.io/api/v1/auth/email/login",
            json={"email": email, "password": password},
            timeout=15,
        )
        data = r.json()
        if data.get("code") == 100000:
            token = data["data"]["access_token"]
            s.headers.update({"Authorization": f"Bearer {token}"})
            old_session = NOTE_SESSION
            NOTE_SESSION = s
            NOTE_TOKEN_TIME = now
            # La sesión sustituida se cierra (M-P7): antes quedaba abierta.
            if old_session is not None and old_session is not s:
                old_session.close()
            return True
        log.warning(f"NoteGPT login falló: {data.get('message', data)}")
        return False
    except Exception as e:
        log.warning(f"NoteGPT login exception: {e}")
        return False


def _extract_from_tracks(lang_dict: dict) -> str | None:
    if not isinstance(lang_dict, dict):
        return None
    for track in ("custom", "default", "auto"):
        segs = lang_dict.get(track, [])
        if segs:
            texts = [s.get("text", "") for s in segs if isinstance(s, dict)]
            if texts:
                return " ".join(texts)
    return None


def _parse_note_transcript(data: dict) -> str | None:
    transcripts = data.get("data", {}).get("transcripts", {})
    if not isinstance(transcripts, dict):
        return None
    for lang in LANG_PRIORITY:
        if lang in transcripts:
            result = _extract_from_tracks(transcripts[lang])
            if result:
                return result
    # Fuera de la prioridad: se acepta el primer idioma disponible,
    # pero queda registrado cuál (M-P9; antes era silencioso).
    first_key = next(iter(transcripts), None)
    if first_key is not None:
        log.warning(
            f"NoteGPT: transcripción en idioma fuera de la prioridad ({first_key})"
        )
    first_lang = next(iter(transcripts.values()), {})
    return _extract_from_tracks(first_lang)


def _extract_texts(transcript) -> list[str]:
    """
    Normaliza segmentos de transcripción: acepta list de dicts, objetos con .text, o strings.
    Filtra vacíos y whitespace redundante. Devuelve lista de strings no-vacíos.
    """
    out: list[str] = []
    for seg in transcript:
        if isinstance(seg, dict):
            t = seg.get("text", "")
        elif hasattr(seg, "text"):
            t = seg.text
        elif isinstance(seg, str):
            t = seg
        else:
            continue
        t = t.strip()
        if t:
            out.append(t)
    return out


def fetch_transcript(video_id: str) -> str | None:
    for attempt in range(2):
        if not note_login(force=(attempt > 0)):
            break
        try:
            url = "https://notegpt.io/api/v2/video-transcript"
            params = {"platform": "youtube", "video_id": video_id}
            r = NOTE_SESSION.get(url, params=params, timeout=30)
            data = r.json()

            if data.get("code") == 100000:
                result = _parse_note_transcript(data)
                if result:
                    return result
                log.warning("NoteGPT: sin transcripción disponible")
                break
            # 164003: el «login expired» que NoteGPT emite hoy (2027-01-02)
            elif data.get("code") in (100020, 100001, 164003):
                log.warning("NoteGPT: sesión expirada, re-login forzado...")
                continue
            else:
                log.warning(
                    f"NoteGPT: code {data.get('code')}: {data.get('message', '')}"
                )
                if attempt == 0:
                    continue
                break
        except Exception as e:
            log.warning(f"NoteGPT error (intento {attempt + 1}): {e}")
            if attempt == 0:
                continue
            break

    try:
        from youtube_transcript_api import YouTubeTranscriptApi

        api = YouTubeTranscriptApi()
        tl = api.list(video_id)
        for lang in LANG_PRIORITY:
            try:
                sel = tl.find_transcript([lang])
                transcript = sel.fetch()
                texts = _extract_texts(transcript)
                if texts:
                    return " ".join(texts)
            except Exception:
                continue
        for t in tl:
            try:
                raw = t.fetch()
            except Exception as e:
                log.warning(
                    f"youtube-transcript-api: fallo al fetch idioma "
                    f"{getattr(t, 'language_code', '?')}: {e}"
                )
                continue
            texts = _extract_texts(raw)
            if texts:
                return " ".join(texts)
        return None
    except ImportError:
        log.warning("youtube-transcript-api no disponible")
        return None
    except Exception as e:
        log.warning(f"YouTube fallback error: {e}")
        return None
