# Corpus de conformidad — procedencia

Estos dos ficheros son las **salidas reales de Gemini** que alimentan los
casos `real_*` de `app/core/fixtures/verify_fixtures.json` (generado por
`app/tools/gen_fixtures.py`). Viven en el repo desde la auditoría I-T5
(14 dic 2026): antes el generador los leía de `~/workspace/ys-ab/`, fuera
del repositorio, y el corpus no era regenerable desde un clon limpio.

- `results.json` — comparativa A/B de prompts v1/v2 (11 dic 2026):
  3 vídeos, con la salida de cada versión en `["<video_id>"]["v1"|"v2"]["output"]`.
- `results_v3.json` — salidas de la v3 canónica (11 dic 2026):
  4 entradas (`veritasium_es`, `ted_es`, `redes_es`, `ted_en`) con su
  `["output"]`.

Son salidas de modelo congeladas a propósito: su valor es ser entradas
reales y estables contra las que el verificador Python y el TS deben
coincidir al carácter. No editarlos a mano; si algún día se amplía el
corpus, se añaden salidas reales nuevas documentando aquí su origen.
