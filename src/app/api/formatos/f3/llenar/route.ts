import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { respuestaErrorDB } from '@/lib/errores-db'
import { pedirJSON, construirPrompt, mensajeAmigableIA } from '@/lib/ia'
import { contextoAtleta } from '@/lib/ia-contexto'
import { borradorF3 } from '@/lib/borrador-f3'
import { rangoPeriodo, nombreCompleto, MESES_ES, HORARIO_DEFAULT } from '@/lib/periodos'

// ============ Llenado del AT-F3 con un clic (IA + respaldo automático) ============
// Llena UN deportista por llamada: el cliente itera la lista elegida y muestra
// el avance. Con IA disponible redacta todas las secciones pendientes en UNA
// sola llamada; si la IA no responde (proveedores caídos/sin créditos), genera
// un borrador técnico con los datos reales del sistema para que el informe
// nunca quede vacío. Por defecto SOLO completa las secciones vacías: el texto
// ya escrito por el técnico se conserva y se entrega como base al prompt.

export const maxDuration = 60

const CLAVES = ['objetivos', 'testControles', 'detallePreparacion', 'competencias', 'cumplimientoObjetivos', 'evaluacionGeneral'] as const
type Clave = (typeof CLAVES)[number]

export async function POST(req: NextRequest) {
  try {
    const b = await req.json()
    const depId = Number(b.depId)
    const refMes = String(b.periodo ?? new Date().toISOString().slice(0, 7))
    if (!Number.isInteger(depId) || depId <= 0) return NextResponse.json({ error: 'Falta el deportista' }, { status: 400 })
    if (!/^\d{4}-\d{2}$/.test(refMes)) return NextResponse.json({ error: 'Periodo no válido (YYYY-MM)' }, { status: 400 })
    const sobrescribir = b.sobrescribir === true
    const sinIA = b.sinIA === true // el cliente lo marca tras el primer fallo de IA para no repetir esperas inútiles
    const modeloSel = typeof b.modelo === 'string' ? b.modelo : ''

    const dep = await db.deportista.findUnique({ where: { id: depId } })
    if (!dep) return NextResponse.json({ error: 'Deportista no encontrado' }, { status: 404 })
    const [y, m] = refMes.split('-').map(Number)
    const etiqueta = `${MESES_ES[m - 1]} ${y}`
    const r = rangoPeriodo('MENSUAL', refMes)

    const f3 = await db.formatoF3.findUnique({ where: { deportistaId_periodo: { deportistaId: depId, periodo: refMes } } })
    const actuales: Record<Clave, string> = {
      objetivos: f3?.objetivos ?? '', testControles: f3?.testControles ?? '', detallePreparacion: f3?.detallePreparacion ?? '',
      competencias: f3?.competencias ?? '', cumplimientoObjetivos: f3?.cumplimientoObjetivos ?? '', evaluacionGeneral: f3?.evaluacionGeneral ?? '',
    }
    // secciones a redactar: todas si sobrescribe; si no, solo las vacías
    const pendientes = sobrescribir ? [...CLAVES] : CLAVES.filter((k) => !(actuales[k] ?? '').trim())
    if (!pendientes.length) {
      return NextResponse.json({ ok: true, fuente: 'sin-cambios', campos: [], aviso: 'Todas las secciones ya tienen contenido (active «sobrescribir» para regenerarlas).' })
    }

    const resultados = await db.resultado.findMany({
      where: { deportistaId: depId, fecha: { gte: r.desde, lt: r.hasta } },
      orderBy: { fecha: 'asc' },
    })

    const escritos: Record<Clave, string> = { objetivos: '', testControles: '', detallePreparacion: '', competencias: '', cumplimientoObjetivos: '', evaluacionGeneral: '' }
    let fuente: 'ia' | 'plantilla' = 'plantilla'
    let aviso = ''

    const atleta = await contextoAtleta(depId, r.desde, r.hasta)
    if (!atleta) return NextResponse.json({ error: 'Deportista no encontrado' }, { status: 404 })
    atleta.asistencia = f3?.asistencia ?? null
    atleta.cumplimiento = f3?.cumplimiento ?? null

    if (!sinIA) {
      // contenido actual del formato como base del prompt (coherencia con lo escrito)
      const contenidoFormulario = { ...actuales, horario: f3?.horario ?? HORARIO_DEFAULT, asistencia: f3?.asistencia ?? null, cumplimiento: f3?.cumplimiento ?? null }
      try {
        const { sistema, usuario } = construirPrompt('f3_todo', { atleta, periodoEtiqueta: etiqueta, contenidoFormulario, camposPendientes: pendientes })
        const json = await pedirJSON<Record<string, string>>(sistema, usuario, modeloSel)
        let recuperadas = 0
        for (const k of pendientes) {
          const t = typeof json[k] === 'string' ? (json[k] as string).trim() : ''
          if (t) { escritos[k] = t; recuperadas++ }
        }
        if (recuperadas > 0) {
          fuente = 'ia'
        } else {
          aviso = 'La IA respondió sin contenido útil para las secciones solicitadas.'
        }
      } catch (e) {
        aviso = mensajeAmigableIA(e instanceof Error ? e.message : String(e), 'la IA')
      }
    }

    if (fuente !== 'ia') {
      // respaldo: borrador técnico con los datos reales del sistema
      const borrador = borradorF3(dep as unknown as { [k: string]: unknown }, f3 ?? null, resultados, etiqueta)
      for (const k of pendientes) escritos[k] = borrador[k]
      if (!sinIA && !aviso) aviso = 'La IA no está disponible; se generó un borrador técnico automático con los datos del sistema.'
      if (sinIA) aviso = 'Llenado con borrador técnico automático (IA omitida tras el primer fallo).'
    }

    const data: Record<string, unknown> = { horario: f3?.horario ?? HORARIO_DEFAULT }
    for (const k of CLAVES) {
      // las secciones no redactadas conservan su valor; asistencia/cumplimiento/observaciones intactos
      data[k] = escritos[k] || actuales[k] || null
    }
    const rec = await db.formatoF3.upsert({
      where: { deportistaId_periodo: { deportistaId: depId, periodo: refMes } },
      create: { deportistaId: depId, periodo: refMes, ...data } as never,
      update: data as never,
    })

    return NextResponse.json({
      ok: true, fuente, campos: pendientes.filter((k) => escritos[k]),
      secciones: Object.fromEntries(pendientes.map((k) => [k, escritos[k]])),
      aviso, nombre: nombreCompleto(dep), periodo: refMes, id: rec.id,
    })
  } catch (e) {
    return respuestaErrorDB(e)
  }
}
