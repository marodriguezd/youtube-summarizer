"""
setup_flow.py — Núcleo compartido del asistente de configuración.
Las pieles (gui.py en tkinter, tui.py en terminal) recogen valores y
pintan veredictos; el flujo de validar → guardar vive aquí una vez.
La persistencia y las reglas de validación siguen en config.py.
"""

try:
    from .config import FIELDS, delete_cred, save_creds, validate_creds
except ImportError:
    from src.config import FIELDS, delete_cred, save_creds, validate_creds


def partition_results(results: dict) -> tuple[list[str], list[str]]:
    """Parte un resultado de validate_creds en (inválidas, opcionales vacías).

    Inválidas: claves con False (obligatorias sin valor válido).
    Opcionales vacías: claves con None (sin valor, sin exigencia).
    """
    missing = [k for k, v in results.items() if v is False]
    optional = [k for k, v in results.items() if v is None]
    return missing, optional


def attempt_save(new_creds: dict, previous_creds: dict) -> list[str]:
    """Valida y guarda las credenciales recogidas por una piel.

    Devuelve la lista de claves inválidas: si no está vacía no se ha
    tocado nada y la piel informa del error; si está vacía, el
    guardado ya quedó aplicado.
    """
    results = validate_creds(new_creds)
    missing, _optional = partition_results(results)
    if missing:
        return missing
    # Borrar una credencial (M-P11): un campo que tenía valor
    # guardado y ahora está vacío se elimina del .env; antes el
    # merge de save_creds lo resucitaba y no había forma de borrar.
    # Se hace tras validar: si faltan obligatorias no se toca nada.
    for key in FIELDS:
        if previous_creds.get(key) and not new_creds.get(key):
            delete_cred(key)
    save_creds(new_creds)
    return []
