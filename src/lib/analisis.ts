// Agregación estadística para análisis deportivo (solo servidor)
import { db } from '@/lib/db'
import { generacionDatos } from './version-datos'
import { esErrorCuota } from './errores-db'
import { normalizarPrueba, especialidadDe, type Especialidad } from './pruebas'
import { rangoPeriodo, periodoAnterior, MESES_ES, marcaTexto, nombreCompleto, type TipoPeriodo } from './periodos'

export type MejorFila = {
  deportistaId: number; nombre: string; categoria: string; sexo: string; prueba: string
  marca: string; marcaValor: number; unidad: string; fecha: string; competencia: string; mejora: number | null
}

// ---------- caché de lecturas (protege la cuota diaria de Firestore) ----------
// La caché guarda los RESULTADOS DE LAS CONSULTAS (no los agregados), por eso
// las filas jamás se mutan. Se invalida al instante con cualquier escritura
// (generación de datos) y además caduca por tiempo; así los export y los
// informes siempre ven los datos guardados más recientes.
const TTL_CACHE_MS = 10 * 60 * 1000
const cacheLecturas = new Map<string, { gen: number; t: number; valor: unknown }>()

// Devuelve { v: valor, stale: true } cuando la consulta falló por cuota diaria de
// Firestore agotada pero existe un respaldo en caché (aunque caducado): el análisis
// sigue mostrando los últimos datos conocidos en vez de "No se pudo calcular".
async function conCache<T>(clave: string, consulta: () => Promise<T>): Promise<{ v: T; stale: boolean }> {
  const gen = generacionDatos()
  const c = cacheLecturas.get(clave)
  if (c && c.gen === gen && Date.now() - c.t < TTL_CACHE_MS) return { v: c.valor as T, stale: false }
  try {
    const valor = await consulta()
    cacheLecturas.set(clave, { gen, t: Date.now(), valor })
    return { v: valor, stale: false }
  } catch (e) {
    if (esErrorCuota(e) && c) return { v: c.valor as T, stale: true }
    throw e
  }
}

export type MedallaDeportista = {
  id: number; nombre: string; categoria: string; activo: boolean; retirado: boolean
  oro: number; plata: number; bronce: number; total: number
}

