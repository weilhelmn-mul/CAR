import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'
import { normalizarPrueba } from '@/lib/pruebas'

// Normaliza una sola vez los nombres de prueba guardados con variantes
// ("5 k", "5 KM", "5000mts"…) al catálogo estándar (src/lib/pruebas.ts).
// Se ejecuta desde el botón «Normalizar nombres guardados en la base»
// de la pestaña «Análisis por marcas». Los registros nuevos ya se guardan
// normalizados, así que ejecutarlo dos veces es inofensivo (idempotente).
export async function POST() {
  try {
    const deps = await db.deportista.findMany()
    const pruebaPrincipal = new Map<number, string | null>(deps.map((d) => [d.id, d.prueba ?? null]))

    const detalle = new Map<string, number>()
    let resultadosActualizados = 0
    const resultados = await db.resultado.findMany()
    for (const r of resultados) {
      const nuevo = normalizarPrueba(String(r.prueba ?? ''), pruebaPrincipal.get(r.deportistaId) ?? null)
      if (nuevo && nuevo !== r.prueba) {
        await db.resultado.update({ where: { id: r.id }, data: { prueba: nuevo } })
        resultadosActualizados++
        const clave = `"${r.prueba}" → "${nuevo}"`
        detalle.set(clave, (detalle.get(clave) ?? 0) + 1)
      }
    }

    let deportistasActualizados = 0
    for (const d of deps) {
      const nuevo = d.prueba ? normalizarPrueba(String(d.prueba)) : null
      if (nuevo && nuevo !== d.prueba) {
        await db.deportista.update({ where: { id: d.id }, data: { prueba: nuevo } })
        deportistasActualizados++
        const clave = `Prueba principal "${d.prueba}" → "${nuevo}"`
        detalle.set(clave, (detalle.get(clave) ?? 0) + 1)
      }
    }

    return NextResponse.json({
      ok: true,
      resultadosActualizados,
      deportistasActualizados,
      detalle: [...detalle.entries()].map(([cambio, n]) => ({ cambio, n })).sort((a, b) => b.n - a.n),
    })
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: `No se pudo normalizar: ${String(e instanceof Error ? e.message : e).slice(0, 200)}` }, { status: 500 })
  }
}
