import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'
import { especialidadDe, normalizarPrueba } from '@/lib/pruebas'

// Texto que describe varias pruebas a la vez (no se renombra automáticamente)
const esTextoMulti = (t: string) => /[;,/()]|\s+y\s+/.test(t)

// GET: informe de variantes — lista cada nombre de prueba distinto guardado en la base,
// cuántos registros tiene y a qué nombre estándar del catálogo se mapearía. Sirve para
// identificar duplicidades («5 k», «5 KM», «5000 m»…) ANTES de ejecutar la normalización.
export async function GET() {
  try {
    const deps = await db.deportista.findMany({ orderBy: { apellidoPaterno: 'asc' } })
    const resultados = await db.resultado.findMany()
    const pruebaPrincipal = new Map<number, string | null>(deps.map((d) => [d.id, d.prueba ?? null]))

    const conteo = new Map<string, number>()
    const atletasPorPrueba = new Map<string, number[]>()
    for (const r of resultados) {
      const clave = String(r.prueba ?? '').trim()
      if (!clave) continue
      conteo.set(clave, (conteo.get(clave) ?? 0) + 1)
      const lista = atletasPorPrueba.get(clave) ?? []
      lista.push(r.deportistaId)
      atletasPorPrueba.set(clave, lista)
    }
    const pruebas = [...conteo.entries()]
      .map(([nombre, n]) => {
        // contexto igual al de la normalización: la prueba principal más frecuente entre
        // los atletas que tienen registros con este nombre (desambigua «5 k» de un marchador)
        const contextos = new Map<string, number>()
        for (const id of atletasPorPrueba.get(nombre) ?? []) {
          const p = pruebaPrincipal.get(id)
          if (p) contextos.set(p, (contextos.get(p) ?? 0) + 1)
        }
        const contexto = [...contextos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
        const estandarizada = normalizarPrueba(nombre, contexto)
        return { nombre, n, estandarizada, esVariante: estandarizada !== nombre, esMulti: esTextoMulti(nombre) }
      })
      .sort((a, b) => Number(b.esVariante) - Number(a.esVariante) || b.n - a.n || a.nombre.localeCompare(b.nombre))

    const pruebaDeps = new Map<string, number>()
    for (const d of deps) {
      const clave = String(d.prueba ?? '').trim()
      if (clave) pruebaDeps.set(clave, (pruebaDeps.get(clave) ?? 0) + 1)
    }
    const principales = [...pruebaDeps.entries()]
      .map(([nombre, n]) => {
        const estandarizada = normalizarPrueba(nombre)
        return { nombre, n, estandarizada, esVariante: estandarizada !== nombre, esMulti: esTextoMulti(nombre) }
      })
      .sort((a, b) => Number(b.esVariante) - Number(a.esVariante) || b.n - a.n || a.nombre.localeCompare(b.nombre))

    const variantes = pruebas.filter((p) => p.esVariante)
    const variantesPrincipales = principales.filter((p) => p.esVariante)
    return NextResponse.json({
      totalRegistros: resultados.length,
      totalPruebas: pruebas.length,
      variantes: variantes.length,
      registrosAfectados: variantes.reduce((a, p) => a + p.n, 0),
      pruebas,
      variantesPrincipales,
    })
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: `No se pudo generar el informe: ${String(e instanceof Error ? e.message : e).slice(0, 200)}` }, { status: 500 })
  }
}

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
    const omitidos: { deportista: string; prueba: string; motivo: string }[] = []
    for (const d of deps) {
      const crudo = String(d.prueba ?? '').trim()
      if (!crudo) continue
      const nuevo = normalizarPrueba(crudo)
      // La prueba principal solo se renombra si el texto describe UNA sola prueba del
      // catálogo. Los textos multi-prueba («10000 m, media maratón y maratón», «Fondo y
      // 3000 m obstáculos»…) se conservan y se informan: renombrarlos automáticamente
      // podría cambiar la especialidad real del atleta. Se revisan en la ficha 360.
      if (nuevo && nuevo !== crudo && !esTextoMulti(crudo) && especialidadDe(nuevo)) {
        await db.deportista.update({ where: { id: d.id }, data: { prueba: nuevo } })
        deportistasActualizados++
        const clave = `Prueba principal "${d.prueba}" → "${nuevo}"`
        detalle.set(clave, (detalle.get(clave) ?? 0) + 1)
      } else if (nuevo !== crudo && esTextoMulti(crudo)) {
        omitidos.push({ deportista: `${d.apellidoPaterno} ${d.apellidoMaterno} ${d.nombres}`.trim(), prueba: crudo, motivo: 'El texto describe varias pruebas: revisar y elegir una sola en la ficha 360' })
      }
    }

    return NextResponse.json({
      ok: true,
      resultadosActualizados,
      deportistasActualizados,
      omitidos,
      detalle: [...detalle.entries()].map(([cambio, n]) => ({ cambio, n })).sort((a, b) => b.n - a.n),
    })
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: `No se pudo normalizar: ${String(e instanceof Error ? e.message : e).slice(0, 200)}` }, { status: 500 })
  }
}
