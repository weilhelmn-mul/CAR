import { NextRequest } from 'next/server'
import JSZip from 'jszip'
import { db } from '@/lib/db'
import { respuestaErrorDB } from '@/lib/errores-db'
import {
  exportSeguro, exportAlimentacion, exportF3, exportF1, exportF8, exportF9,
  exportAnalisis, exportFicha, exportRendimiento, exportTrayectoria, type DatosF1, type FichaData,
} from '@/lib/excel'
import { exportAnexos, type DeportistaAnexo, type ResultadoAnexo } from '@/lib/anexos-estadisticos'
import { armarConsolidadoF1 } from '@/lib/f1-consolidado'
import { xlsxAPdf } from '@/lib/pdf'
import { calcularEstadisticas } from '@/lib/analisis'
import { analisisRendimiento, trayectoriaDeportista } from '@/lib/rendimiento'
import { infoQuincena, MESES_ES, nombreCompleto, HORARIO_DEFAULT, type TipoPeriodo } from '@/lib/periodos'

type FirmaReg = { id: number; clave: string; imagen: string; formatos: string; activo: boolean }
const CLAVES_OFICIALES = ['JUT', 'ENTRENADOR', 'DINADAF']
const firmaIncluye = (f: FirmaReg, formato: string) => !f.formatos ? true : f.formatos.split(',').includes(formato)

// Resuelve qué firma se incrusta en cada zona de firma de un formato:
// 1) la ranura oficial del rol (si está activa y tiene ese formato marcado), 2) una firma adicional asignada al formato.
type FirmaRegL = FirmaReg[]
async function cargarFirmas(): Promise<FirmaRegL> {
  return db.firma.findMany({ where: { activo: true } })
}
function crearResolutor(firmas: FirmaRegL) {
  const usadas = new Set<number>()
  return async (roles: string[], formato: string): Promise<string | null> => {
    for (const clave of roles) {
      const f = firmas.find((x) => x.clave === clave && !usadas.has(x.id) && firmaIncluye(x, formato))
      if (f) { usadas.add(f.id); return f.imagen }
    }
    const extra = firmas.find((x) => !CLAVES_OFICIALES.includes(x.clave) && !usadas.has(x.id) && firmaIncluye(x, formato))
    if (extra) { usadas.add(extra.id); return extra.imagen }
    return null
  }
}
async function resolverFirmas() {
  return crearResolutor(await cargarFirmas())
}

function respuesta(buf: Buffer, tipo: string, nombre: string) {
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': tipo === 'pdf' ? 'application/pdf' : tipo === 'zip' ? 'application/zip' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="archivo.${tipo}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      'Cache-Control': 'no-store',
    },
  })
}

function nombreMes(ref: string) { return MESES_ES[parseInt(ref.split('-')[1]) - 1] }
function anioDe(ref: string) { return ref.split('-')[0] }

