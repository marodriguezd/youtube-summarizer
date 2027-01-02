import { describe, expect, it } from "vitest";
import {
  BLOCK_TARGET_TOKENS,
  CHARS_PER_TOKEN,
  PARAGRAPH_STRETCH_TOKENS,
  SINGLE_PASS_MAX_TOKENS,
  countWords,
  estimateTokens,
  groupSummaries,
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
  it.for(cases)("$0", ([, input, expected]) => {
    expect(countWords(input)).toBe(expected);
  });
});

describe("estimateTokens", () => {
  const cases: Array<[string, string, number]> = [
    ["vacío", "", 0],
    ["un carácter", "a", 1],
    ["36 caracteres: 10 exactos", "a".repeat(36), 10],
    ["4 caracteres: el ceil redondea hacia arriba", "a".repeat(4), 2],
    // La fila medida del informe (2 ene 2027): 12.000 caracteres
    // de prosa ES contaron 3.321 tokens reales; el estimador
    // calibrado da 3.334 (error ~0,4 %).
    ["12.000 caracteres de la medición", "a".repeat(12000), 3334],
    // Caracteres astrales cuentan 1 (puntos de código, como el
    // len() de Python y el charCount del core).
    ["emoji astrales cuentan uno", "📊".repeat(36), 10],
  ];
  it.for(cases)("$0", ([, input, expected]) => {
    expect(estimateTokens(input)).toBe(expected);
  });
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
      target: 16,
      stretch: 8,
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
      target: 17,
      stretch: 10,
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
      target: 17,
      stretch: 9,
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
      target: 25,
      stretch: 5,
      expected: [
        "palabra1 palabra2 palabra3 palabra4 palabra5 palabra6 palabra7 palabra8 palabra9 palabra10",
        "palabra11 palabra12 palabra13 palabra14 palabra15 palabra16 palabra17 palabra18 palabra19",
        "palabra20 palabra21 palabra22 palabra23 palabra24 palabra25",
      ],
    },
  ];

  it.for(cases)("$name", (c) => {
    expect(splitIntoBlocks(c.input, c.target, c.stretch)).toEqual(c.expected);
  });
});

describe("splitIntoBlocks: invariantes", () => {
  it("párrafo gigante: empaqueta por frases y ningún bloque corta una frase", () => {
    const sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez.";
    const input = Array.from({ length: 30 }, () => sentence).join(" ");
    const blocks = splitIntoBlocks(input, 153, 75);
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
    const blocks = splitIntoBlocks(input, 15, 8);
    expect(blocks.length).toBeGreaterThan(1);
    expect(blocks.join(" ").split(/\s+/u)).toEqual(input.replace(/\n\n/g, " ").split(/\s+/u));
    for (const b of blocks) {
      expect(estimateTokens(b)).toBeLessThanOrEqual(15 + 8);
    }
  });

  it("determinista: dos pasadas dan el mismo resultado", () => {
    const input = "Una frase breve. Otra frase breve más. Y una tercera para cerrar.";
    expect(splitIntoBlocks(input, 12, 5)).toEqual(splitIntoBlocks(input, 12, 5));
  });

  it("con los valores por defecto, 1.200 frases dan bloques de 5.330/5.330/1.340 palabras", () => {
    const sentence = "Uno dos tres cuatro cinco seis siete ocho nueve diez.";
    const input = Array.from({ length: 1200 }, () => sentence).join(" ");
    const blocks = splitIntoBlocks(input);
    expect(blocks.map((b) => countWords(b))).toEqual([5330, 5330, 1340]);
    for (const b of blocks) {
      expect(estimateTokens(b)).toBeLessThanOrEqual(BLOCK_TARGET_TOKENS);
    }
  });

  it("constantes decididas (2 ene 2027)", () => {
    expect(SINGLE_PASS_MAX_TOKENS).toBe(12000);
    expect(BLOCK_TARGET_TOKENS).toBe(8000);
    expect(PARAGRAPH_STRETCH_TOKENS).toBe(450);
    expect(CHARS_PER_TOKEN).toBe(3.6);
  });
});

describe("groupSummaries", () => {
  it("sin resúmenes: sin grupos", () => {
    expect(groupSummaries([])).toEqual([]);
  });

  it("agrupa bajo el techo conservando el orden", () => {
    // 10.800 caracteres ≈ 3.000 tokens estimados por resumen:
    // el unido de 3 estima 9.002 (con separadores) y el de 4 se
    // pasa del techo (12.002), así que el cuarto abre grupo.
    const summaries = ["x".repeat(10800), "y".repeat(10800), "z".repeat(10800), "w".repeat(10800)];
    const groups = groupSummaries(summaries);
    expect(groups).toEqual([
      ["x".repeat(10800), "y".repeat(10800), "z".repeat(10800)],
      ["w".repeat(10800)],
    ]);
    for (const group of groups) {
      expect(estimateTokens(group.join("\n\n"))).toBeLessThanOrEqual(12000);
    }
  });

  it("en el techo exacto se queda junto; un carácter más lo parte", () => {
    const pair = ["a".repeat(21599), "b".repeat(21599)];
    expect(groupSummaries(pair)).toEqual([pair]);
    const over = ["a".repeat(21601), "b".repeat(21601)];
    expect(groupSummaries(over)).toEqual([[over[0]], [over[1]]]);
  });

  it("un resumen que solo ya supera el techo forma su propio grupo", () => {
    const big = "q".repeat(50000);
    expect(groupSummaries([big, "a".repeat(100)])).toEqual([[big], ["a".repeat(100)]]);
  });
});
