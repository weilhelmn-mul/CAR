import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'
import { pedirTexto, pedirJSON, construirPrompt, type ContextoAtleta, type TipoIA } from '@/lib/ia'
import { rangoPeriodo, marcaTexto, nombreCompleto, MESES_ES, type TipoPeriodo } from '@/lib/periodos'
import { calcularEstadisticas } from '@/lib/analisis'

// la generación de informes con IA puede tardar más que el límite por defecto
export const maxDuration = 60

/** los informes se muestran como texto plano: quita negritas/títulos markdown */
function limpiarMarkdown(t: string): string {
  return t.replace(/\*\*/g, '').replace(/^#+ /gm, '')
}

function edad(fechaNac: Date | null): number | null {
  if (!fechaNac) return null // fecha de nacimiento NO CONSTA: sin edad calculable
  const h = new Date()
  let e = h.getUTCFullYear() - fechaNac.getUTCFullYear()
  if (h.getUTCMonth() < fechaNac.getUTCMonth() || (h.getUTCMonth() === fechaNac.getUTCMonth() && h.getUTCDate() < fechaNac.getUTCDate())) e--
  return e
}

/** número desde el body/formulario: null si viene vacío o no numérico */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** fecha a YYYY-MM-DD (acepta Date o cadena ISO) sin romperse */
function fechaIso(d: unknown): string | null {
  const dt = d instanceof Date ? d : new Date(String(d ?? ''))
  return isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10)
}

// Secciones narrativas del AT-F1 que se pueden redactar una por una con IA
const SECCIONES_F1: Record<string, { titulo: string; instruccion: string }> = {
  valoracionTecnica: { titulo: 'II-II Valoración de la participación en test/controles/topes/competencias', instruccion: 'Valora la participación y los resultados en test, controles, topes y competencias del mes usando las mejores marcas registradas y las observaciones por deportista del formulario.' },
  dificultades: { titulo: 'II-III Principales dificultades en el cumplimiento de los planes', instruccion: 'Describe las principales dificultades observadas en el cumplimiento de los planes de entrenamiento (asistencia, cumplimiento del plan, escenarios, salud) en términos generales prudentes, sin inventar casos individuales.' },
  valoracionMedica: { titulo: 'III Valoración médica', instruccion: 'Redacta la valoración médica general del periodo (estado de salud, controles médicos deportivos) sin inventar diagnósticos ni nombres; usa solo los indicios del formulario.' },
  profilactico: { titulo: 'III-I Cumplimiento del plan profiláctico / tratamientos', instruccion: 'Evalúa el cumplimiento del plan profiláctico y de tratamientos del periodo en términos generales, sin inventar lesiones ni tratamientos específicos.' },
  balanceNutricional: { titulo: 'III-II Comportamiento del balance nutricional en K/calorías', instruccion: 'Describe el comportamiento del balance nutricional en kilocalorías del servicio de alimentación del CAR en el mes, en términos generales prudentes.' },
  funcionamientoCar: { titulo: 'IV Valoración del funcionamiento del CAR', instruccion: 'Valora el funcionamiento general del CAR Cusco en el periodo (organización, horarios, servicios, acompañamiento técnico).' },
  aspectosCar: { titulo: 'IV-I Aspectos negativos y principales logros del CAR', instruccion: 'Enumera en prosa los aspectos negativos y los principales logros del CAR en el mes, apoyándote en los datos y observaciones del formulario.' },
  otrosAspectos: { titulo: 'IV-II Otros aspectos de interés', instruccion: 'Redacta otros aspectos de interés del periodo que no encajen en las secciones anteriores, en coherencia con el resto del informe.' },
}

