import { db } from '@/lib/db'
import { nombreCompleto } from '@/lib/periodos'

// ============ AT-F1 CONSOLIDADO — datos compartidos por la pantalla, la API y las exportaciones ============
// Regla del formato: los porcentajes (% ASIST. y % CUMPL.) se TOMAN del AT-F3 de cada deportista
// del mes (fuente de verdad). El técnico puede ajustarlos aquí y guardar el ajuste en el AT-F1;
// si un AT-F3 se actualiza DESPUÉS de guardar el informe, el AT-F3 vuelve a prevalecer
// (comparación de fechas updatedAt), de modo que el consolidado nunca muestra valores viejos.

export type MatriculaF1 = { cat: string; retiros: number; ingresos: number; damas: number; varones: number; total: number; sesiones: number; manana: string; tarde: string }
export type FilaF1 = { deportistaId: number; nombre: string; deporte: string; nivel: string; asistencia: number | null; cumplimiento: number | null; observaciones: string }
export type TextosF1 = Record<string, string>
export type PctF3 = { deportistaId: number; asistencia: number | null; cumplimiento: number | null }

export type ConsolidadoF1 = {
  matriculas: MatriculaF1[]
  filas: FilaF1[]
  textos: TextosF1
  totalDeportistas: number
  /** cuántos deportistas del mes tienen AT-F3 con % registrado */
  f3Registrados: number
  /** % crudos del AT-F3 de cada deportista (sin mezcla) para «Tomar % del AT-F3» */
  f3Porcentajes: PctF3[]
}

type Fecha = string | Date | null | undefined
const millis = (f: Fecha) => (f ? new Date(f as string | Date).getTime() : 0)

const CATEGORIAS = ['U-18', 'U-20', 'U-23', 'MAY', 'JUV']
const HORARIO_MANANA = '7:00 - 9:00'
const HORARIO_TARDE = '16:00 - 18:00'

type FilaGuardada = { deportistaId: number; asistencia?: number | null; cumplimiento?: number | null; observaciones?: string | null }
type MatriculaGuardada = Partial<MatriculaF1> & { cat: string }

export async function armarConsolidadoF1(refMes: string): Promise<ConsolidadoF1> {
  const deps = await db.deportista.findMany({ where: { activo: true, retirado: false }, orderBy: { orden: 'asc' } })
  const f3s = await db.formatoF3.findMany({ where: { periodo: refMes } })
  const mapaF3 = new Map(f3s.map((x) => [x.deportistaId, x]))
  const rec = await db.formatoF1.findUnique({ where: { periodo: refMes } })
  const recT = rec ? millis(rec.updatedAt) : 0

  // ----- matrículas: lo guardado prevalece por categoría; lo que falta se calcula de la base de datos -----
  const [anio, mes] = refMes.split('-').map(Number)
  const desde = new Date(Date.UTC(anio, mes - 1, 1))
  const hasta = new Date(Date.UTC(anio, mes, 1))
  const catCounts = new Map<string, { damas: number; varones: number }>()
  deps.forEach((d) => {
    const c = catCounts.get(d.categoria) ?? { damas: 0, varones: 0 }
    if (d.sexo === 'FEMENINO') c.damas++; else c.varones++
    catCounts.set(d.categoria, c)
  })
  const ingresosPorCat = new Map<string, number>()
  deps.forEach((d) => {
    if (d.fechaIngreso && d.fechaIngreso >= desde && d.fechaIngreso < hasta) ingresosPorCat.set(d.categoria, (ingresosPorCat.get(d.categoria) ?? 0) + 1)
  })
  const recMats = ((rec?.matriculas as MatriculaGuardada[] | undefined) ?? [])
  const matriculas: MatriculaF1[] = CATEGORIAS.map((cat) => {
    const c = catCounts.get(cat) ?? { damas: 0, varones: 0 }
    const g = recMats.find((x) => x.cat === cat)
    const damas = g?.damas ?? c.damas, varones = g?.varones ?? c.varones
    return {
      cat, retiros: g?.retiros ?? 0, ingresos: g?.ingresos ?? (ingresosPorCat.get(cat) ?? 0),
      damas, varones, total: damas + varones,
      sesiones: g?.sesiones ?? 20, manana: g?.manana ?? HORARIO_MANANA, tarde: g?.tarde ?? HORARIO_TARDE,
    }
  })

  // ----- filas II.I: % del AT-F3 + ajustes guardados + observaciones -----
  const recFilas = ((rec?.filas as FilaGuardada[] | undefined) ?? [])
  const mapaRecFilas = new Map(recFilas.map((f) => [Number(f.deportistaId), f]))

  /** el AT-F3 manda si es más reciente que el informe guardado; si no, el ajuste guardado; si no hay, el AT-F3 */
  const mezclarPct = (f3T: number, f3v: number | null | undefined, recv: number | null | undefined): number | null => {
    if (f3v != null && f3T > recT) return f3v
    if (recv != null) return recv
    return f3v ?? null
  }

  const filas: FilaF1[] = deps.map((d) => {
    const f3 = mapaF3.get(d.id)
    const g = mapaRecFilas.get(d.id)
    const f3T = f3 ? millis(f3.updatedAt) : 0
    const obsGuardada = String(g?.observaciones ?? '').trim()
    const obsF3 = String((f3?.competencias ?? f3?.evaluacionGeneral ?? '') || '').trim()
    return {
      deportistaId: d.id, nombre: nombreCompleto(d), deporte: d.deporte, nivel: d.nivelTecnico,
      asistencia: mezclarPct(f3T, f3?.asistencia, g?.asistencia ?? null),
      cumplimiento: mezclarPct(f3T, f3?.cumplimiento, g?.cumplimiento ?? null),
      observaciones: obsGuardada || obsF3,
    }
  })

  const f3Porcentajes: PctF3[] = deps.map((d) => {
    const f3 = mapaF3.get(d.id)
    return { deportistaId: d.id, asistencia: f3?.asistencia ?? null, cumplimiento: f3?.cumplimiento ?? null }
  })

  return {
    matriculas,
    filas,
    textos: (rec?.textos as TextosF1 | undefined) ?? {},
    totalDeportistas: deps.length,
    f3Registrados: f3Porcentajes.filter((x) => x.asistencia != null || x.cumplimiento != null).length,
    f3Porcentajes,
  }
}