export async function calcularEstadisticas(tipo: TipoPeriodo, ref: string, deportistaId?: number, idsMedallas?: number[]) {
  const r = rangoPeriodo(tipo, ref)
  const rPrev = rangoPeriodo(tipo, periodoAnterior(tipo, ref))

  const [todosC, resultadosC, resultadosPrevC] = await Promise.all([
    conCache('deportistas:todos', () => db.deportista.findMany({ orderBy: [{ activo: 'desc' }, { orden: 'asc' }] })),
    conCache(`resultados:${tipo}:${ref}:${deportistaId ?? ''}`, () =>
      db.resultado.findMany({ where: { fecha: { gte: r.desde, lt: r.hasta }, ...(deportistaId ? { deportistaId } : {}) }, include: { deportista: true }, orderBy: { fecha: 'asc' } })),
    conCache(`resultados-prev:${tipo}:${ref}:${deportistaId ?? ''}`, () =>
      db.resultado.findMany({ where: { fecha: { gte: rPrev.desde, lt: rPrev.hasta }, ...(deportistaId ? { deportistaId } : {}) } })),
  ])
  const todos = todosC.v, resultados = resultadosC.v, resultadosPrev = resultadosPrevC.v
  const stale = todosC.stale || resultadosC.stale || resultadosPrevC.stale

  const activos = todos.filter((d) => d.activo && !d.retirado)
  const fuente = deportistaId ? todos.filter((d) => d.id === deportistaId) : activos

  // Nombre estandarizado de la prueba de un resultado: usa el catálogo de pruebas y,
  // como contexto, la prueba principal del deportista ("5 k" de un marchador → "Marcha 5000 m").
  const pruebaDe = (res: { prueba: string; deportistaId: number }) =>
    normalizarPrueba(res.prueba, todos.find((d) => d.id === res.deportistaId)?.prueba ?? null)

  const contar = (fn: (d: (typeof todos)[0]) => string) => {
    const m = new Map<string, number>()
    fuente.forEach((d) => { const k = fn(d); m.set(k, (m.get(k) ?? 0) + 1) })
    return [...m.entries()].map(([clave, total]) => ({ clave, total })).sort((a, b) => b.total - a.total)
  }

  // mejores marcas por deportista y prueba dentro del rango (pruebas estandarizadas:
  // "5 k", "5 KM" y "5000 m" se agrupan como una sola prueba)
  const mejores: MejorFila[] = []
  const prevBest = new Map<string, { v: number; unidad: string }>()
  resultadosPrev.forEach((res) => {
    if (!(res.marcaValor > 0)) return // filas sin marca: no participan del PB previo
    const k = `${res.deportistaId}|${pruebaDe(res)}`
    const actual = prevBest.get(k)
    const mejor = !actual || (res.unidad === 'seg' ? res.marcaValor < actual.v : res.marcaValor > actual.v)
    if (mejor) prevBest.set(k, { v: res.marcaValor, unidad: res.unidad })
  })
  const porDepPrueba = new Map<number, Map<string, typeof resultados>>()
  resultados.forEach((res) => {
    const pruebaCan = pruebaDe(res)
    if (!porDepPrueba.has(res.deportistaId)) porDepPrueba.set(res.deportistaId, new Map())
    const inner = porDepPrueba.get(res.deportistaId)!
    if (!inner.has(pruebaCan)) inner.set(pruebaCan, [])
    inner.get(pruebaCan)!.push(res)
  })
  porDepPrueba.forEach((pruebas, depId) => {
    const dep = todos.find((d) => d.id === depId)
    if (!dep) return
    pruebas.forEach((lista, prueba) => {
      const conMarca = lista.filter((r) => r.marcaValor > 0)
      if (!conMarca.length) return // prueba sin marcas válidas: no entra al ranking de mejores
      let mejor = conMarca[0]
      for (const res of conMarca) {
        const mejorActual = res.unidad === 'seg' ? res.marcaValor < mejor.marcaValor : res.marcaValor > mejor.marcaValor
        if (mejorActual) mejor = res
      }
      const pb = prevBest.get(`${depId}|${prueba}`)
      let mejora: number | null = null
      if (pb && pb.v > 0) {
        mejora = mejor.unidad === 'seg'
          ? ((pb.v - mejor.marcaValor) / pb.v) * 100
          : ((mejor.marcaValor - pb.v) / pb.v) * 100
        mejora = Math.round(mejora * 10) / 10
      }
      mejores.push({
        deportistaId: depId, nombre: nombreCompleto(dep), categoria: dep.categoria, sexo: dep.sexo,
        prueba, marca: marcaTexto(mejor.marcaValor, mejor.unidad), marcaValor: mejor.marcaValor, unidad: mejor.unidad,
        fecha: mejor.fecha.toISOString(), competencia: mejor.competencia, mejora,
      })
    })
  })
  mejores.sort((a, b) => a.nombre.localeCompare(b.nombre) || a.prueba.localeCompare(b.prueba))

  // resultados por mes (para gráfico) — serie COMPLETA del periodo, con 0 en los meses sin registros
  const porMes = new Map<string, number>()
  resultados.forEach((res) => {
    const y = res.fecha.getUTCFullYear(), m = res.fecha.getUTCMonth() + 1
    const k = `${MESES_ES[m - 1]} ${y}`
    porMes.set(k, (porMes.get(k) ?? 0) + 1)
  })
  const mesesSerie: { y: number; m: number }[] = []
  if (tipo === 'ANUAL') {
    const y = parseInt(ref.slice(0, 4))
    for (let m = 1; m <= 12; m++) mesesSerie.push({ y, m })
  } else {
    // recorre los meses del rango desde `desde` hasta `hasta`
    const d = new Date(Date.UTC(r.desde.getUTCFullYear(), r.desde.getUTCMonth(), 1))
    while (d < r.hasta) { mesesSerie.push({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }); d.setUTCMonth(d.getUTCMonth() + 1) }
  }
  const resultadosPorMes = mesesSerie.map(({ y, m }) => ({ mes: `${MESES_ES[m - 1]} ${y}`, total: porMes.get(`${MESES_ES[m - 1]} ${y}`) ?? 0 }))

  const ingresos = todos.filter((d) => d.fechaIngreso && d.fechaIngreso >= r.desde && d.fechaIngreso < r.hasta).length

  // Medallas del periodo según el puesto registrado en cada resultado: 1 = oro,
  // 2 = plata, 3 = bronce. Se arma primero el desglose por deportista y DESPUÉS
  // se suma solo lo que corresponde:
  //   · sin idsMedallas → por defecto SOLO suman los deportistas activos
  //     (activo y no retirado); los inactivos/retirados quedan excluidos.
  //   · con idsMedallas (el administrador decidió qué deportistas considerar
  //     desde la interfaz ANÁLISIS) → suman exactamente los elegidos.
  //   · cuando la estadística es de UN deportista (deportistaId), se conserva
  //     su conteo propio tal cual.
  const medallasPorDep = new Map<number, { o: number; p: number; b: number }>()
  resultados.forEach((res) => {
    if (res.puesto !== 1 && res.puesto !== 2 && res.puesto !== 3) return
    const m = medallasPorDep.get(res.deportistaId) ?? { o: 0, p: 0, b: 0 }
    if (res.puesto === 1) m.o += 1; else if (res.puesto === 2) m.p += 1; else m.b += 1
    medallasPorDep.set(res.deportistaId, m)
  })
  const medallasPorDeportista: MedallaDeportista[] = [...medallasPorDep.entries()].map(([id, m]) => {
    const dep = todos.find((d) => d.id === id)
    return {
      id,
      nombre: dep ? nombreCompleto(dep) : `Deportista ${id}`,
      categoria: dep?.categoria ?? '',
      activo: Boolean(dep?.activo),
      retirado: Boolean(dep?.retirado),
      oro: m.o, plata: m.p, bronce: m.b, total: m.o + m.p + m.b,
    }
  }).sort((a, b) => b.total - a.total || b.oro - a.oro || a.nombre.localeCompare(b.nombre))

  const idsConsiderados = idsMedallas !== undefined
    ? idsMedallas
    : deportistaId !== undefined
      ? [deportistaId]
      : activos.map((d) => d.id) // por defecto: solo deportistas activos
  const considerados = new Set(idsConsiderados)
  const medallas = { oro: 0, plata: 0, bronce: 0 }
  medallasPorDeportista.forEach((x) => {
    if (!considerados.has(x.id)) return
    medallas.oro += x.oro; medallas.plata += x.plata; medallas.bronce += x.bronce
  })

  // resultados del periodo agrupados por especialidad del catálogo (velocidad,
  // medio fondo, marcha, lanzamientos…); las pruebas fuera del catálogo van a OTRAS
  const porEspecialidadMap = new Map<string, number>()
  resultados.forEach((res) => {
    const esp: Especialidad | 'OTRAS' = especialidadDe(pruebaDe(res)) ?? 'OTRAS'
    porEspecialidadMap.set(esp, (porEspecialidadMap.get(esp) ?? 0) + 1)
  })
  const porEspecialidad = [...porEspecialidadMap.entries()]
    .map(([clave, total]) => ({ clave, total }))
    .sort((a, b) => b.total - a.total)

  return {
    etiqueta: r.etiqueta, tipo, ref,
    // true cuando la cuota diaria de Firestore estaba agotada y los agregados
    // salieron del último respaldo en caché (datos no necesariamente al día)
    stale,
    totalDeportistas: todos.length, activos: activos.length,
    pad: activos.filter((d) => d.pad).length,
    ingresos, resultados: resultados.length,
    medallas: { ...medallas, total: medallas.oro + medallas.plata + medallas.bronce },
    medallasPorDeportista,
    porCategoria: contar((d) => d.categoria),
    porSexo: contar((d) => d.sexo),
    porDeporte: contar((d) => d.deporte),
    porModalidad: contar((d) => d.modalidad),
    porEspecialidad,
    resultadosPorMes,
    mejores,
    detalle: resultados.map((res) => ({
      fecha: res.fecha.toISOString(), nombre: nombreCompleto(res.deportista), categoria: res.deportista.categoria,
      prueba: pruebaDe(res), marca: res.marca, puesto: res.puesto, competencia: res.competencia, nivel: res.nivel,
    })),
  }
}
