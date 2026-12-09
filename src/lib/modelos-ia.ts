// Catálogo de modelos IA disponibles (compartido cliente/servidor).
// Este archivo NO importa el SDK ni nada del servidor: lo usan tanto los
// componentes de UI como el servicio de IA del backend.
export type ModeloIA = { id: string; nombre: string; detalle: string }

// Los 3 modelos del proveedor configurado (abliteration.ai), en el orden de la
// interfaz del proveedor:
export const MODELOS_IA: ModeloIA[] = [
  { id: 'abliterated-model', nombre: 'Base', detalle: 'Abliterated Model · texto e imagen · contexto 262K' },
  { id: 'abliterated-model-large-flash', nombre: 'Large Flash', detalle: 'V4.1 Flash · texto e imagen · contexto 1M' },
  { id: 'abliterated-model-large-v2', nombre: 'Large v2', detalle: 'GLM 5.3 · texto · contexto 1M' },
]

// Modelo usado cuando ni la interfaz ni ZAI_MODELO indican uno para APIs
// públicas (que exigen el parámetro "model").
export const MODELO_DEFECTO = 'abliterated-model-large-flash'

const IDS = new Set(MODELOS_IA.map((m) => m.id))

/** Devuelve el id si es un modelo del catálogo; cadena vacía si no lo es. */
export function idModeloValido(id: unknown): string {
  return typeof id === 'string' && IDS.has(id) ? id : ''
}
