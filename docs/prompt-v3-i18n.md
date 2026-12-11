# Lógica v3 — prompt canónico en inglés + idioma de salida configurable

## Qué cambia

- **`SUMMARIZER_PROMPT` v3**: la misma lógica v2 (ignorar sponsors y
  autopromo, datos duros, opiniones atribuidas, secciones según el vídeo,
  banda 1780-1980) redactada **en inglés**, que es como mejor rinden las
  instrucciones con Gemini y el idioma neutro para portar la lógica a la
  app (TypeScript) sin ambigüedades de traducción.
- **Idioma de salida como parámetro**: nueva preferencia `SUMMARY_LANGUAGE`
  (campo de `config.py`, variable de entorno y `.env`; defecto `es`). El
  prompt recibe `{output_language}` con el nombre del idioma
  (`LANGUAGE_NAMES`: es, en, pt, fr, de, it, ca; códigos fuera del mapa
  pasan tal cual) y ordena escribir el resumen **y las cabeceras** en ese
  idioma siguiendo la plantilla. `call_gemini(..., output_language="es")`
  lo propaga; `bot.py` y `pipeline.py` lo leen del entorno.
- El resto de la lógica no cambia: verificador con banda, bucle de
  reintentos con refuerzo bidireccional y entrega best-effort son
  exactamente los de la v2. (Los mensajes internos del verificador y del
  refuerzo se mantienen en español: son diagnósticos internos, no salida
  al usuario.)

## Validación (2026-12-11, llamadas reales a gemini-3.5-flash-lite, un solo intento)

| Caso | Caracteres | Verificación |
|---|---|---|
| Veritasium (EN→ES) | 1867 | ✅ en banda a la primera |
| Redes sociales (ES→ES) | 1849 | ✅ en banda a la primera |
| TED Ken Robinson (ES→ES) | 1556 | corto (el bucle de producción lo empuja a banda) |
| TED Ken Robinson (ES→**EN**) | 1248 | estructura ✅, corto; cabeceras y atribución en inglés correctas |

El v3 iguala o mejora al v2 en densidad (2 de 4 en banda sin reintentos,
frente a 0 de 3 del v2 con banda en la misma modalidad) y la preferencia
de idioma funciona de punta a punta.

## Tests

95/95 en verde (47 + 26 + 22): estructura del prompt v3, mapeo de
idiomas `language_name` y propagación del idioma al prompt enviado a
Gemini, además de toda la suite anterior.
