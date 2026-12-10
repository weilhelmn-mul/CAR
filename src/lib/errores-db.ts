// Traduce los errores de la capa de datos a respuestas JSON claras.
// El caso crítico: cuota diaria gratuita de Firestore agotada (RESOURCE_EXHAUSTED).
// Antes esto devolvía un 500 vacío y la interfaz mostraba "Sin resultados",
// como si los datos no existieran.
import { NextResponse } from 'next/server'

export const MENSAJE_CUOTA =
  'La cuota diaria gratuita de Firestore está agotada por ahora. El sistema ' +
  'vuelve a funcionar automáticamente cuando Google reinicia la cuota, a las ' +
  '3:00 a. m. (hora de Lima). Para evitar estos cortes se recomienda activar ' +
  'el plan Blaze en la consola de Firebase (los primeros 50 000 lecturas diarias ' +
  'siguen siendo gratis y solo se paga el excedente).'

export function esErrorCuota(e: unknown): boolean {
  const err = e as { code?: number | string; message?: string }
  const texto = `${err?.code ?? ''} ${err?.message ?? ''} ${String(e)}`
  return /RESOURCE_EXHAUSTED|Quota exceeded|quota/i.test(texto)
}

export function respuestaErrorDB(e: unknown): NextResponse {
  if (esErrorCuota(e)) return NextResponse.json({ error: MENSAJE_CUOTA, cuota: true }, { status: 429 })
  const err = e as { code?: number | string; message?: string }
  const detalle = err?.message ?? String(e)
  console.error('ERROR DB:', err?.code ?? '', detalle)
  return NextResponse.json({ error: `Error de base de datos: ${String(detalle).slice(0, 200)}` }, { status: 500 })
}