/** Datos consolidados del mes que alimentan la redacción de las secciones del AT-F1 (compartido por f1_textos y f1_seccion) */
async function datosConsolidadosF1(refMes: string, etiqueta: string) {
  const r = rangoPeriodo('MENSUAL', refMes)
  const deps = await db.deportista.findMany({ where: { activo: true, retirado: false } })
  const f3s = await db.formatoF3.findMany({ where: { periodo: refMes } })
  const asis = f3s.filter((x) => x.asistencia != null), cum = f3s.filter((x) => x.cumplimiento != null)
  const estad = await calcularEstadisticas('MENSUAL', refMes)
  return {
    Mes: etiqueta, CAR: 'CUSCO',
    Deportistas: deps.length,
    Composicion: { porCategoria: estad.porCategoria, porSexo: estad.porSexo, porDeporte: estad.porDeporte },
    AsistenciaPromedio: asis.length ? Math.round((asis.reduce((a, x) => a + (x.asistencia ?? 0), 0) / asis.length) * 10) / 10 : null,
    CumplimientoPromedio: cum.length ? Math.round((cum.reduce((a, x) => a + (x.cumplimiento ?? 0), 0) / cum.length) * 10) / 10 : null,
    MejoresMarcasDelMes: estad.mejores.map((x) => ({ nombre: x.nombre, prueba: x.prueba, marca: x.marca, mejora: x.mejora })),
  }
}

