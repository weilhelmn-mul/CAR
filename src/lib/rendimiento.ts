// Análisis técnico de rendimiento deportivo (solo servidor)
// Serie mensual, comparación interanual, tendencia (regresión lineal),
// consistencia (CV) y progreso sobre la marca personal (PB).
import { db } from '@/lib/db'
import { MESES_ES, marcaTexto, nombreCompleto } from './periodos'
import { normalizarPrueba } from './pruebas'

export type RegAnio = {
  id: number; fecha: string; competencia: string; sede: string | null; nivel: string | null
  marca: string; marcaValor: number; unidad: string; puesto: number | null; deltaPb: number | null
}
export type MesSerie = {
  mes: number; mesNombre: string; n: number
  mejorValor: number | null; mejorMarca: string | null
  promedio: number | null; mejorPuesto: number | null
  // datos de la competencia de la mejor marca del mes (para el tooltip del gráfico)
  mejorCompetencia: string | null; mejorSede: string | null; mejorFecha: string | null
}
export type DetalleMes = { competencia: string; sede: string | null; marca: string; puesto: number | null }
export type AnioSerie = {
  anio: number; valores: (number | null)[]; mejorMarca: string | null; mejorValor: number | null; n: number
  // detalle de la mejor marca de cada mes (índice = mes-1) para el tooltip del gráfico interanual
  detalle: (DetalleMes | null)[]
}
export type PuntoHistorico = { fecha: string; valor: number; marca: string; competencia: string; sede: string | null; puesto: number | null }

const mejorDe = <T extends { marcaValor: number | null; unidad: string }>(lista: T[]): T | null => {
  // solo filas con marca numérica válida: las filas sin marca (PARTICIPÓ, DNF, por validar)
  // tienen marcaValor null y no deben ganar nunca ni contaminar el promedio
  const validas = lista.filter((r): r is T & { marcaValor: number } => typeof r.marcaValor === 'number' && r.marcaValor > 0)
  if (!validas.length) return null
  return validas.reduce((m, r) => (r.unidad === 'seg' ? r.marcaValor < m.marcaValor : r.marcaValor > m.marcaValor) ? r : m)
}

