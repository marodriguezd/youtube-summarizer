import { describe, expect, it } from "vitest";

import { toTelegramFormat } from "../core/telegram";
import { toWhatsAppFormat } from "../core/whatsapp";

// Auditoría del 23 dic 2026 de los dos formateadores de «Copiar para…»
// contra las reglas reales de cada plataforma. Fuentes:
// - WhatsApp: Centro de ayuda, «Cómo formatear tus mensajes» —
//   *negrita*, _cursiva_, ~tachado~ (simple), ```monoespaciado```,
//   `código`, listas «- »/«1. » y citas «> » al inicio de línea; sin
//   encabezados, sin enlaces con texto, sin subrayado ni spoiler y
//   sin mecanismo de escape.
// - Telegram: Bot API, «Formatting options → Markdown style» (el
//   clásico): *negrita*, _cursiva_, `código`, ```pre```, [texto](url);
//   las entidades no se anidan; no hay tachado, subrayado, spoiler ni
//   citas; fuera de una entidad se escapan '_', '*', '`' y '[' con
//   «\», y dentro de una entidad no se escapa: se cierra y se reabre
//   (_snake_\__case_; *2*\**2=4*).
//
// Cada caso: entrada canónica → salida esperada. Los que ya salían
// bien quedan como regresión; los que salían mal son los arreglos de
// esta pieza (antes/después en el informe de la auditoría).

// El resumen real de la noche del 22 dic (el vídeo 1AclFwhkWhM, en
// banda con 1894 caracteres), en su forma canónica.
const RAM = [
  "📊 **Cómo funciona la memoria RAM y por qué importa al jugar**",
  "",
  "### 🚨 Punto principal",
  "",
  "- La **RAM** guarda los datos que el procesador necesita en cada instante, y su velocidad marca cuántos puede entregar por segundo sin hacerle esperar.",
  "- Más capacidad no da más rendimiento si el sistema nunca la llena: lo que manda es el equilibrio entre **cantidad**, **frecuencia** y **latencia**.",
  "",
  "### 💡 Ideas clave",
  "",
  "- La **frecuencia** indica cuántas operaciones por segundo completa la memoria; la **latencia CL** mide los ciclos que tarda en responder a una petición.",
  "- Cuando la RAM se agota, el sistema vuelca datos al disco y todo se vuelve lento de golpe: ese es el síntoma que sí justifica ampliar capacidad.",
  "",
  "[Video completo](https://www.youtube.com/watch?v=1AclFwhkWhM)",
].join("\n");

const RAM_COMMON = [
  "📊 *Cómo funciona la memoria RAM y por qué importa al jugar*",
  "",
  "🚨 *Punto principal*",
  "",
  "• La *RAM* guarda los datos que el procesador necesita en cada instante, y su velocidad marca cuántos puede entregar por segundo sin hacerle esperar.",
  "• Más capacidad no da más rendimiento si el sistema nunca la llena: lo que manda es el equilibrio entre *cantidad*, *frecuencia* y *latencia*.",
  "",
  "💡 *Ideas clave*",
  "",
  "• La *frecuencia* indica cuántas operaciones por segundo completa la memoria; la *latencia CL* mide los ciclos que tarda en responder a una petición.",
  "• Cuando la RAM se agota, el sistema vuelca datos al disco y todo se vuelve lento de golpe: ese es el síntoma que sí justifica ampliar capacidad.",
  "",
];

const RAM_WHATSAPP = [
  ...RAM_COMMON,
  "🎥 *Video completo:*",
  "https://www.youtube.com/watch?v=1AclFwhkWhM",
].join("\n");

const RAM_TELEGRAM = [
  ...RAM_COMMON,
  "[Video completo](https://www.youtube.com/watch?v=1AclFwhkWhM)",
].join("\n");

