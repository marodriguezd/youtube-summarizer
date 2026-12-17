import { describe, expect, it } from "vitest";
import {
  BLOCK_TARGET_WORDS,
  HIERARCHICAL_MIN_WORDS,
  PARAGRAPH_STRETCH_WORDS,
  countWords,
  splitIntoBlocks,
} from "../core/blocks";

describe("countWords", () => {
  const cases: Array<[string, string, number]> = [
    ["vacío", "", 0],
    ["solo blancos", "   \n\t  \n\n ", 0],
    ["una palabra", "resumen", 1],
    ["espacios y saltos mezclados", "uno  dos\ntres\tcuatro", 4],
    ["puntuación pegada a la palabra", "3.5 millones.", 2],
    ["frase ordinaria", "El zorro marrón salta muy alto.", 6],
  ];
  for (const [name, input, expected] of cases) {
    it(name, () => {
      expect(countWords(input)).toBe(expected);
    });
  }
});

describe("splitIntoBlocks: casos fijados", () => {
  interface SplitCase {
    name: string;
    input: string;
    target: number;
    stretch: number;
    expected: string[];
  }

  const cases: SplitCase[] = [
    {
      name: "texto corto: un solo bloque, texto normalizado",
      input: "Hola mundo.   Esto es\ncorto.",
      target: 2000,
      stretch: 250,
      expected: ["Hola mundo. Esto es corto."],
    },
    {
      name: "vacío: sin bloques",
      input: "",
      target: 10,
      stretch: 5,
      expected: [],
    },
    {
      name: "solo blancos: sin bloques",
      input: "  \n\n   \t ",
      target: 10,
      stretch: 5,
      expected: [],
    },
    {
      name: "retroceso a fin de frase: el bloque nunca corta una frase",
      input:
        "Uno dos tres cuatro cinco. Seis siete ocho nueve diez. " +
        "Once doce trece catorce quince.",
      target: 12,
      stretch: 4,
      expected: [
        "Uno dos tres cuatro cinco. Seis siete ocho nueve diez.",
        "Once doce trece catorce quince.",
      ],
    },
    {
      name: "párrafo cerca de acabar: se incluye entero y el bloque se alarga",
      input:
        "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.\n\n" +
        "La síntesis final llega.",
      target: 10,
      stretch: 6,
      expected: [
        "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.",
        "La síntesis final llega.",
      ],
    },
    {
      name: "sin estiramiento suficiente: el párrafo se parte entre bloques",
      input:
        "El zorro marrón salta muy alto. El perro perezoso duerme bajo sol.\n\n" +
        "La síntesis final llega.",
      target: 10,
      stretch: 5,
      expected: [
        "El zorro marrón salta muy alto.",
        "El perro perezoso duerme bajo sol.\n\nLa síntesis final llega.",
      ],
    },
    {
      name: "decimal con punto no es frontera de frase",
      input: "El valor es 3.5 millones de euros. Se mantiene estable.",
      target: 2000,
      stretch: 250,
      expected: ["El valor es 3.5 millones de euros. Se mantiene estable."],
    },
    {
      name: "sin puntuación: corte duro por palabras, sin perder ninguna",
      input: Array.from({ length: 25 }, (_, i) => `palabra${i + 1}`).join(" "),
      target: 10,
      stretch: 5,
      expected: [
        "palabra1 palabra2 palabra3 palabra4 palabra5 palabra6 palabra7 palabra8 palabra9 palabra10",
        "palabra11 palabra12 palabra13 palabra14 palabra15 palabra16 palabra17 palabra18 palabra19 palabra20",
        "palabra21 palabra22 palabra23 palabra24 palabra25",
      ],
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      expect(splitIntoBlocks(c.input, c.target, c.stretch)).toEqual(c.expected);
    });
  }
});

describe("splitIntoBlocks: invariantes", () => {
  it("párrafo gigante: empaqueta por frases y ningún bloque corta una frase", () => {
    const sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez.";
    const input = Array.from({ length: 30 }, () => sentence).join(" ");
    const blocks = splitIntoBlocks(input, 100, 25);
    expect(blocks.length).toBe(3);
    for (const b of blocks) {
      expect(countWords(b)).toBe(100);
      expect(b.endsWith(".")).toBe(true);
    }
  });

  it("conserva todas las palabras, en orden y sin duplicar", () => {
    const input =
      "Primera frase del primer párrafo. Segunda frase con más datos.\n\n" +
      "Otro párrafo empieza aquí. Y sigue con otra frase. La última cierra el texto.";
    const blocks = splitIntoBlocks(input, 7, 3);
    expect(blocks.length).toBeGreaterThan(1);
    expect(blocks.join(" ").split(/\s+/u)).toEqual(input.replace(/\n\n/g, " ").split(/\s+/u));
    for (const b of blocks) {
      expect(countWords(b)).toBeLessThanOrEqual(7 + 3);
    }
  });

  it("determinista: dos pasadas dan el mismo resultado", () => {
    const input = "Una frase breve. Otra frase breve más. Y una tercera para cerrar.";
    expect(splitIntoBlocks(input, 4, 2)).toEqual(splitIntoBlocks(input, 4, 2));
  });

  it("con los valores por defecto, 4.500 palabras dan bloques de 2.000/2.000/500", () => {
    const sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez.";
    const input = Array.from({ length: 450 }, () => sentence).join(" ");
    expect(countWords(input)).toBe(4500);
    const blocks = splitIntoBlocks(input);
    expect(blocks.map((b) => countWords(b))).toEqual([2000, 2000, 500]);
  });

  it("constantes decididas del plan §7", () => {
    expect(HIERARCHICAL_MIN_WORDS).toBe(4000);
    expect(BLOCK_TARGET_WORDS).toBe(2000);
    expect(PARAGRAPH_STRETCH_WORDS).toBe(250);
  });
});
