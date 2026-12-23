// Etiqueta de grupo de la casa: la receta tipográfica de los títulos
// que encabezan un grupo o sección (mayúsculas, tracking ancho, en el
// primario). Es una cadena de clases y no un componente porque sus
// tres consumidores la visten sobre elementos distintos — CardTitle
// como h2 en Ajustes y en «último» de Resumir, FieldLabel en el campo
// de URL, h2 desnudo en el Historial — y cada uno conserva su
// semántica; lo que se comparte es solo la receta. Vive aquí, junto a
// las vistas que la consumen, por el mismo motivo que FIELD_LABEL
// vive en settings-view: es receta de presentación de las vistas, no
// del core ni de un primitivo ui/.
export const GROUP_LABEL =
  "text-xs font-semibold tracking-widest text-primary uppercase";