export async function resumenRendimiento(depId: number) {
  const dep = await db.deportista.findUnique({ where: { id: depId } })
  const resultados = await db.resultado.findMany({ where: { deportistaId: depId }, orderBy: { fecha: 'asc' } })
  // lista de pruebas estandarizada: las variantes escritas distinto se agrupan en una sola
  const pruebas = [...new Set(resultados.map((r) => normalizarPrueba(r.prueba, dep?.prueba ?? null)))]
    .filter(Boolean).sort()
  const anios = [...new Set(resultados.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => b - a)
  return { pruebas, anios }
}

export async function analisisRendimiento(depId: number, prueba: string, anio: number) {
  // anio = 0 → análisis integral: TODA la trayectoria del atleta en la prueba, sin recortar por año
  const esTodos = anio === 0
  const dep = await db.deportista.findUnique({ where: { id: depId } })
  if (!dep) throw new Error('Deportista no encontrado')
  // comparación por nombre estandarizado: acepta registros guardados como "5 k", "5 KM" o "5000 m"
  const todosReg = await db.resultado.findMany({ where: { deportistaId: depId }, orderBy: { fecha: 'asc' } })
  const regs = todosReg.filter((r) => normalizarPrueba(r.prueba, dep.prueba ?? null) === prueba)
  if (!regs.length) throw new Error('No hay registros para esta prueba')

  const unidad = regs[0].unidad
  const pbReg = mejorDe(regs) // marca personal histórica
  const delAnio = esTodos ? regs : regs.filter((r) => r.fecha.getUTCFullYear() === anio)
  const mejorAnio = mejorDe(delAnio)

  // --- serie mensual del año (o agregada de todos los años en modo integral) ---
  const meses: MesSerie[] = Array.from({ length: 12 }, (_, i) => {
    const delMes = delAnio.filter((r) => r.fecha.getUTCMonth() === i)
    const mejor = mejorDe(delMes)
    const conMarca = delMes.filter((r) => r.marcaValor > 0)
    const promedio = conMarca.length ? conMarca.reduce((a, r) => a + r.marcaValor, 0) / conMarca.length : null
    const puestos = delMes.map((r) => r.puesto).filter((p): p is number => !!p)
    return {
      mes: i + 1, mesNombre: MESES_ES[i], n: delMes.length,
      mejorValor: mejor ? Math.round(mejor.marcaValor * 100) / 100 : null,
      mejorMarca: mejor ? marcaTexto(mejor.marcaValor, unidad) : null,
      promedio: promedio != null ? Math.round(promedio * 100) / 100 : null,
      mejorPuesto: puestos.length ? Math.min(...puestos) : null,
      mejorCompetencia: mejor?.competencia ?? null,
      mejorSede: mejor?.sede ?? null,
      mejorFecha: mejor ? mejor.fecha.toISOString() : null,
    }
  })

  // --- comparación interanual: mejor marca de cada mes por año (+ total de registros y valor) ---
  const anios = [...new Set(regs.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => a - b)
  const porAnio: AnioSerie[] = anios.map((a) => {
    const delA = regs.filter((r) => r.fecha.getUTCFullYear() === a)
    const mejorA = mejorDe(delA)
    return {
      anio: a,
      valores: Array.from({ length: 12 }, (_, i) => {
        const mejor = mejorDe(delA.filter((r) => r.fecha.getUTCMonth() === i))
        return mejor ? Math.round(mejor.marcaValor * 100) / 100 : null
      }),
      // para el tooltip: competencia, sede, marca y puesto de la mejor marca de cada mes
      detalle: Array.from({ length: 12 }, (_, i) => {
        const mejor = mejorDe(delA.filter((r) => r.fecha.getUTCMonth() === i))
        return mejor ? { competencia: mejor.competencia, sede: mejor.sede, marca: marcaTexto(mejor.marcaValor || 0, unidad), puesto: mejor.puesto } : null
      }),
      mejorMarca: mejorA ? marcaTexto(mejorA.marcaValor || 0, unidad) : null,
      mejorValor: mejorA ? Math.round((mejorA.marcaValor || 0) * 100) / 100 : null,
      n: delA.length,
    }
  })

  // --- KPIs técnicos del año ---
  const primero = delAnio.find((r) => r.marcaValor > 0) ?? null
  const progreso = primero && mejorAnio && primero.marcaValor > 0
    ? Math.round(
      (unidad === 'seg'
        ? ((primero.marcaValor - mejorAnio.marcaValor) / primero.marcaValor) * 100
        : ((mejorAnio.marcaValor - primero.marcaValor) / primero.marcaValor) * 100) * 10,
    ) / 10
    : null

  // tendencia: regresión lineal mínimos cuadrados (x = mes decimal desde la 1ª marca del
  // periodo; así la pendiente siempre sale en unidades/mes, también en modo integral)
  const inicioX = esTodos && delAnio.length ? delAnio[0].fecha.getTime() : null
  const puntos = delAnio.filter((r) => r.marcaValor > 0).map((r) => ({
    x: inicioX ? (r.fecha.getTime() - inicioX) / (30.44 * 24 * 3600 * 1000) : r.fecha.getUTCMonth() + (r.fecha.getUTCDate() - 1) / 31,
    y: r.marcaValor,
  }))
  let pendiente: number | null = null
  if (puntos.length >= 2) {
    const n = puntos.length
    const sx = puntos.reduce((a, p) => a + p.x, 0), sy = puntos.reduce((a, p) => a + p.y, 0)
    const sxy = puntos.reduce((a, p) => a + p.x * p.y, 0), sxx = puntos.reduce((a, p) => a + p.x * p.x, 0)
    const den = n * sxx - sx * sx
    if (den !== 0) pendiente = Math.round(((n * sxy - sx * sy) / den) * 10000) / 10000
  }
  const umbral = unidad === 'seg' ? 0.005 : 0.01 // s/mes o m/mes
  const tendencia = pendiente == null ? 'SIN DATOS SUFICIENTES'
    : Math.abs(pendiente) < umbral ? 'ESTABLE'
      : (unidad === 'seg' ? pendiente < 0 : pendiente > 0) ? 'MEJORA' : 'RETROCESO'

  // consistencia: coeficiente de variación de las marcas del año
  const vals = delAnio.filter((r) => r.marcaValor > 0).map((r) => r.marcaValor)
  const cv = vals.length >= 2 ? (() => {
    const m = vals.reduce((a, b) => a + b, 0) / vals.length
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length)
    return Math.round((sd / m) * 1000) / 10
  })() : null
  const consistencia = cv == null ? 'SIN DATOS' : cv <= 2 ? 'ALTA' : cv <= 5 ? 'MEDIA' : 'VARIABLE'

  const puestosAnio = delAnio.map((r) => r.puesto).filter((p): p is number => !!p)

  // --- registros con Δ% respecto a la PB ---
  const aRegistro = (r: (typeof regs)[0]): RegAnio => ({
    id: r.id, fecha: r.fecha.toISOString(), competencia: r.competencia, sede: r.sede, nivel: r.nivel,
    marca: r.marca, marcaValor: r.marcaValor, unidad, puesto: r.puesto,
    deltaPb: pbReg && pbReg.marcaValor > 0 && r.marcaValor > 0
      ? Math.round(
        (unidad === 'seg'
          ? ((r.marcaValor - pbReg.marcaValor) / pbReg.marcaValor) * 100
          : ((pbReg.marcaValor - r.marcaValor) / pbReg.marcaValor) * 100) * 10,
      ) / 10
      : null,
  })
  const registros: RegAnio[] = delAnio.map(aRegistro)
  const historico: RegAnio[] = regs.map(aRegistro) // todos los registros de la prueba (todas las temporadas)

  // --- texto de análisis técnico (determinístico, para el informe y el Excel) ---
  const um = unidad === 'seg' ? 's' : 'm'
  const firmaTend = pendiente != null ? `${pendiente > 0 ? '+' : ''}${pendiente} ${um}/mes` : '—'
  const partes: string[] = []
  partes.push(
    esTodos
      ? `A lo largo de toda su trayectoria, ${nombreCompleto(dep)} (${dep.categoria}) registra ${delAnio.length} marca${delAnio.length === 1 ? '' : 's'} en ${prueba} (primer registro ${delAnio[0].fecha.toISOString().slice(0, 10)}).`
      : delAnio.length
        ? `Durante ${anio}, ${nombreCompleto(dep)} (${dep.categoria}) registró ${delAnio.length} marca${delAnio.length === 1 ? '' : 's'} en ${prueba}.`
        : `Durante ${anio} no se registraron marcas en ${prueba} para ${nombreCompleto(dep)} (${dep.categoria}).`,
  )
  if (mejorAnio) partes.push(`La mejor marca del periodo fue ${marcaTexto(mejorAnio.marcaValor, unidad)} (${MESES_ES[mejorAnio.fecha.getUTCMonth()]} ${mejorAnio.fecha.getUTCFullYear()}, ${mejorAnio.competencia}).`)
  if (pbReg && mejorAnio && pbReg.id !== mejorAnio.id) partes.push(`Respecto a su marca personal histórica (PB ${marcaTexto(pbReg.marcaValor, unidad)}, ${MESES_ES[pbReg.fecha.getUTCMonth()]} ${pbReg.fecha.getUTCFullYear()}), la brecha del año es de ${Math.abs(registros.find((r) => r.marcaValor === mejorAnio.marcaValor)?.deltaPb ?? 0)} %.`)
  else if (pbReg && mejorAnio) partes.push(`La marca del año iguala su marca personal histórica (PB ${marcaTexto(pbReg.marcaValor, unidad)}).`)
  if (progreso != null && delAnio.length >= 2) partes.push(`El progreso sobre la primera marca del año es de ${progreso > 0 ? '+' : ''}${progreso} %.`)
  if (tendencia !== 'SIN DATOS SUFICIENTES') partes.push(`La tendencia lineal del año es ${tendencia} (pendiente ${firmaTend}).`)
  if (cv != null) partes.push(`La consistencia técnica fue ${consistencia} (CV ${cv} %).`)
  if (puestosAnio.length) partes.push(`Mejor puesto obtenido en el año: ${Math.min(...puestosAnio)}.`)
  const analisis = partes.join(' ')

  return {
    depId, nombre: nombreCompleto(dep), categoria: dep.categoria, sexo: dep.sexo,
    prueba, unidad, anio, esTodos, nAnio: delAnio.length, nHistorico: regs.length,
    pb: pbReg ? { marca: marcaTexto(pbReg.marcaValor, unidad), fecha: pbReg.fecha.toISOString(), competencia: pbReg.competencia, valor: pbReg.marcaValor } : null,
    mejorAnio: mejorAnio ? { marca: marcaTexto(mejorAnio.marcaValor, unidad), fecha: mejorAnio.fecha.toISOString(), competencia: mejorAnio.competencia, valor: mejorAnio.marcaValor } : null,
    progreso, pendiente, tendencia, cv, consistencia,
    mejorPuestoAnio: puestosAnio.length ? Math.min(...puestosAnio) : null,
    meses, porAnio, registros, historico, serieHistorica: serieHistoricaBuild(), analisis,
  }

  // --- serie cronológica completa (evolución histórica, para el modo integral) ---
  function serieHistoricaBuild(): PuntoHistorico[] {
    return regs.filter((r) => r.marcaValor > 0).map((r) => ({
      fecha: r.fecha.toISOString(), valor: Math.round((r.marcaValor || 0) * 100) / 100,
      marca: marcaTexto(r.marcaValor || 0, unidad), competencia: r.competencia,
      sede: r.sede, puesto: r.puesto,
    }))
  }
}

export type AnalisisRend = Awaited<ReturnType<typeof analisisRendimiento>>

// ---------- comparación entre deportistas (2 a 4) en una misma prueba ----------

export type AtletaComparado = {
  id: number; nombre: string; categoria: string; sexo: string; pruebaPrincipal: string | null
  edad: number | null                                                   // para la proyección de carrera (semáforo IA)
  unidad: 'seg' | 'm'
  pb: { marca: string; valor: number; fecha: string } | null            // PB histórica (todas las temporadas)
  mejorPeriodo: { marca: string; valor: number; fecha: string; competencia: string } | null
  n: number                                                             // registros en el periodo comparado
  progreso: number | null                                               // 1ª → mejor del periodo (%)
  cv: number | null                                                     // consistencia: coeficiente de variación (%) del periodo
  mejorPuesto: number | null                                            // mejor puesto del periodo
  aniosActivos: number                                                  // temporadas con registros en la prueba
  porAnio: { anio: number; mejorValor: number | null; mejorMarca: string | null; n: number }[]
  registros: { fecha: string; valor: number; marca: string; competencia: string; anio: number }[]
}

// edad en años cumplidos (servidor)
const edadDe = (fn: Date | null): number | null => {
  if (!fn) return null
  const h = new Date()
  let e = h.getUTCFullYear() - fn.getUTCFullYear()
  if (h.getUTCMonth() < fn.getUTCMonth() || (h.getUTCMonth() === fn.getUTCMonth() && h.getUTCDate() < fn.getUTCDate())) e--
  return e
}

// anio = 0 → comparar TODAS las temporadas (cada atleta aporta su serie cronológica completa);
// anio > 0 → comparar solo ese año entre los atletas. Solo deportistas ACTIVOS (los inactivos
// o retirados se excluyen automáticamente).
export async function compararDeportistas(ids: number[], prueba: string, anio: number) {
  const esTodos = anio === 0
  const atletas: AtletaComparado[] = []
  for (const id of ids) {
    const dep = await db.deportista.findUnique({ where: { id } })
    if (!dep) continue
    if (!dep.activo || dep.retirado) continue // punto 1 de la auditoría: solo atletas en estado activo
    const todosReg = await db.resultado.findMany({ where: { deportistaId: id }, orderBy: { fecha: 'asc' } })
    const dePrueba = todosReg.filter((r) => normalizarPrueba(r.prueba, dep.prueba ?? null) === prueba)
    if (!dePrueba.length) continue
    const unidad: 'seg' | 'm' = dePrueba[0].unidad === 'm' ? 'm' : 'seg'
    const delPeriodo = esTodos ? dePrueba : dePrueba.filter((r) => r.fecha.getUTCFullYear() === anio)
    const pb = mejorDe(dePrueba)
    const mejorP = mejorDe(delPeriodo)
    const primero = delPeriodo.find((r) => r.marcaValor > 0) ?? null
    const progreso = primero && mejorP && primero.marcaValor > 0
      ? Math.round(
        (unidad === 'seg'
          ? ((primero.marcaValor - mejorP.marcaValor) / primero.marcaValor) * 100
          : ((mejorP.marcaValor - primero.marcaValor) / primero.marcaValor) * 100) * 10,
      ) / 10
      : null
    const aniosAtleta = [...new Set(dePrueba.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => a - b)
    // consistencia (CV %) de las marcas del periodo y mejor puesto del periodo
    const valsP = delPeriodo.filter((r) => r.marcaValor > 0).map((r) => r.marcaValor)
    const cv = valsP.length >= 2 ? (() => {
      const m = valsP.reduce((a, b) => a + b, 0) / valsP.length
      const sd = Math.sqrt(valsP.reduce((a, b) => a + (b - m) ** 2, 0) / valsP.length)
      return Math.round((sd / m) * 1000) / 10
    })() : null
    const puestosP = delPeriodo.map((r) => r.puesto).filter((p): p is number => !!p)
    atletas.push({
      id: dep.id, nombre: nombreCompleto(dep), categoria: dep.categoria, sexo: dep.sexo, pruebaPrincipal: dep.prueba ?? null,
      edad: edadDe(dep.fechaNacimiento),
      unidad,
      pb: pb ? { marca: marcaTexto(pb.marcaValor || 0, unidad), valor: pb.marcaValor || 0, fecha: pb.fecha.toISOString() } : null,
      mejorPeriodo: mejorP ? { marca: marcaTexto(mejorP.marcaValor || 0, unidad), valor: mejorP.marcaValor || 0, fecha: mejorP.fecha.toISOString(), competencia: mejorP.competencia } : null,
      n: delPeriodo.length,
      progreso, cv,
      mejorPuesto: puestosP.length ? Math.min(...puestosP) : null,
      aniosActivos: aniosAtleta.length,
      porAnio: aniosAtleta.map((a) => {
        const delA = dePrueba.filter((r) => r.fecha.getUTCFullYear() === a)
        const m = mejorDe(delA)
        return { anio: a, mejorValor: m ? Math.round((m.marcaValor || 0) * 100) / 100 : null, mejorMarca: m ? marcaTexto(m.marcaValor || 0, unidad) : null, n: delA.length }
      }),
      registros: delPeriodo.filter((r) => r.marcaValor > 0).map((r) => ({
        fecha: r.fecha.toISOString(), valor: Math.round((r.marcaValor || 0) * 100) / 100,
        marca: marcaTexto(r.marcaValor || 0, unidad), competencia: r.competencia, anio: r.fecha.getUTCFullYear(),
      })),
    })
  }
  if (!atletas.length) throw new Error('Ninguno de los deportistas seleccionados tiene registros en esa prueba (revisa el nombre exacto de la prueba)')
  if (new Set(atletas.map((a) => a.unidad)).size > 1) throw new Error('Los deportistas comparan unidades distintas en esta prueba; no es comparable')
  const anios = [...new Set(atletas.flatMap((a) => a.porAnio.map((p) => p.anio)))].sort((a, b) => a - b)
  return { prueba, unidad: atletas[0].unidad, anio, esTodos, anios, atletas }
}

// ---------- panel «Disponibles» del comparador: deportistas ACTIVOS con registros en una prueba ----------

export type DisponiblePrueba = {
  id: number; nombre: string; categoria: string; sexo: string; edad: number | null
  pruebaPrincipal: string | null; n: number
  mejorMarca: string | null; mejorValor: number | null
  anios: number[]
}

/** Deportistas en estado activo (excluye inactivos y retirados) con marcas en la prueba pedida. */
export async function disponiblesPrueba(prueba: string) {
  const q = String(prueba ?? '').trim()
  if (!q) return { prueba: q, anios: [] as number[], atletas: [] as DisponiblePrueba[] }
  const deps = await db.deportista.findMany({ where: { activo: true, retirado: false }, orderBy: { apellidoPaterno: 'asc' } })
  const todos = await db.resultado.findMany({ orderBy: { fecha: 'asc' } })
  const porDep = new Map<number, typeof todos>()
  for (const r of todos) {
    const l = porDep.get(r.deportistaId) ?? []
    l.push(r)
    porDep.set(r.deportistaId, l)
  }
  const atletas: DisponiblePrueba[] = []
  const anios = new Set<number>()
  for (const dep of deps) {
    const objetivo = normalizarPrueba(q, dep.prueba ?? null)
    if (!objetivo) continue
    const dePrueba = (porDep.get(dep.id) ?? []).filter((r) => normalizarPrueba(r.prueba, dep.prueba ?? null) === objetivo)
    if (!dePrueba.length) continue
    const m = mejorDe(dePrueba)
    const aniosDep = [...new Set(dePrueba.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => a - b)
    aniosDep.forEach((a) => anios.add(a))
    atletas.push({
      id: dep.id, nombre: nombreCompleto(dep), categoria: dep.categoria, sexo: dep.sexo, edad: edadDe(dep.fechaNacimiento),
      pruebaPrincipal: dep.prueba ?? null, n: dePrueba.length,
      mejorMarca: m ? marcaTexto(m.marcaValor || 0, m.unidad) : null,
      mejorValor: m ? Math.round((m.marcaValor || 0) * 100) / 100 : null,
      anios: aniosDep,
    })
  }
  return { prueba: q, anios: [...anios].sort((a, b) => b - a), atletas }
}

// ================= TRAYECTORIA COMPLETA DEL DEPORTISTA (todas sus pruebas) =================
// Análisis individual integral: TODAS las pruebas del atleta y TODA su trayectoria deportiva,
// con filtros opcionales por año (0 = todos los años) y por prueba ('' = todas).

export type PruebaResumen = {
  prueba: string; unidad: string; n: number
  pb: { marca: string; valor: number; fecha: string; competencia: string; sede: string | null; puesto: number | null } | null
  mejorPuesto: number | null
  medallas: { oro: number; plata: number; bronce: number }
  anios: number[]
}

export type RegTrayectoria = {
  id: number; fecha: string; prueba: string; unidad: string
  competencia: string; sede: string | null; nivel: string | null
  marca: string; marcaValor: number | null; puesto: number | null
  deltaPb: number | null   // Δ% respecto a la PB de SU prueba (null si no hay marca o PB)
  esPb: boolean            // este registro es la PB de su prueba
}

export type PuntoPrueba = { fecha: string; valor: number; marca: string; competencia: string; sede: string | null; puesto: number | null }

export type SeriePrueba = { prueba: string; unidad: string; puntos: PuntoPrueba[] }

export type TrayectoriaDeportiva = {
  depId: number
  nombre: string; categoria: string; sexo: string; edad: number | null
  deporte: string; modalidad: string; procedencia: string; pruebaPrincipal: string | null
  nivelTecnico: string; entrenador: string | null
  estado: 'ACTIVO' | 'INACTIVO' | 'RETIRADO'
  fechaIngreso: string | null
  anio: number; esTodosAnios: boolean
  pruebaFiltro: string; esTodasPruebas: boolean
  anios: number[]                         // años con registros en el filtro (desc)
  pruebas: PruebaResumen[]                // resumen por prueba (dentro del filtro)
  registros: RegTrayectoria[]             // todos los registros del filtro (cronológico)
  series: SeriePrueba[]                   // serie cronológica por prueba (para gráficos, con competencia y sede)
  kpis: {
    totalRegistros: number
    competenciasUnicas: number
    marcasValidas: number
    pruebasDisputadas: number
    pbs: number
    medallas: { oro: number; plata: number; bronce: number; total: number }
    mejorPuesto: number | null
    nivelMaximo: string | null
    primeraFecha: string | null
    ultimaFecha: string | null
    aniosActivos: number
  }
  porAnio: { anio: number; registros: number; competencias: number; mejorMarca: string | null; oro: number; plata: number; bronce: number }[]
  analisis: string                        // texto técnico integral (determinístico)
}

export async function trayectoriaDeportista(depId: number, anio: number, pruebaFiltro: string): Promise<TrayectoriaDeportiva> {
  const esTodosAnios = anio === 0
  const esTodasPruebas = !pruebaFiltro
  const dep = await db.deportista.findUnique({ where: { id: depId } })
  if (!dep) throw new Error('Deportista no encontrado')
  const todos = await db.resultado.findMany({ where: { deportistaId: depId }, orderBy: { fecha: 'asc' } })
  if (!todos.length) throw new Error('El deportista no tiene resultados registrados')

  // pruebas estandarizadas con su unidad: cada registro se clasifica por su prueba normalizada
  const dePrueba = (r: (typeof todos)[0]) => normalizarPrueba(r.prueba, dep.prueba ?? null)
  const registrosBase = esTodasPruebas ? todos : todos.filter((r) => dePrueba(r) === pruebaFiltro)
  if (!registrosBase.length) throw new Error('No hay registros con los filtros seleccionados')
  const delAnio = esTodosAnios ? registrosBase : registrosBase.filter((r) => r.fecha.getUTCFullYear() === anio)
  if (!delAnio.length) throw new Error(`Sin registros en ${anio}`)

  // PB histórica por prueba (calculada sobre TODA la trayectoria, no sobre el filtro de año)
  const pbDePrueba = new Map<string, (typeof todos)[0]>()
  for (const r of registrosBase) {
    const p = dePrueba(r)
    const mv = r.marcaValor ?? 0
    const actual = pbDePrueba.get(p)
    if (!actual) { pbDePrueba.set(p, r); continue }
    const av = actual.marcaValor ?? 0
    const mejor = mv > 0 && (av <= 0 || (r.unidad === 'seg' ? mv < av : mv > av))
    if (mejor) pbDePrueba.set(p, r)
  }

  // registros del filtro con Δ% respecto a la PB de su propia prueba
  const registros: RegTrayectoria[] = delAnio.map((r) => {
    const p = dePrueba(r)
    const pv = pbDePrueba.get(p)?.marcaValor ?? 0
    const rv = r.marcaValor ?? 0
    const deltaPb = pv > 0 && rv > 0
      ? Math.round(
        (r.unidad === 'seg'
          ? ((rv - pv) / pv) * 100
          : ((pv - rv) / pv) * 100) * 10,
      ) / 10
      : null
    return {
      id: r.id, fecha: r.fecha.toISOString(), prueba: p, unidad: r.unidad,
      competencia: r.competencia, sede: r.sede, nivel: r.nivel,
      marca: r.marca || '—', marcaValor: r.marcaValor, puesto: r.puesto,
      deltaPb, esPb: (pbDePrueba.get(p)?.id === r.id) && rv > 0,
    }
  })

  // resumen por prueba (solo pruebas presentes en el filtro de año)
  const nombresPruebas = [...new Set(delAnio.map(dePrueba))].filter(Boolean).sort()
  const pruebas: PruebaResumen[] = nombresPruebas.map((p) => {
    const regsP = delAnio.filter((r) => dePrueba(r) === p)
    const mejor = mejorDe(regsP)
    const pb = pbDePrueba.get(p)
    const puestos = regsP.map((r) => r.puesto).filter((x): x is number => !!x)
    const oro = regsP.filter((r) => r.puesto === 1).length
    const plata = regsP.filter((r) => r.puesto === 2).length
    const bronce = regsP.filter((r) => r.puesto === 3).length
    return {
      prueba: p,
      unidad: regsP[0].unidad,
      n: regsP.length,
      pb: pb ? { marca: marcaTexto(pb.marcaValor || 0, pb.unidad), valor: pb.marcaValor || 0, fecha: pb.fecha.toISOString(), competencia: pb.competencia, sede: pb.sede, puesto: pb.puesto } : null,
      mejorPuesto: puestos.length ? Math.min(...puestos) : null,
      medallas: { oro, plata, bronce },
      anios: [...new Set(regsP.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => a - b),
    }
  })

  // series cronológicas por prueba para los gráficos (solo marcas válidas)
  const series: SeriePrueba[] = nombresPruebas.map((p) => {
    const regsP = delAnio.filter((r) => dePrueba(r) === p && (r.marcaValor ?? 0) > 0)
    return {
      prueba: p,
      unidad: regsP[0]?.unidad ?? 'seg',
      puntos: regsP.map((r) => ({
        fecha: r.fecha.toISOString(), valor: Math.round((r.marcaValor || 0) * 100) / 100,
        marca: marcaTexto(r.marcaValor || 0, r.unidad), competencia: r.competencia,
        sede: r.sede, puesto: r.puesto,
      })),
    }
  })

  // KPIs globales del filtro
  const puestos = delAnio.map((r) => r.puesto).filter((x): x is number => !!x)
  const niveles = delAnio.map((r) => r.nivel).filter((n): n is string => !!n)
  const ordenNivel = ['CONTROL INTERNO', 'LIGA', 'DEPARTAMENTAL', 'REGIONAL', 'NACIONAL', 'INTERNACIONAL']
  const nivelMaximo = niveles.length ? ordenNivel.filter((n) => niveles.includes(n)).slice(-1)[0] ?? null : null
  const oro = delAnio.filter((r) => r.puesto === 1).length
  const plata = delAnio.filter((r) => r.puesto === 2).length
  const bronce = delAnio.filter((r) => r.puesto === 3).length

  // evolución por años (dentro del filtro de prueba)
  const aniosConRegistros = [...new Set(delAnio.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => a - b)
  const porAnio = aniosConRegistros.map((a) => {
    const regsA = delAnio.filter((r) => r.fecha.getUTCFullYear() === a)
    const m = mejorDe(regsA)
    return {
      anio: a,
      registros: regsA.length,
      competencias: new Set(regsA.map((r) => r.competencia)).size,
      mejorMarca: m ? marcaTexto(m.marcaValor || 0, m.unidad) : null,
      oro: regsA.filter((r) => r.puesto === 1).length,
      plata: regsA.filter((r) => r.puesto === 2).length,
      bronce: regsA.filter((r) => r.puesto === 3).length,
    }
  })

  const aniosTodaTrayectoria = [...new Set(registrosBase.map((r) => r.fecha.getUTCFullYear()))].sort((a, b) => a - b)
  const primera = delAnio[0]
  const ultima = delAnio[delAnio.length - 1]
  // registros que igualan la PB de su prueba (la marca personal conseguida dentro del periodo filtrado)
  const idsPb = new Set(registrosBase.filter((r) => (r.marcaValor ?? 0) > 0 && pbDePrueba.get(dePrueba(r))?.id === r.id).map((r) => r.id))
  const pbsCount = delAnio.filter((r) => idsPb.has(r.id)).length

  // --- texto técnico integral ---
  const partes: string[] = []
  const periodoTxt = esTodosAnios ? 'toda su trayectoria deportiva' : `la temporada ${anio}`
  const pruebasTxt = esTodasPruebas ? `${nombresPruebas.length} prueba${nombresPruebas.length === 1 ? '' : 's'}` : `la prueba ${pruebaFiltro}`
  const compsUnicas = new Set(delAnio.map((r) => r.competencia)).size
  partes.push(`${nombreCompleto(dep)} (${dep.categoria}, ${dep.sexo}) registró ${delAnio.length} actuaci${delAnio.length === 1 ? 'ón' : 'ones'} en ${pruebasTxt} durante ${periodoTxt} (${compsUnicas} competencia${compsUnicas === 1 ? '' : 's'} distintas), entre ${primera.fecha.toISOString().slice(0, 10)} y ${ultima.fecha.toISOString().slice(0, 10)}.`)
  const conMedalla = oro + plata + bronce
  if (conMedalla) partes.push(`Obtuvo ${conMedalla} medalla${conMedalla === 1 ? '' : 's'}: ${oro} de oro, ${plata} de plata y ${bronce} de bronce.`)
  if (puestos.length) partes.push(`Su mejor puesto del periodo fue el puesto ${Math.min(...puestos)}.`)
  if (nivelMaximo) partes.push(`El máximo nivel de competencia alcanzado en el periodo fue ${nivelMaximo}.`)
  if (esTodasPruebas) {
    const conPb = pruebas.filter((p) => p.pb)
    if (conPb.length) {
      const lineasPb = conPb.map((p) => `${p.prueba}: ${p.pb?.marca ?? '—'}`).join('; ')
      partes.push(`Marcas personales (PB) por prueba: ${lineasPb}.`)
    }
  } else {
    const pb = pbDePrueba.get(pruebaFiltro)
    if (pb) partes.push(`Su marca personal en ${pruebaFiltro} es ${marcaTexto(pb.marcaValor || 0, pb.unidad)} (${pb.fecha.toISOString().slice(0, 10)}, ${pb.competencia}).`)
  }
  if (esTodosAnios) partes.push(`Tiene registros en ${aniosTodaTrayectoria.length} temporada${aniosTodaTrayectoria.length === 1 ? '' : 's'} (${aniosTodaTrayectoria.join(', ')}) desde ${aniosTodaTrayectoria[0]}.`)
  const analisis = partes.join(' ')

  return {
    depId,
    nombre: nombreCompleto(dep), categoria: dep.categoria, sexo: dep.sexo,
    edad: edadDe(dep.fechaNacimiento),
    deporte: dep.deporte, modalidad: dep.modalidad, procedencia: dep.procedencia,
    pruebaPrincipal: dep.prueba ?? null, nivelTecnico: dep.nivelTecnico, entrenador: dep.entrenador,
    estado: dep.retirado ? 'RETIRADO' : dep.activo ? 'ACTIVO' : 'INACTIVO',
    fechaIngreso: dep.fechaIngreso ? dep.fechaIngreso.toISOString() : null,
    anio, esTodosAnios,
    pruebaFiltro, esTodasPruebas,
    anios: aniosConRegistros.sort((a, b) => b - a),
    pruebas, registros, series, porAnio,
    kpis: {
      totalRegistros: delAnio.length,
      competenciasUnicas: new Set(delAnio.map((r) => r.competencia)).size,
      marcasValidas: delAnio.filter((r) => (r.marcaValor ?? 0) > 0).length,
      pruebasDisputadas: nombresPruebas.length,
      pbs: pbsCount,
      medallas: { oro, plata, bronce, total: oro + plata + bronce },
      mejorPuesto: puestos.length ? Math.min(...puestos) : null,
      nivelMaximo,
      primeraFecha: primera.fecha.toISOString(),
      ultimaFecha: ultima.fecha.toISOString(),
      aniosActivos: aniosTodaTrayectoria.length,
    },
    analisis,
  }
}