type RegistroF3 = {
  horario: unknown; objetivos: string | null; asistencia: number | null; cumplimiento: number | null
  testControles: string | null; detallePreparacion: string | null; competencias: string | null
  cumplimientoObjetivos: string | null; evaluacionGeneral: string | null; observaciones: string | null
}
const datosF3De = (f3: RegistroF3 | null | undefined) => ({
  objetivos: f3?.objetivos ?? '', horario: (f3?.horario as typeof HORARIO_DEFAULT) ?? HORARIO_DEFAULT,
  asistencia: f3?.asistencia ?? null, cumplimiento: f3?.cumplimiento ?? null,
  testControles: f3?.testControles ?? '', detallePreparacion: f3?.detallePreparacion ?? '',
  competencias: f3?.competencias ?? '', cumplimientoObjetivos: f3?.cumplimientoObjetivos ?? '',
  evaluacionGeneral: f3?.evaluacionGeneral ?? '', observaciones: f3?.observaciones ?? '',
})

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const tipo = searchParams.get('tipo') ?? ''
  const formato = searchParams.get('formato') ?? 'xlsx'
  const refMes = searchParams.get('periodo') ?? new Date().toISOString().slice(0, 7)
  try {
    let xlsx: Buffer | null = null
    let nombre = 'archivo.xlsx'

    if (tipo === 'seguro') {
      const deps = await db.deportista.findMany({ where: { activo: true, retirado: false }, orderBy: { orden: 'asc' } })
      xlsx = await exportSeguro(deps as unknown as { [k: string]: unknown }[], refMes)
      nombre = `SEGURO - ${nombreMes(refMes)} - ${anioDe(refMes)}.xlsx`
    } else if (tipo === 'alimentacion') {
      const periodo = refMes.includes('-Q') ? refMes : `${refMes}-Q1`
      const q = infoQuincena(periodo)
      const deps = await db.deportista.findMany({ where: { activo: true, retirado: false }, orderBy: { apellidoPaterno: 'asc' } })
      const registros = await db.alimentacion.findMany({ where: { periodo } })
      xlsx = await exportAlimentacion(deps as unknown as { [k: string]: unknown }[], new Map(registros.map((r) => [r.deportistaId, r])), periodo)
      nombre = `ALIMENTACIÓN DEL ${q.d1} AL ${q.d2} DE ${nombreMes(`${periodo.slice(0, 7)}-01`)} ${q.anio}.xlsx`
    } else if (tipo === 'f3') {
      const depId = Number(searchParams.get('depId'))
      const dep = await db.deportista.findUnique({ where: { id: depId } })
      if (!dep) return Response.json({ error: 'Deportista no encontrado' }, { status: 404 })
      const f3 = await db.formatoF3.findUnique({ where: { deportistaId_periodo: { deportistaId: depId, periodo: refMes } } })
      const firmasF3 = await resolverFirmas()
      xlsx = await exportF3(
        dep as unknown as { [k: string]: unknown },
        datosF3De(f3),
        refMes,
        await firmasF3(['ENTRENADOR', 'JUT'], 'F3'),
      )
      nombre = `FORMATO AT-F3 - ${nombreCompleto(dep)} - ${nombreMes(refMes)} ${anioDe(refMes)}.xlsx`
    } else if (tipo === 'f3-lote') {
      // Lote de AT-F3: un Excel oficial por cada deportista elegido, empaquetados en un ZIP.
      // El usuario elige a quiénes incluir (depIds=1,5,23) — máximo 100 por descarga.
      const idsLote = (searchParams.get('depIds') ?? '')
        .split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0).slice(0, 100)
      if (!idsLote.length) return Response.json({ error: 'Seleccione al menos un deportista para el lote' }, { status: 400 })
      const depsL = await db.deportista.findMany({
        where: { id: { in: idsLote } },
        orderBy: [{ apellidoPaterno: 'asc' }, { apellidoMaterno: 'asc' }, { nombres: 'asc' }],
      })
      if (!depsL.length) return Response.json({ error: 'No se encontraron los deportistas seleccionados' }, { status: 404 })
      const [firmasL, registrosL] = await Promise.all([
        cargarFirmas(),
        db.formatoF3.findMany({ where: { periodo: refMes, deportistaId: { in: idsLote } } }),
      ])
      const porDep = new Map(registrosL.map((r) => [r.deportistaId, r]))
      const zip = new JSZip()
      for (const dep of depsL) {
        const resolutor = crearResolutor(firmasL) // resolutor fresco: cada informe lleva su propia pareja de firmas
        const xlsDep = await exportF3(
          dep as unknown as { [k: string]: unknown },
          datosF3De(porDep.get(dep.id)),
          refMes,
          await resolutor(['ENTRENADOR', 'JUT'], 'F3'),
        )
        const nombreArchivo = `FORMATO AT-F3 - ${nombreCompleto(dep)} - ${nombreMes(refMes)} ${anioDe(refMes)}.xlsx`
          .replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
        zip.file(nombreArchivo, xlsDep)
      }
      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
      return respuesta(zipBuf, 'zip', `AT-F3 LOTE - ${nombreMes(refMes)} ${anioDe(refMes)} (${depsL.length} deportistas).zip`)
    } else if (tipo === 'f1') {
      const datos = await armarF1(refMes)
      const firmasF1 = await resolverFirmas()
      xlsx = await exportF1(datos, refMes, await firmasF1(['JUT', 'DINADAF'], 'F1'), await firmasF1(['ENTRENADOR'], 'F1'))
      nombre = `FORMATO AT-F1 CAR - ${nombreMes(refMes)} ${anioDe(refMes)}.xlsx`
    } else if (tipo === 'f8') {
      const rec = await db.formatoF8.findUnique({ where: { periodo: refMes } })
      const firmasF8 = await resolverFirmas()
      xlsx = await exportF8({
        federacion: rec?.federacion ?? 'FEDERACIÓN DEPORTIVA PERUANA DE ATLETISMO',
        jefe: rec?.jefe ?? '', actividades: (rec?.actividades as unknown as { actividad: string; fecha: string; hora: string; lugar: string; observaciones: string }[]) ?? [],
      }, refMes, await firmasF8(['JUT', 'DINADAF'], 'F8'))
      nombre = `FORMATO AT-F8 - ${nombreMes(refMes)} ${anioDe(refMes)}.xlsx`
    } else if (tipo === 'f9') {
      const rec = await db.formatoF9.findUnique({ where: { periodo: refMes } })
      const firmasF9 = await resolverFirmas()
      xlsx = await exportF9(rec ? {
        jefe: rec.jefe, planificadas: rec.planificadas, cumplidas: rec.cumplidas, evaluacionCumplimiento: rec.evaluacionCumplimiento,
        cumplimientoPreparacion: rec.cumplimientoPreparacion, asistenciaPromedio: rec.asistenciaPromedio, dificultades: rec.dificultades,
        resenaRevision: rec.resenaRevision, visitas: rec.visitas, evaluacionVisitas: rec.evaluacionVisitas, resumenDificultades: rec.resumenDificultades,
        baseDatos: rec.baseDatos, calendario: rec.calendario, capacitaciones: rec.capacitaciones, analisisObjetivos: rec.analisisObjetivos,
        otrosInteres: rec.otrosInteres, calificacion: rec.calificacion,
      } : {}, refMes, await firmasF9(['JUT'], 'F9'))
      nombre = `FORMATO AT-F9 - ${nombreMes(refMes)} ${anioDe(refMes)}.xlsx`
    } else if (tipo === 'anexos') {
      // Anexos Estadísticos CAR (F2.10 + anexo3 + anexo4): año completo o un trimestre.
      const anioA = Number(searchParams.get('anio')) || new Date().getUTCFullYear()
      if (!Number.isInteger(anioA) || anioA < 2000 || anioA > 2100) {
        return Response.json({ error: 'Año no válido' }, { status: 400 })
      }
      // trimestre: ausente, vacío o 0 = año completo; 1..4 = solo ese trimestre
      const trimParam = searchParams.get('trimestre')
      const trimestre = trimParam === null || trimParam.trim() === '' || trimParam === '0' ? 0 : Number(trimParam)
      if (!Number.isInteger(trimestre) || trimestre < 0 || trimestre > 4) {
        return Response.json({ error: 'Trimestre no válido' }, { status: 400 })
      }
      // criterio de medallas del anexo 3: por defecto solo activos;
      // con idsMedallas el administrador decide qué deportistas considerar
      const idsParamA = searchParams.get('idsMedallas')
      const idsMA = idsParamA === null
        ? undefined
        : idsParamA.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0).slice(0, 300)
      // rango de fechas del periodo elegido (año completo o trimestre)
      const desdeA = new Date(Date.UTC(anioA, trimestre ? 3 * (trimestre - 1) : 0, 1))
      const hastaA = new Date(Date.UTC(anioA, trimestre ? 3 * trimestre : 12, 1))
      const [depsA, resA] = await Promise.all([
        db.deportista.findMany({ orderBy: [{ apellidoPaterno: 'asc' }, { apellidoMaterno: 'asc' }, { nombres: 'asc' }] }),
        db.resultado.findMany({
          where: { fecha: { gte: desdeA, lt: hastaA } },
          include: { deportista: true },
          orderBy: { fecha: 'asc' },
        }),
      ])
      const datosDepA = depsA as unknown as DeportistaAnexo[]
      const datosResA: ResultadoAnexo[] = resA.map((r) => ({
        deportistaId: r.deportistaId, fecha: r.fecha, competencia: r.competencia, prueba: r.prueba,
        sede: r.sede, puesto: r.puesto, nivel: r.nivel, dep: r.deportista as unknown as DeportistaAnexo,
      }))
      xlsx = await exportAnexos(anioA, datosDepA, datosResA, idsMA, trimestre)
      nombre = trimestre
        ? `ANEXOS ESTADISTICOS CAR - ${['I', 'II', 'III', 'IV'][trimestre - 1]} TRIMESTRE ${anioA}.xlsx`
        : `ANEXOS ESTADISTICOS CAR - ${anioA}.xlsx`
    } else if (tipo === 'analisis') {
      const tipoP = (searchParams.get('tipoPeriodo') ?? 'MENSUAL') as TipoPeriodo
      // deportistas que el administrador considera para las medallas del periodo
      // (lista «1,5,23»); sin el parámetro se aplican los valores por defecto
      const idsParam = searchParams.get('idsMedallas')
      const idsM = idsParam === null
        ? undefined
        : idsParam.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0).slice(0, 300)
      const ag = await calcularEstadisticas(tipoP, refMes, undefined, idsM)
      xlsx = await exportAnalisis(ag)
      nombre = `ANALISIS DEPORTIVO - ${ag.etiqueta}.xlsx`
    } else if (tipo === 'rendimiento') {
      const depIdR = Number(searchParams.get('depId'))
      const pruebaR = searchParams.get('prueba') ?? ''
      const refAnioR = searchParams.get('anio') ?? ''
      const anioR = refAnioR === 'TODOS' ? 0 : Number(refAnioR) || new Date().getUTCFullYear()
      if (!depIdR || !pruebaR) return Response.json({ error: 'Faltan depId o prueba' }, { status: 400 })
      if (pruebaR === 'TODAS') {
        // trayectoria completa: todas las pruebas del atleta con filtro de año
        const tray = await trayectoriaDeportista(depIdR, anioR, '')
        xlsx = await exportTrayectoria(tray)
        nombre = `TRAYECTORIA COMPLETA - ${tray.nombre} - ${refAnioR === 'TODOS' ? 'TODA LA TRAYECTORIA' : anioR}.xlsx`
      } else {
        const rend = await analisisRendimiento(depIdR, pruebaR, anioR)
        xlsx = await exportRendimiento(rend)
        nombre = `ANALISIS DE RENDIMIENTO - ${rend.nombre} - ${pruebaR} - ${refAnioR === 'TODOS' ? 'TODA LA TRAYECTORIA' : anioR}.xlsx`
      }
    } else if (tipo === 'ficha') {
      const depId = Number(searchParams.get('depId'))
      const dep = await db.deportista.findUnique({ where: { id: depId }, include: { resultados: { orderBy: { fecha: 'desc' } } } })
      if (!dep) return Response.json({ error: 'Deportista no encontrado' }, { status: 404 })
      const hoy = new Date()
      // fechaNacimiento puede ser null (NO CONSTA en fichas sin padrón): sin edad calculable
      const fnac = dep.fechaNacimiento ? new Date(dep.fechaNacimiento) : null
      const edadN: number | null = (() => {
        if (!fnac) return null
        let e = hoy.getUTCFullYear() - fnac.getUTCFullYear()
        if (hoy.getUTCMonth() < fnac.getUTCMonth() || (hoy.getUTCMonth() === fnac.getUTCMonth() && hoy.getUTCDate() < fnac.getUTCDate())) e--
        return e
      })()
      const mejores: { etiqueta: string; marca: string; fecha: string; competencia: string }[] = []
      const [yy, mm] = refMes.split('-').map(Number)
      for (const [tp, rf, et] of [
        ['MENSUAL', refMes, 'MES ACTUAL'], ['BIMESTRAL', `${yy}-${String(mm).padStart(2, '0')}`, 'BIMESTRE ACTUAL'],
        ['TRIMESTRAL', `${yy}-${String(mm).padStart(2, '0')}`, 'TRIMESTRE ACTUAL'], ['ANUAL', String(yy), `AÑO ${yy}`],
      ] as [TipoPeriodo, string, string][]) {
        const e = await calcularEstadisticas(tp, rf, depId)
        e.mejores.forEach((x) => mejores.push({ etiqueta: `${et} · ${x.prueba}`, marca: x.marca, fecha: x.fecha, competencia: x.competencia }))
      }
      const ficha: FichaData = {
        dep: dep as unknown as { [k: string]: unknown }, edad: edadN,
        resultados: dep.resultados.map((r) => ({ fecha: r.fecha.toISOString(), competencia: r.competencia, prueba: r.prueba, marca: r.marca, puesto: r.puesto, sede: r.sede, nivel: r.nivel })),
        mejores,
      }
      xlsx = await exportFicha(ficha)
      nombre = `FICHA 360 - ${nombreCompleto(dep)}.xlsx`
    } else {
      return Response.json({ error: 'Tipo de exportación no válido' }, { status: 400 })
    }

    if (formato === 'pdf') {
      const pdf = await xlsxAPdf(xlsx!, nombre.replace(/\.xlsx$/, '.pdf'))
      return respuesta(pdf, 'pdf', nombre.replace(/\.xlsx$/, '.pdf'))
    }
    return respuesta(xlsx!, 'xlsx', nombre)
  } catch (e) {
    console.error('EXPORT ERROR', e)
    return respuestaErrorDB(e)
  }
}

async function armarF1(refMes: string): Promise<DatosF1> {
  // misma fuente que la pantalla: % del AT-F3 frescos + ajustes guardados en el AT-F1
  const c = await armarConsolidadoF1(refMes)
  return {
    matriculas: c.matriculas,
    filas: c.filas.map((f) => ({ ...f, observaciones: f.observaciones || null })),
    textos: c.textos as DatosF1['textos'],
  }
}
