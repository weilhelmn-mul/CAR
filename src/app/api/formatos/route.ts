import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { respuestaErrorDB } from '@/lib/errores-db'
import { armarConsolidadoF1 } from '@/lib/f1-consolidado'

// ============ FORMATOS F1 / F8 / F9 ============

export async function GET(req: NextRequest) {
  try {
    return await leerFormatos(req)
  } catch (e) {
    return respuestaErrorDB(e)
  }
}

async function leerFormatos(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url)
  const f = searchParams.get('f')
  const periodo = searchParams.get('periodo') ?? ''
  if (!periodo) return NextResponse.json({ error: 'Falta periodo' }, { status: 400 })

  if (f === 'f8') {
    const rec = await db.formatoF8.findUnique({ where: { periodo } })
    return NextResponse.json(rec ?? { periodo, federacion: 'FEDERACIÓN DEPORTIVA PERUANA DE ATLETISMO', jefe: '', actividades: [] })
  }

  if (f === 'f9') {
    const rec = await db.formatoF9.findUnique({ where: { periodo } })
    // sugerencias calculadas desde los F3 del mes
    const f3s = await db.formatoF3.findMany({ where: { periodo } })
    const asis = f3s.filter((x) => x.asistencia != null)
    const cum = f3s.filter((x) => x.cumplimiento != null)
    const sugerencia = {
      asistenciaPromedio: asis.length ? Math.round((asis.reduce((a, x) => a + (x.asistencia ?? 0), 0) / asis.length) * 10) / 10 : null,
      cumplimientoPreparacion: cum.length ? Math.round((cum.reduce((a, x) => a + (x.cumplimiento ?? 0), 0) / cum.length) * 10) / 10 : null,
      informesF3: f3s.length,
    }
    return NextResponse.json({
      rec: rec ?? null, sugerencia,
      base: { periodo, jefe: '', planificadas: 0, cumplidas: 0, evaluacionCumplimiento: '', cumplimientoPreparacion: null, asistenciaPromedio: null, dificultades: '', resenaRevision: '', visitas: null, evaluacionVisitas: '', resumenDificultades: '', baseDatos: true, calendario: true, capacitaciones: true, analisisObjetivos: '', otrosInteres: '', calificacion: 'BUENO' },
    })
  }

  if (f === 'f1') {
    // informe consolidado del mes: % tomados del AT-F3 (frescos), ajustes guardados y textos del registro
    const consolidado = await armarConsolidadoF1(periodo)
    const rec = await db.formatoF1.findUnique({ where: { periodo } })
    return NextResponse.json({ base: { periodo, ...consolidado }, rec })
  }

  return NextResponse.json({ error: 'Formato no válido' }, { status: 400 })
}

export async function POST(req: NextRequest) {
  try {
    return await guardarFormato(req)
  } catch (e) {
    return respuestaErrorDB(e)
  }
}

async function guardarFormato(req: NextRequest): Promise<NextResponse> {
  const b = await req.json()
  const f = b.f, periodo = b.periodo
  if (!f || !periodo) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })

  if (f === 'f8') {
    const rec = await db.formatoF8.upsert({
      where: { periodo },
      create: { periodo, federacion: b.federacion ?? 'FEDERACIÓN DEPORTIVA PERUANA DE ATLETISMO', jefe: b.jefe ?? '', actividades: b.actividades ?? [] },
      update: { federacion: b.federacion, jefe: b.jefe, actividades: b.actividades },
    })
    return NextResponse.json(rec)
  }
  if (f === 'f9') {
    const data = {
      jefe: b.jefe ?? null, planificadas: Number(b.planificadas ?? 0), cumplidas: Number(b.cumplidas ?? 0),
      evaluacionCumplimiento: b.evaluacionCumplimiento ?? null, cumplimientoPreparacion: b.cumplimientoPreparacion ?? null,
      asistenciaPromedio: b.asistenciaPromedio ?? null, dificultades: b.dificultades ?? null, resenaRevision: b.resenaRevision ?? null,
      visitas: b.visitas ?? null, evaluacionVisitas: b.evaluacionVisitas ?? null, resumenDificultades: b.resumenDificultades ?? null,
      baseDatos: !!b.baseDatos, calendario: !!b.calendario, capacitaciones: !!b.capacitaciones,
      analisisObjetivos: b.analisisObjetivos ?? null, otrosInteres: b.otrosInteres ?? null, calificacion: b.calificacion ?? 'BUENO',
    }
    const rec = await db.formatoF9.upsert({ where: { periodo }, create: { periodo, ...data }, update: data })
    return NextResponse.json(rec)
  }
  if (f === 'f1') {
    const data = { matriculas: b.matriculas ?? [], textos: b.textos ?? {}, filas: b.filas ?? [] }
    const rec = await db.formatoF1.upsert({ where: { periodo }, create: { periodo, ...data }, update: data })
    return NextResponse.json(rec)
  }
  return NextResponse.json({ error: 'Formato no válido' }, { status: 400 })
}