describe("auditoría · resúmenes reales completos", () => {
  it("WhatsApp: el resumen de la RAM, entero", () => {
    expect(toWhatsAppFormat(RAM)).toBe(RAM_WHATSAPP);
  });

  it("Telegram: el resumen de la RAM, entero", () => {
    expect(toTelegramFormat(RAM)).toBe(RAM_TELEGRAM);
  });

  it("alemán: titulares y negritas con diéresis y ß", () => {
    const input = [
      "📊 **RAM erklärt: Takt, Latenz und Kapazität**",
      "",
      "### 🚨 Hauptpunkt",
      "",
      "- Die **Frequenz** bestimmt, wie viele Operationen pro Sekunde möglich sind; die **Größe** allein genügt nicht.",
    ].join("\n");
    const expected = [
      "📊 *RAM erklärt: Takt, Latenz und Kapazität*",
      "",
      "🚨 *Hauptpunkt*",
      "",
      "• Die *Frequenz* bestimmt, wie viele Operationen pro Sekunde möglich sind; die *Größe* allein genügt nicht.",
    ].join("\n");
    expect(toWhatsAppFormat(input)).toBe(expected);
    expect(toTelegramFormat(input)).toBe(expected);
  });

  it("chino: cabecera sin espacios se envuelve entera", () => {
    const input = ["📊 **内存如何工作**", "", "### 主要观点", "", "- **频率**决定每秒操作次数。"].join("\n");
    const expected = ["📊 *内存如何工作*", "", "*主要观点*", "", "• *频率*决定每秒操作次数。"].join("\n");
    expect(toWhatsAppFormat(input)).toBe(expected);
    expect(toTelegramFormat(input)).toBe(expected);
  });

  it("árabe: el énfasis convierte igual en texto RTL", () => {
    const input = ["### 🚨 النقطة الرئيسية", "", "- **الذاكرة** تخزن البيانات مؤقتا."].join("\n");
    const expected = ["🚨 *النقطة الرئيسية*", "", "• *الذاكرة* تخزن البيانات مؤقتا."].join("\n");
    expect(toWhatsAppFormat(input)).toBe(expected);
    expect(toTelegramFormat(input)).toBe(expected);
  });
});

// [nombre, entrada, salida WhatsApp, salida Telegram]
const CASES: Array<[string, string, string, string]> = [
  [
    "tachado: WhatsApp lo pinta con una virgulilla; el clásico no lo tiene",
    "Un ~~error común~~ frecuente",
    "Un ~error común~ frecuente",
    "Un error común frecuente",
  ],
  [
    "subrayado: ninguna de las dos plataformas lo pinta",
    "Un __dato clave__ aquí",
    "Un dato clave aquí",
    "Un dato clave aquí",
  ],
  [
    "spoiler: ninguna de las dos plataformas lo pinta al pegar",
    "El final: ||muere el mentor||",
    "El final: muere el mentor",
    "El final: muere el mentor",
  ],
  [
    "cita: WhatsApp la pinta con «> » desde 2024; el clásico la pierde",
    "> Como dice el autor: sin atajos",
    "> Como dice el autor: sin atajos",
    "Como dice el autor: sin atajos",
  ],
  [
    "código en línea: intacto en las dos",
    "Usa `npm run build` para compilar",
    "Usa `npm run build` para compilar",
    "Usa `npm run build` para compilar",
  ],
  [
    "marcas dentro de código en línea: el contenido es literal",
    "El patrón `a *b* c` multiplica",
    "El patrón `a *b* c` multiplica",
    "El patrón `a *b* c` multiplica",
  ],
  [
    "bloque cercado con énfasis dentro: literal entero",
    "```\nconst x = a **b** + *c*;\n```",
    "```\nconst x = a **b** + *c*;\n```",
    "```\nconst x = a **b** + *c*;\n```",
  ],
  [
    "enlace con paréntesis en la URL: el destino no se trunca",
    "Ver [Función](https://es.wikipedia.org/wiki/Función_(matemáticas)) hoy",
    "Ver Función: https://es.wikipedia.org/wiki/Función_(matemáticas) hoy",
    "Ver [Función](https://es.wikipedia.org/wiki/Función_(matemáticas)) hoy",
  ],
  [
    "cabecera ya en negrita: no se envuelve dos veces",
    "### **Conclusión final**",
    "*Conclusión final*",
    "*Conclusión final*",
  ],
  [
    "cabecera con emoji y negrita: el emoji queda fuera, sin duplicar",
    "### 🚨 **Punto principal**",
    "🚨 *Punto principal*",
    "🚨 *Punto principal*",
  ],
  [
    "subviñeta sangrada: pasa a «•» conservando el sangrado",
    "- Principal\n  - Subordinada",
    "• Principal\n  • Subordinada",
    "• Principal\n  • Subordinada",
  ],
  [
    "lista numerada: WhatsApp la pinta nativa; en Telegram se lee tal cual",
    "1. Abre el menú\n2. Pulsa guardar",
    "1. Abre el menú\n2. Pulsa guardar",
    "1. Abre el menú\n2. Pulsa guardar",
  ],
  [
    "negrita con asterisco literal: WhatsApp la deja en texto; Telegram cierra y reabre (spec)",
    "La cuenta es **2 * 3 = 6** en total",
    "La cuenta es 2 * 3 = 6 en total",
    "La cuenta es *2 *\\** 3 = 6* en total",
  ],
  [
    "cursiva con guion bajo dentro: WhatsApp la deja en texto; Telegram cierra y reabre (spec)",
    "El campo *snake_case* manda",
    "El campo snake_case manda",
    "El campo _snake_\\__case_ manda",
  ],
  [
    "triple énfasis: WhatsApp anida; el clásico se queda la negrita",
    "Es ***muy importante*** esto",
    "Es *_muy importante_* esto",
    "Es *muy importante* esto",
  ],
  [
    "cursiva anidada en negrita: WhatsApp anida; el clásico la aplana",
    "**texto con *cursiva* dentro**",
    "*texto con _cursiva_ dentro*",
    "*texto con cursiva dentro*",
  ],
  [
    "énfasis pegado a puntuación",
    "La **palabra**, y *esto*.",
    "La *palabra*, y _esto_.",
    "La *palabra*, y _esto_.",
  ],
  [
    "viñeta con tachado dentro",
    "- Un ~~error~~ común",
    "• Un ~error~ común",
    "• Un error común",
  ],
  [
    "negrita con guion bajo dentro: el «_» es literal dentro de la negrita",
    "El campo **snake_case** manda",
    "El campo *snake_case* manda",
    "El campo *snake_case* manda",
  ],
  [
    "regla horizontal: sin marcas rotas en ninguna",
    "---",
    "---",
    "---",
  ],
  [
    "líneas vacías múltiples: pasan tal cual",
    "Uno\n\n\n\nDos",
    "Uno\n\n\n\nDos",
    "Uno\n\n\n\nDos",
  ],
  [
    "viñeta con enlace dentro",
    "- Ver [la guía](https://example.com/guia) completa",
    "• Ver la guía: https://example.com/guia completa",
    "• Ver [la guía](https://example.com/guia) completa",
  ],
  [
    "cabecera que es solo un enlace: Telegram no anida el enlace en negrita",
    "### [Video](https://example.com/v)",
    "*Video: https://example.com/v*",
    "[Video](https://example.com/v)",
  ],
];

