// Contexto del deportista para los prompts de IA (compartido por /api/ia y
// las rutas de llenado automático del AT-F3).
import { db } from './db'
import { marcaTexto, nombreCompleto } from './periodos'
import type { ContextoAtleta } from './ia'

function edad(fechaNac: Date | null): number | null {
  if (!fechaNac) return null // fecha de nacimiento NO CONSTA: sin edad calculable
  const h = new Date()
  let e = h.getUTCFullYear() - fechaNac.getUTCFullYear()
  if (h.getUTCMonth() < fechaNac.getUTCMonth() || (h.getUTCDate() < fechaNac.getUTCDate() && h.getUTCMonth() === fechaNac.getUTCMonth())) e--
  return e
}

/** Perfil del atleta + sus resultados del periodo y mejores marcas previas. */
export async function contextoAtleta(depId: number, desde: Date, hasta: Date): Promise<ContextoAtleta | null> {
  const dep = await db.deportista.findUnique({ where: { id: depId } })
  if (!dep) return null
  const res = await db.resultado.findMany({ where: { deportistaId: depId, fecha: { gte: desde, lt: hasta } }, orderBy: { fecha: 'asc' } })
  const prev = await db.resultado.findMany({ where: { deportistaId: depId, fecha: { lt: desde } }, orderBy: { fecha: 'desc' }, take: 40 })
  const mejoresPrev = new Map<string, { v: number; u: string }>()
  prev.forEach((r) => {
    const v = Number(r.marcaValor ?? 0)
    if (!(v > 0)) return // filas sin marca: fuera del PB previo
    const k = r.prueba
    const a = mejoresPrev.get(k)
    if (!a || (r.unidad === 'seg' ? v < a.v : v > a.v)) mejoresPrev.set(k, { v, u: r.unidad })
  })
  return {
    nombre: nombreCompleto(dep), sexo: dep.sexo, categoria: dep.categoria, deporte: dep.deporte,
    prueba: dep.prueba ?? 'no registrada', nivelTecnico: dep.nivelTecnico, modalidad: dep.modalidad,
    entrenador: dep.entrenador ?? 'no asignado', edad: edad(dep.fechaNacimiento),
    resultados: res.map((r) => {
      const v = Number(r.marcaValor ?? 0)
      return { fecha: r.fecha.toISOString().slice(0, 10), competencia: r.competencia, prueba: r.prueba, marca: v > 0 ? marcaTexto(v, r.unidad) : (r.marca || 'sin marca') }
    }),
    mejoresAnteriores: [...mejoresPrev.entries()].map(([prueba, m]) => `${prueba}: ${marcaTexto(m.v, m.u)}`),
  }
}
