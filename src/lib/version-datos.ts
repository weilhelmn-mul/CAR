// Contador de cambios de datos (solo servidor).
// Sirve para invalidar cachés de lecturas: cualquier escritura en la base de
// datos incrementa la generación, y las cachés que guardan la generación al
// crearse se consideran obsoletas en cuanto hay una escritura posterior.
// Así las exportaciones e informes SIEMPRE ven los datos recién guardados,
// mientras que las lecturas repetidas sin cambios reutilizan el caché y
// consumen mucha menos cuota (crítico en Firestore de capa gratuita).
let generacion = 0

export function marcarCambioDatos(): void {
  generacion++
}

export function generacionDatos(): number {
  return generacion
}