describe("auditoría · batería por reglas", () => {
  it.each(CASES)("%s", (_name, input, whatsapp, telegram) => {
    expect(toWhatsAppFormat(input)).toBe(whatsapp);
    expect(toTelegramFormat(input)).toBe(telegram);
  });
});

// Casos solo de Telegram: el escapado que la spec prescribe y que
// WhatsApp no tiene (en WhatsApp la salida esperada es la entrada:
// no hay mecanismo y tocar el texto sería peor).
describe("auditoría · Telegram, escapado de la prosa", () => {
  it("identificadores con «_»: sin escape emparejarían cursivas falsas", () => {
    const input = "Los campos fecha_actual y hora_actual se guardan";
    expect(toTelegramFormat(input)).toBe(
      "Los campos fecha\\_actual y hora\\_actual se guardan",
    );
    expect(toWhatsAppFormat(input)).toBe(input);
  });

  it("asterisco suelto en prosa: se escapa", () => {
    expect(toTelegramFormat("Cuesta 5 * 3 créditos")).toBe(
      "Cuesta 5 \\* 3 créditos",
    );
    expect(toWhatsAppFormat("Cuesta 5 * 3 créditos")).toBe(
      "Cuesta 5 * 3 créditos",
    );
  });

  it("asteriscos con espacios no son énfasis: se escapan, no se convierten", () => {
    expect(toTelegramFormat("La operación a * b * c está definida")).toBe(
      "La operación a \\* b \\* c está definida",
    );
  });

  it("corchete literal: se escapa el «[» para que no abra un enlace fantasma", () => {
    expect(toTelegramFormat("El token [sic] marca la cita")).toBe(
      "El token \\[sic] marca la cita",
    );
    expect(toWhatsAppFormat("El token [sic] marca la cita")).toBe(
      "El token [sic] marca la cita",
    );
  });

  it("la URL desnuda no se escapa aunque lleve guiones bajos", () => {
    expect(
      toTelegramFormat(
        "Fuente: https://example.com/mi_lista_2026 y el campo otro_campo",
      ),
    ).toBe(
      "Fuente: https://example.com/mi_lista_2026 y el campo otro\\_campo",
    );
  });
});

describe("auditoría · WhatsApp, decisiones propias", () => {
  it("un enlace solo en su línea recibe el tratamiento del vídeo (contrato canónico)", () => {
    // La forma canónica cierra siempre con la línea del vídeo; una
    // línea que es solo un enlace ES esa línea por contrato.
    expect(toWhatsAppFormat("[Documentación](https://example.com/docs)")).toBe(
      "🎥 *Documentación:*\nhttps://example.com/docs",
    );
  });
});