async function contextoAtleta(depId: number, desde: Date, hasta: Date): Promise<ContextoAtleta | null> {
  const dep = await db.deportista.findUnique({ where: { id: depId } })
  if (!dep) return null
  const res = await db.resultado.findMany({ where: { deportistaId: depId, fecha: { gte: desde, lt: hasta } }, orderBy: { fecha: 'asc' } })
  const prev = await db.resultado.findMany({ where: { deportistaId: depId, fecha: { lt: desde } }, orderBy: { fecha: 'desc' }, take: 40 })
  const mejoresPrev = new Map<string, { v: number; u: string }>()
  prev.forEach((r) => {
    if (!(r.marcaValor > 0)) return // filas sin marca: fuera del PB previo
    const k = r.prueba
    const a = mejoresPrev.get(k)
    if (!a || (r.unidad === 'seg' ? r.marcaValor < a.v : r.marcaValor > a.v)) mejoresPrev.set(k, { v: r.marcaValor, u: r.unidad })
  })
  return {
    nombre: nombreCompleto(dep), sexo: dep.sexo, categoria: dep.categoria, deporte: dep.deporte,
    prueba: dep.prueba ?? 'no registrada', nivelTecnico: dep.nivelTecnico, modalidad: dep.modalidad,
    entrenador: dep.entrenador ?? 'no asignado', edad: edad(dep.fechaNacimiento),
    resultados: res.map((r) => ({ fecha: r.fecha.toISOString().slice(0, 10), competencia: r.competencia, prueba: r.prueba, marca: r.marcaValor > 0 ? marcaTexto(r.marcaValor, r.unidad) : (r.marca || 'sin marca') })),
    mejoresAnteriores: [...mejoresPrev.entries()].map(([prueba, m]) => `${prueba}: ${marcaTexto(m.v, m.u)}`),
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json()
    const tipo = String(b.tipo ?? 'chat') as TipoIA
    const modeloSel = typeof b.modelo === 'string' ? b.modelo : '' // selección de la interfaz (se valida en pedirTexto/pedirJSON)
    const hoy = new Date()
    const refMes = String(b.periodo ?? hoy.toISOString().slice(0, 7))
    const [y, m] = refMes.split('-').map(Number)
    const etiqueta = `${MESES_ES[m - 1]} ${y}`

    if (tipo.startsWith('f3_')) {
      const depId = Number(b.depId)
      const r = rangoPeriodo('MENSUAL', refMes)
      const atleta = await contextoAtleta(depId, r.desde, r.hasta)
      if (!atleta) return NextResponse.json({ error: 'Deportista no encontrado' }, { status: 404 })
      const f3 = await db.formatoF3.findUnique({ where: { deportistaId_periodo: { deportistaId: depId, periodo: refMes } } })
      // lo que el técnico escribió AHORA en el formulario prevalece sobre lo guardado
      const form = (b.contenidoFormulario ?? {}) as Record<string, unknown>
      atleta.asistencia = num(form.asistencia) ?? f3?.asistencia ?? null
      atleta.cumplimiento = num(form.cumplimiento) ?? f3?.cumplimiento ?? null
      const { sistema, usuario } = construirPrompt(tipo, { atleta, periodoEtiqueta: etiqueta, contenidoFormulario: form })
      return NextResponse.json({ texto: await pedirTexto(sistema, usuario, modeloSel) })
    }

    if (tipo === 'f1_textos') {
      const datos = await datosConsolidadosF1(refMes, etiqueta)
      const { sistema, usuario } = construirPrompt('f1_textos', { ...datos, contenidoFormulario: b.contenidoFormulario ?? null })
      return NextResponse.json({ json: await pedirJSON<Record<string, string>>(sistema, usuario, modeloSel) })
    }

    if (tipo === 'f1_seccion') {
      const sec = SECCIONES_F1[String(b.seccion ?? '')]
      if (!sec) return NextResponse.json({ error: 'Sección no válida' }, { status: 400 })
      const datos = await datosConsolidadosF1(refMes, etiqueta)
      const { sistema, usuario } = construirPrompt('f1_seccion', {
        ...datos, contenidoFormulario: b.contenidoFormulario ?? null,
        seccionTitulo: sec.titulo, seccionInstruccion: sec.instruccion,
      })
      return NextResponse.json({ texto: await pedirTexto(sistema, usuario, modeloSel) })
    }

    if (tipo === 'f1_observaciones') {
      const r = rangoPeriodo('MENSUAL', refMes)
      const deps = await db.deportista.findMany({ where: { activo: true, retirado: false }, orderBy: { apellidoPaterno: 'asc' } })
      const f3s = await db.formatoF3.findMany({ where: { periodo: refMes } })
      const mapaF3 = new Map(f3s.map((x) => [x.deportistaId, x]))
      const res = await db.resultado.findMany({ where: { fecha: { gte: r.desde, lt: r.hasta } }, orderBy: { fecha: 'asc' } })
      const resultadosPorDep = new Map<number, string[]>()
      res.forEach((x) => {
        const lista = resultadosPorDep.get(x.deportistaId) ?? []
        lista.push(`${fechaIso(x.fecha)} ${x.competencia} (${x.prueba}: ${x.marca || 'sin marca'})`)
        resultadosPorDep.set(x.deportistaId, lista)
      })
      // lo que el técnico escribió AHORA en la tabla II.I prevalece sobre lo guardado
      const form = (b.contenidoFormulario ?? {}) as { filas?: { deportistaId: number; asistencia: number | null; cumplimiento: number | null; observaciones: string }[] }
      const filasForm = new Map((form.filas ?? []).map((f) => [Number(f.deportistaId), f]))
      const deportistas = deps.map((d) => {
        const f3 = mapaF3.get(d.id), fr = filasForm.get(d.id)
        return {
          id: d.id, nombre: nombreCompleto(d), deporte: d.deporte, prueba: d.prueba ?? '',
          nivel: d.nivelTecnico, categoria: d.categoria, entrenador: d.entrenador ?? 'no asignado',
          asistenciaPct: num(fr?.asistencia) ?? f3?.asistencia ?? null,
          cumplimientoPct: num(fr?.cumplimiento) ?? f3?.cumplimiento ?? null,
          observacionesActuales: fr?.observaciones ?? '',
          resultadosDelPeriodo: resultadosPorDep.get(d.id) ?? [],
        }
      })
      const { sistema, usuario } = construirPrompt('f1_observaciones', { periodoEtiqueta: etiqueta, deportistas, contenidoFormulario: form })
      return NextResponse.json({ json: await pedirJSON<{ observaciones: { id: number; texto: string }[] }>(sistema, usuario, modeloSel) })
    }

    if (tipo === 'f8') {
      const deps = await db.deportista.findMany({ where: { activo: true, retirado: false } })
      const todos = await db.deportista.findMany({})
      const mapaNombres = new Map(todos.map((d) => [d.id, nombreCompleto(d)]))
      const categorias = [...new Set(deps.map((d) => d.categoria))].join(', ')
      const pruebas = [...new Set(deps.map((d) => d.prueba).filter(Boolean))].join(', ')
      const r = rangoPeriodo('MENSUAL', refMes)
      const resultadosMes = await db.resultado.findMany({ where: { fecha: { gte: r.desde, lt: r.hasta } }, orderBy: { fecha: 'asc' } })
      const estad = await calcularEstadisticas('MENSUAL', refMes)
      const datos = {
        Mes: etiqueta, CAR: 'CUSCO', NDeportistas: deps.length, Categorias: categorias, Pruebas: pruebas,
        Deportes: [...new Set(deps.map((d) => d.deporte))].join(', '),
        Deportistas: deps.map((d) => ({ nombre: nombreCompleto(d), sexo: d.sexo, categoria: d.categoria, prueba: d.prueba ?? 'no registrada', entrenador: d.entrenador ?? 'no asignado' })),
        CompetenciasDelMes: resultadosMes.map((x) => ({ fecha: fechaIso(x.fecha), deportista: mapaNombres.get(x.deportistaId) ?? `id ${x.deportistaId}`, competencia: x.competencia, prueba: x.prueba, marca: x.marca })),
        MejoresMarcasDelMes: estad.mejores.slice(0, 10).map((x) => ({ nombre: x.nombre, prueba: x.prueba, marca: x.marca })),
      }
      const { sistema, usuario } = construirPrompt('f8', { ...datos, contenidoFormulario: b.contenidoFormulario ?? null })
      return NextResponse.json({ json: await pedirJSON<{ actividades: { actividad: string; fecha: string; hora: string; lugar: string; observaciones: string }[] }>(sistema, usuario, modeloSel) })
    }

    if (tipo === 'f9') {
      const form = (b.contenidoFormulario ?? {}) as Record<string, unknown>
      const f3s = await db.formatoF3.findMany({ where: { periodo: refMes } })
      const asis = f3s.filter((x) => x.asistencia != null), cum = f3s.filter((x) => x.cumplimiento != null)
      const estad = await calcularEstadisticas('MENSUAL', refMes)
      const datos = {
        MesEvaluado: etiqueta, CAR: 'CUSCO',
        TareasPlanificadas: num(form.planificadas) ?? Number(b.planificadas ?? 0),
        TareasCumplidas: num(form.cumplidas) ?? Number(b.cumplidas ?? 0),
        AsistenciaPromedio: num(form.asistenciaPromedio) ?? (asis.length ? Math.round((asis.reduce((a, x) => a + (x.asistencia ?? 0), 0) / asis.length) * 10) / 10 : null),
        CumplimientoPreparacion: num(form.cumplimientoPreparacion) ?? (cum.length ? Math.round((cum.reduce((a, x) => a + (x.cumplimiento ?? 0), 0) / cum.length) * 10) / 10 : null),
        InformesF3Recibidos: f3s.length, DeportistasActivos: estad.activos,
        MejoresMarcas: estad.mejores.slice(0, 10).map((x) => ({ nombre: x.nombre, prueba: x.prueba, marca: x.marca })),
      }
      const { sistema, usuario } = construirPrompt('f9', { ...datos, contenidoFormulario: form })
      return NextResponse.json({ json: await pedirJSON<Record<string, string>>(sistema, usuario, modeloSel) })
    }

    if (tipo === 'comparativa') {
      // informe comparativo de rendimiento / continuidad sobre los atletas seleccionados
      const cmp = (b.comparacion ?? null) as { atletas?: unknown[] } | null
      if (!cmp || !Array.isArray(cmp.atletas) || !cmp.atletas.length) {
        return NextResponse.json({ error: 'Faltan los datos de la comparación para el informe' }, { status: 400 })
      }
      const enfoque = b.enfoque === 'continuidad' ? 'continuidad' : 'rendimiento'
      const { sistema, usuario } = construirPrompt('comparativa', { comparacion: cmp, enfoque })
      return NextResponse.json({ json: await pedirJSON<{ resumen: string; recomendaciones: unknown[]; semaforo: unknown[] }>(sistema, usuario, modeloSel) })
    }

    if (tipo === 'informe_analisis') {
      const tipoP = (String(b.tipoPeriodo ?? 'MENSUAL')) as TipoPeriodo
      const ref = String(b.ref ?? refMes)
      // deportistas que el administrador considera para las medallas del periodo
      // (la interfaz ANÁLISIS envía la lista cuando existe): el informe refleja
      // exactamente los números que la pantalla muestra
      const idsM = Array.isArray(b.idsMedallas)
        ? b.idsMedallas.map(Number).filter((n: number) => Number.isInteger(n) && n > 0).slice(0, 300)
        : undefined
      const estad = await calcularEstadisticas(tipoP, ref, undefined, idsM)
      const datos = { Periodo: estad.etiqueta, ...estad, detalle: undefined }
      const { sistema, usuario } = construirPrompt('informe_analisis', datos)
      return NextResponse.json({ texto: limpiarMarkdown(await pedirTexto(sistema, usuario, modeloSel)) })
    }

    if (tipo === 'ficha_informe') {
      const depId = Number(b.depId)
      const r = rangoPeriodo('MENSUAL', refMes)
      const atleta = await contextoAtleta(depId, r.desde, r.hasta)
      if (!atleta) return NextResponse.json({ error: 'Deportista no encontrado' }, { status: 404 })
      // TODA la información del sistema del deportista: perfil completo, histórico,
      // mejores marcas por periodo y programa de alimentación
      const depFull = await db.deportista.findUnique({ where: { id: depId }, include: { alimentaciones: { orderBy: { periodo: 'desc' }, take: 4 } } })
      const historico = await db.resultado.findMany({ where: { deportistaId: depId }, orderBy: { fecha: 'desc' }, take: 20 })
      const mejores: string[] = []
      for (const [tp, rf] of [['MENSUAL', refMes], ['BIMESTRAL', refMes], ['TRIMESTRAL', refMes], ['ANUAL', String(y)]] as [TipoPeriodo, string][]) {
        const e = await calcularEstadisticas(tp, rf, depId)
        e.mejores.forEach((x) => mejores.push(`${tp === 'MENSUAL' ? 'Mes' : tp === 'ANUAL' ? 'Año' : tp.charAt(0) + tp.slice(1).toLowerCase()} (${x.prueba}): ${x.marca}`))
      }
      const ficha = {
        ...atleta,
        Perfil: depFull ? {
          fechaIngreso: fechaIso(depFull.fechaIngreso),
          procedencia: depFull.procedencia,
          seguroPAD: depFull.pad ? 'SI' : 'NO',
          estado: depFull.retirado ? 'RETIRADO' : depFull.activo ? 'ACTIVO' : 'INACTIVO',
          vencimientoContinuidad: fechaIso(depFull.fechaVencimientoContinuidad),
          avalMedicoVence: fechaIso(depFull.fechaCaducidadAval),
        } : null,
        HistoricoReciente: historico.map((x) => ({ fecha: fechaIso(x.fecha), competencia: x.competencia, prueba: x.prueba, marca: x.marca })),
        MejoresMarcasPorPeriodo: mejores,
        Alimentacion: (depFull?.alimentaciones ?? []).map((a) => ({ periodo: a.periodo, incluido: a.incluido ? 'Sí' : 'No' })),
      }
      const { sistema, usuario } = construirPrompt('ficha_informe', { atleta: ficha, periodoEtiqueta: r.etiqueta })
      return NextResponse.json({ texto: limpiarMarkdown(await pedirTexto(sistema, usuario, modeloSel)) })
    }

    // chat libre
    const { sistema, usuario } = construirPrompt('chat', { mensaje: String(b.mensaje ?? ''), contexto: b.contexto ?? null })
    return NextResponse.json({ texto: await pedirTexto(sistema, usuario, modeloSel) })
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error del asistente IA' }, { status: 500 })
  }
}
