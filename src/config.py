"""
config.py — Gestor de configuración (.env) multiplataforma.
Carga, guarda y valida credenciales desde archivo .env + variables de entorno.
"""

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = PROJECT_ROOT / ".env"

FIELDS = {
    "GOOGLE_API_KEY": {
        "label": "Google API Key",
        "required": True,
        "secret": True,
        "help": "https://aistudio.google.com/app/apikey",
    },
    "TELEGRAM_BOT_TOKEN": {
        "label": "Telegram Bot Token",
        "required": True,
        "secret": True,
        "help": "Crea un bot con @BotFather en Telegram",
    },
    "NG_EMAIL": {
        "label": "NoteGPT Email",
        "required": False,
        "secret": False,
        "help": "Opcional — https://notegpt.io — para transcripciones más fiables",
    },
    "NG_PASSWORD": {
        "label": "NoteGPT Password",
        "required": False,
        "secret": True,
        "help": "Opcional — contraseña de NoteGPT",
    },
    "SUMMARY_LANGUAGE": {
        "label": "Summary Language",
        "required": False,
        "secret": False,
        "help": "Opcional — idioma del resumen (por defecto: es)",
    },
    "UI_LANGUAGE": {
        "label": "UI Language",
        "required": False,
        "secret": False,
        "help": "Opcional — idioma de la interfaz (por defecto: es)",
    },
    "GEMINI_MODEL": {
        "label": "Gemini Model",
        "required": False,
        "secret": False,
        "help": "Opcional — modelo primario (por defecto: gemini-3.5-flash-lite)",
    },
}


def _parse_env_file() -> dict[str, str]:
    """Lee y parsea pares clave=valor desde ENV_PATH si existe."""
    data = {}
    if not ENV_PATH.exists():
        return data
    with open(ENV_PATH) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                v = v.strip()
                # Solo se retira UN par de comillas coincidente (M-P10):
                # el strip de comillas a secas corrompía secretos que
                # empiezan o acaban en comilla.
                if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                    v = v[1:-1]
                if v:
                    data[k.strip()] = v
    return data


def load_env():
    """Carga .env en os.environ si existe y las vars no están ya definidas."""
    for k, v in _parse_env_file().items():
        os.environ.setdefault(k, v)


def get_creds() -> dict:
    """Lee credenciales actuales (desde .env + os.environ)."""
    creds = _parse_env_file()
    for key in FIELDS:
        env_val = os.environ.get(key)
        if env_val:
            creds[key] = env_val
    return creds


def _write_env_file(data: dict) -> None:
    """Escribe el .env con permisos 0600 DESDE su creación (M-P10)."""
    fd = os.open(ENV_PATH, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        for key in FIELDS:
            if key in data:
                f.write(f"{key}={data[key]}\n")
        for key in data:
            if key not in FIELDS:
                f.write(f"{key}={data[key]}\n")
    os.chmod(ENV_PATH, 0o600)


def save_creds(creds: dict):
    """Guarda credenciales en .env."""
    for key, value in creds.items():
        # Un salto de línea inyectaría claves nuevas en el .env (M-P10).
        if "\n" in str(value) or "\r" in str(value):
            raise ValueError(f"Valor con salto de línea no permitido: {key}")
    current = _parse_env_file()
    current.update(creds)
    _write_env_file(current)


def delete_cred(key: str) -> bool:
    """Borra una credencial del .env y del entorno (M-P11).

    Devuelve True si la clave existía en alguno de los dos sitios.
    """
    current = _parse_env_file()
    existed = key in current or bool(os.environ.get(key))
    current.pop(key, None)
    os.environ.pop(key, None)
    if ENV_PATH.exists():
        _write_env_file(current)
    return existed


def validate_creds(creds: dict | None = None) -> dict:
    """Valida credenciales. Devuelve dict con key -> True/False/None."""
    if creds is None:
        creds = get_creds()
    result = {}
    for key, info in FIELDS.items():
        val = creds.get(key, "")
        if info["required"]:
            result[key] = bool(val) and len(val) > 5
        elif not val:
            result[key] = None
        else:
            # Legible (M-P15): la forma anterior mezclaba `and` y el
            # condicional con una precedencia tramposa.
            result[key] = len(val) > 2
    return result


def has_minimum() -> bool:
    """True si las credenciales obligatorias están configuradas."""
    creds = get_creds()
    return bool(creds.get("GOOGLE_API_KEY")) and bool(creds.get("TELEGRAM_BOT_TOKEN"))


def get_env_path() -> Path:
    return ENV_PATH
