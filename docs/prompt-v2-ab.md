# Prompt v2 + banda 1780-1980 — diseño y comparativa A/B

## Qué cambia

1. **Prompt v2** (`SUMMARIZER_PROMPT`): mantiene la estructura afinada
   (título 📊, secciones ###, conclusión 🎯, enlace final) y añade:
   - Ignorar por completo patrocinios/publicidad, autopromoción del canal
     (suscripciones, Patreon, sorteos) y charla social sin contenido.
   - Conservar los datos duros: cifras, porcentajes, fechas, nombres,
     versiones y pasos numerados.
   - Atribuir las opiniones al autor/entrevistado, no presentarlas como hechos.
   - Secciones intermedias adaptadas al tipo de vídeo, sin forzar las que
     el vídeo no tenga.
   - Salida honesta si la transcripción es fragmentaria o solo música.
   - Longitud objetivo ~1900 caracteres, dentro de la banda.
2. **Banda de longitud 1780-1980** en `verify_summary` (89-99 % del límite
   de 2000 caracteres por mensaje de Discord): rechaza tanto el exceso
   («condensa») como el defecto («Desarrolla más cada punto…»).
3. **Bucle de reintentos hasta entrar en banda**: el modelo no sabe contar
   caracteres, así que la convergencia la fuerza el código — medición
   programática y refuerzo bidireccional en cada reintento. Red de
   seguridad de 10 intentos por modelo (`MAX_SUMMARY_ATTEMPTS`); si se
   agota, se entrega el intento más cercano a la banda en vez de fallar.
   Temperatura 0,2 (antes 0,3): con el refuerzo indicando qué cambiar,
   la baja temperatura no congela la longitud.
4. **Troceado de mensajes a 1980** (`chunk_message`/`tg_send_long`) para
   que el resumen viaje en un único mensaje.

## Comparativa A/B (2026-12-11)

Llamadas reales a `gemini-3.5-flash-lite` (vía el conector seguro de
Gemini, a temperatura por defecto y en un solo intento — sin el bucle de
producción), con transcripciones reales:

| Vídeo | v1 (caracteres) | v2 (caracteres) |
|---|---|---|
| Veritasium, matemáticas (EN, 28,9 mil, con patrocinio de Brilliant) | 1112 | **1564** |
| TED Ken Robinson (ES, 16,9 mil) | 803 | **1015** |
| Redes sociales (ES, 16,8 mil) | 1360 | **1735** |

Segunda ronda, ya con la instrucción de banda en el prompt v2:

| Vídeo | v1 | v2 con banda |
|---|---|---|
| Veritasium | 91 (generación truncada, verificación fallida) | 1199 |
| TED Ken Robinson | 941 | 844 |
| Redes sociales | 1193 | **1660** |

Lectura honesta:

- El v2 es más denso que el v1 en 5 de 6 comparaciones.
- Ni v1 ni v2 mencionaron al patrocinador en estas pasadas (el v1 ya se
  portaba ahí); la instrucción explícita queda como seguro.
- **La instrucción de banda por sí sola no clava el rango** (los modelos
  no cuentan caracteres): por eso la banda vive en el verificador y el
  bucle reintenta hasta entrar, que es donde se gana la fiabilidad.

## Tests

Suite completa en verde con el nuevo contrato (93 tests): fixtures de
«resumen válido» rellenados hasta la banda con un helper `_pad_to_band`,
puerta de longitud actualizada a 1980, test de reintentos reescrito al
comportamiento best-effort y troceado a 1980.
