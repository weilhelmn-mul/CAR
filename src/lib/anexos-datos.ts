// ============================================================================
// ANEXOS ESTADÍSTICOS CAR — DATOS compartidos por el Excel y la VISTA PREVIA.
// Aquí vive TODA la lógica de cálculo (quién cuenta, qué medallas suman,
// nómina, edades y permanencia); `anexos-estadisticos.ts` la vuelca al Excel
// oficial y `/api/anexos/preview` la entrega en JSON a la pantalla. Así lo que
// se ve en la APP es exactamente lo que se genera en Excel/PDF.
// Reglas de datos:
//   · F2.10 y anexo4 solo consideran deportistas ACTIVOS y no retirados.
//   · anexo3 suma las medallas de los deportistas activos (o los que el
//     administrador considere vía idsMedallas, igual que ANÁLISIS).
//   · F2.10 cuenta un deportista en el trimestre en que ya estaba ingresado
//     al CAR (fechaIngreso <= fin del trimestre; sin ingreso registrado se
//     considera presente todo el año).
//   · Con trimestre (1..4) el documento se llena SOLO con ese trimestre:
//     F2.10 llena únicamente su bloque de columnas, anexo3 solo los meses del
//     trimestre y anexo4 corta la nómina al fin de ese trimestre.
//   · `null` = celda que el Excel deja en blanco (sin valor); `0` = celda con
//     fórmula/valor que el formato contable pinta como "-".
// ============================================================================
import { MESES_ES } from './periodos'

export type DeportistaAnexo = {
  id: number
  apellidoPaterno: string
  apellidoMaterno: string
  nombres: string
  dni: string
  sexo: string
  fechaIngreso: Date | string | null
  deporte: string
  fechaNacimiento: Date | string | null
  nivelTecnico: string
  activo: boolean
  retirado: boolean
}

export type ResultadoAnexo = {
  deportistaId: number
  fecha: Date | string
  competencia: string
  prueba: string
  sede: string | null
  puesto: number | null
  nivel: string | null
  dep: DeportistaAnexo
}

const aFecha = (v: unknown): Date | null => {
  if (!v) return null
  const d = new Date(v as string | Date)
  return Number.isNaN(d.getTime()) ? null : d
}

// "ATLETISMO" → "Atletismo"; "PARA ATLETISMO" → "Para Atletismo"
// "JHONS FILDER ROJAS HUILLCA" → "Jhons Filder Rojas Huillca"; "HUAMÁN" → "Huamán"
// (capitaliza solo la primera letra de cada palabra; \b de JS no considera acentos)
export const capitalizar = (d: string) =>
  d.toLowerCase().replace(/\s+/g, ' ').trim().replace(/(^|[\s'’\-])([a-záéíóúñü])/g, (_, p, ch) => p + ch.toUpperCase())

const deporteBonito = capitalizar

// nombre en capitalización natural, como la plantilla IPD
const nombreBonito = capitalizar

const nivelCol: Record<string, number> = { DECAN: 0, DC: 1, DP: 2 }

// Meses (1..12) que cubre el trimestre; 0 = año completo (1..12)
export function mesesDe(trimestre: number): [number, number] {
  if (!trimestre) return [1, 12]
  return [3 * (trimestre - 1) + 1, 3 * trimestre]
}

// Última fecha dentro del periodo (exclusiva como fin, inclusiva como corte de presencia/edad)
export function finDe(anio: number, trimestre: number): Date {
  return new Date(Date.UTC(anio, trimestre ? 3 * trimestre : 12, 1))
}

// Etiqueta del periodo como la escriben las hojas: "ENERO - DICIEMBRE 2025"
export function etiquetaPeriodo(anio: number, trimestre: number): string {
  const [mesIni, mesFin] = mesesDe(trimestre)
  return `${MESES_ES[mesIni - 1]} - ${MESES_ES[mesFin - 1]} ${anio}`
}

// ==========================================================================
// F2.10 — número de deportistas por categoría (DECAN/DC/DP/DA) y disciplina,
//         por trimestre. Las filas 9..37 son la estructura fija de la
//         plantilla oficial (CARs y disciplinas); la aplicación solo llena
//         las filas del CAR Cusco: 13 = Atletismo, 14 = Para Atletismo.
// ==========================================================================

// Estructura fija de la plantilla (fila = número de fila en la hoja F2.10)
export const FILAS_F210: { n: number; car: string; disciplina: string; fila: number }[] = [
  { n: 1, car: 'Arequipa', disciplina: 'Atletismo', fila: 9 },
  { n: 1, car: 'Arequipa', disciplina: 'Ciclismo', fila: 10 },
  { n: 1, car: 'Arequipa', disciplina: 'Gimnasia', fila: 11 },
  { n: 1, car: 'Arequipa', disciplina: 'Para Atletismo', fila: 12 },
  { n: 2, car: 'Cusco', disciplina: 'Atletismo', fila: 13 },
  { n: 2, car: 'Cusco', disciplina: 'Para Atletismo', fila: 14 },
  { n: 3, car: 'Junín', disciplina: 'Atletismo', fila: 15 },
  { n: 3, car: 'Junín', disciplina: 'Ciclismo', fila: 16 },
  { n: 4, car: 'Loreto', disciplina: 'Atletismo', fila: 17 },
  { n: 4, car: 'Loreto', disciplina: 'Boxeo', fila: 18 },
  { n: 4, car: 'Loreto', disciplina: 'Karate', fila: 19 },
  { n: 5, car: 'VIDENA', disciplina: 'Atletismo', fila: 20 },
  { n: 5, car: 'VIDENA', disciplina: 'Badminton', fila: 21 },
  { n: 5, car: 'VIDENA', disciplina: 'Ciclismo', fila: 22 },
  { n: 5, car: 'VIDENA', disciplina: 'Gimnasia', fila: 23 },
  { n: 5, car: 'VIDENA', disciplina: 'Handball', fila: 24 },
  { n: 5, car: 'VIDENA', disciplina: 'Hockey', fila: 25 },
  { n: 5, car: 'VIDENA', disciplina: 'Judo', fila: 26 },
  { n: 5, car: 'VIDENA', disciplina: 'Karate', fila: 27 },
  { n: 5, car: 'VIDENA', disciplina: 'Lev. De Pesas', fila: 28 },
  { n: 5, car: 'VIDENA', disciplina: 'Lucha', fila: 29 },
  { n: 5, car: 'VIDENA', disciplina: 'Para Atletismo', fila: 30 },
  { n: 5, car: 'VIDENA', disciplina: 'Para Judo', fila: 31 },
  { n: 5, car: 'VIDENA', disciplina: 'Para Powerlifting', fila: 32 },
  { n: 5, car: 'VIDENA', disciplina: 'Para Tiro', fila: 33 },
  { n: 5, car: 'VIDENA', disciplina: 'Paleta Fronton', fila: 34 },
  { n: 5, car: 'VIDENA', disciplina: 'Tae Kwon Do', fila: 35 },
  { n: 5, car: 'VIDENA', disciplina: 'Tiro', fila: 36 },
  { n: 5, car: 'VIDENA', disciplina: 'Voley', fila: 37 },
]

export type CeldaF210 = {
  decan: number | null // null = la plantilla deja la celda vacía
  dc: number | null
  dp: number | null
  da: number | null // la base de datos no registra ese nivel: siempre null
  total: number | null // null = sin fórmula (celda vacía); 0 = se pinta "-"
}

export type DatosF210 = {
  periodo: string
  bloques: {
    trimestre: number // 1..4
    celdas: Record<number, CeldaF210> // clave = fila de la hoja (9..37)
  }[]
  totalFila: Record<number, CeldaF210> // fila 38 TOTAL: clave = columna D..W (4..23), solo donde hay fórmula
}

export function datosF210(anio: number, deportistas: DeportistaAnexo[], trimestre: number): DatosF210 {
  // deportistas que cuentan: activos y no retirados; presentes en cada trimestre si
  // ya habían ingresado al CAR al terminar ESE trimestre (sin ingreso registrado: todo el año);
  // así el año completo muestra en cada bloque solo quienes estaban en ese trimestre
  const elegibles = deportistas.filter((d) => d.activo && !d.retirado)
  // filas del CAR Cusco según el deporte: 13 = Atletismo, 14 = Para Atletismo
  const filaDe = (deporte: string) => (deporte.toUpperCase().includes('PARA') ? 14 : 13)

  const bloques: DatosF210['bloques'] = []
  for (let t = 1; t <= 4; t++) {
    if (trimestre && t !== trimestre) continue // con trimestre elegido los demás bloques quedan vacíos
    const finT = finDe(anio, t)
    const presentes = elegibles.filter((d) => {
      const fi = aFecha(d.fechaIngreso)
      return !fi || fi < finT
    })
    // cuenta por nivel y deporte (DECAN → col 0, DC → 1, DP → 2; DA no se registra en la app)
    const cuenta = new Map<number, number[]>() // fila → [DECAN, DC, DP]
    presentes.forEach((d) => {
      const f = filaDe(d.deporte)
      const arr = cuenta.get(f) ?? [0, 0, 0]
      arr[nivelCol[d.nivelTecnico] ?? 0] += 1
      cuenta.set(f, arr)
    })
    const celdas: Record<number, CeldaF210> = {}
    for (const f of [13, 14]) {
      const arr = cuenta.get(f) ?? [0, 0, 0]
      celdas[f] = {
        decan: arr[0] || null,
        dc: arr[1] || null,
        dp: arr[2] || null,
        da: null,
        // total de fila solo en las filas del CAR Cusco (como la plantilla: las demás
        // filas del formato pertenecen a otros CARs que la aplicación no gestiona)
        total: arr[0] + arr[1] + arr[2],
      }
    }
    bloques.push({ trimestre: t, celdas })
  }

  // fila 38 TOTAL: con trimestre elegido solo la fórmula del bloque elegido
  // (en la plantilla TODAS las columnas del rango llevan fórmula, incluida DA)
  const colBase = trimestre ? 4 + (trimestre - 1) * 5 : 4
  const colFin = trimestre ? colBase + 4 : 23
  const totalFila: Record<number, CeldaF210> = {}
  const sumaCol = (c: number): number => {
    const off = (c - 4) % 5 // posición dentro del bloque: 0=DECAN 1=DC 2=DP 3=DA 4=Total
    const bloqueT = Math.floor((c - 4) / 5) + 1 // cada columna pertenece a UN trimestre
    const bloque = bloques.find((b) => b.trimestre === bloqueT)
    if (!bloque) return 0
    let s = 0
    for (const f of [13, 14]) { // la fórmula suma las filas 9..37: solo 13 y 14 tienen valores
      const cel = bloque.celdas[f]
      if (!cel) continue
      const v = off === 4 ? cel.total : [cel.decan, cel.dc, cel.dp, cel.da][off]
      if (v !== null) s += v
    }
    return s
  }
  for (let c = colBase; c <= colFin; c++) totalFila[c] = { decan: null, dc: null, dp: null, da: null, total: sumaCol(c) }

  return { periodo: etiquetaPeriodo(anio, trimestre), bloques, totalFila }
}

// ==========================================================================
// anexo3 — medallas por deportista y evento, desglosadas por mes (O/P/B);
//          lista a TODOS los deportistas considerados (con medallas primero,
//          después el resto sin medallas) y secciones por CAR oficial
//          (Arequipa, Cusco, Junín, Loreto, VIDENA), según la plantilla IPD.
// ==========================================================================

export type EventoAnexo3 = {
  tipoEvento: 1 | 2 // 1 = Nacional, 2 = Internacional
  denominacion: string // evento / sede / prueba en líneas separadas
  mes: number // 1..12 del resultado
  puesto: number // 1 = oro, 2 = plata, 3 = bronce
}

export type FilaAnexo3 =
  | { tipo: 'seccion'; car: string } // CAR sin deportistas (fila de sección)
  | {
      tipo: 'deportista'
      numero: number
      car: string
      nombre: string
      disciplina: string
      eventos: EventoAnexo3[] // 0 eventos = fila simple sin datos de evento
    }

export type TotalAnexo3 = {
  oro: number
  plata: number
  bronce: number
  suma: number
  meses: [number, number, number][] // por mes (1..12): [oro, plata, bronce] del periodo
}

export type DatosAnexo3 = {
  periodo: string
  filas: FilaAnexo3[]
  total: TotalAnexo3
  mesesVisibles: [number, number] // meses que llena el documento
}

export function datosAnexo3(
  anio: number,
  deportistas: DeportistaAnexo[],
  resultados: ResultadoAnexo[],
  idsMedallas?: number[],
  trimestre = 0,
): DatosAnexo3 {
  const CARS = ['Cusco', 'Junín', 'Loreto', 'VIDENA'] // tras la fila de sección «Arequipa»
  const [mesIni, mesFin] = mesesDe(trimestre)

  // deportistas considerados (activos por defecto, o la lista del administrador):
  // definen las medallas que suman Y la lista completa del anexo
  const considerados = new Set<number>(idsMedallas ?? deportistas.filter((d) => d.activo && !d.retirado).map((d) => d.id))
  // medallas del periodo: resultados con puesto 1 (oro), 2 (plata) o 3 (bronce);
  // con trimestre elegido solo cuentan los resultados dentro de esos meses
  const porDep = new Map<number, ResultadoAnexo[]>()
  resultados.forEach((res) => {
    if (res.puesto !== 1 && res.puesto !== 2 && res.puesto !== 3) return
    if (!considerados.has(res.deportistaId)) return
    const f = aFecha(res.fecha)
    if (f) {
      const mes = f.getUTCMonth() + 1
      if (mes < mesIni || mes > mesFin) return
    }
    const lista = porDep.get(res.deportistaId) ?? []
    lista.push(res)
    porDep.set(res.deportistaId, lista)
  })

  // grupos: TODOS los deportistas considerados; con medallas primero y después
  // el resto (una fila por deportista, sin datos de evento), por orden alfabético
  const alfabetico = (a: DeportistaAnexo, b: DeportistaAnexo) =>
    (a.apellidoPaterno + a.apellidoMaterno + a.nombres).localeCompare(b.apellidoPaterno + b.apellidoMaterno + b.nombres)
  const conMedallas: { dep: DeportistaAnexo; eventos: ResultadoAnexo[] }[] = []
  const sinMedallas: { dep: DeportistaAnexo; eventos: ResultadoAnexo[] }[] = []
  for (const id of considerados) {
    const dep = deportistas.find((d) => d.id === id)
    if (!dep) continue
    const eventos = (porDep.get(id) ?? []).sort((a, b) => aFecha(a.fecha)!.getTime() - aFecha(b.fecha)!.getTime())
    ;(eventos.length ? conMedallas : sinMedallas).push({ dep, eventos })
  }
  conMedallas.sort((a, b) => alfabetico(a.dep, b.dep))
  sinMedallas.sort((a, b) => alfabetico(a.dep, b.dep))
  const grupos = [...conMedallas, ...sinMedallas]

  // filas del anexo: los deportistas del CAR Cusco y, tras ellos, el resto de
  // CARs oficiales como filas de sección sin datos. «Arequipa» es la fila de
  // sección B8 del encabezado (como la plantilla), NO una fila de la zona de datos.
  const filas: FilaAnexo3[] = []
  let numero = 0
  for (const car of CARS) {
    const delCar = car === 'Cusco' ? grupos : []
    if (!delCar.length) {
      filas.push({ tipo: 'seccion', car })
      continue
    }
    for (const g of delCar) {
      numero += 1
      const dep = g.dep
      filas.push({
        tipo: 'deportista',
        numero,
        car,
        nombre: nombreBonito(`${dep.nombres} ${dep.apellidoPaterno} ${dep.apellidoMaterno}`),
        disciplina: deporteBonito(dep.deporte),
        eventos: g.eventos.map((ev) => {
          const fEv = aFecha(ev.fecha)
          return {
            tipoEvento: ((ev.nivel ?? '').toUpperCase().includes('INTERNACIONAL') ? 2 : 1) as 1 | 2,
            denominacion: [String(ev.competencia ?? '').trim(), ev.sede && String(ev.sede).trim() ? String(ev.sede).trim() : '', ev.prueba && String(ev.prueba).trim() ? String(ev.prueba).trim() : '']
              .filter((x, i) => x || i === 0)
              .join('\n'),
            mes: fEv ? fEv.getUTCMonth() + 1 : 0, // 0 = fecha no válida: sin marca de mes (igual que el Excel)
            puesto: ev.puesto as number,
          }
        }),
      })
    }
  }

  // totales: cada evento aporta 1 medalla del color de su puesto en su mes
  // (los eventos sin fecha válida no llevan marca de mes, igual que el Excel)
  const meses: TotalAnexo3['meses'] = Array.from({ length: 12 }, () => [0, 0, 0])
  let oro = 0, plata = 0, bronce = 0
  for (const f of filas) {
    if (f.tipo !== 'deportista') continue
    for (const ev of f.eventos) {
      if (ev.mes < 1 || ev.mes > 12) continue
      meses[ev.mes - 1][ev.puesto - 1] += 1
      if (ev.puesto === 1) oro += 1
      else if (ev.puesto === 2) plata += 1
      else bronce += 1
    }
  }
  return {
    periodo: etiquetaPeriodo(anio, trimestre),
    filas,
    total: { oro, plata, bronce, suma: oro + plata + bronce, meses },
    mesesVisibles: [mesIni, mesFin],
  }
}

// ==========================================================================
// anexo4 — nómina de deportistas del programa CAR del año
// ==========================================================================

export type FilaAnexo4 = {
  n: number
  car: string
  paterno: string
  materno: string
  nombres: string
  dni: string
  sexo: string
  edad: number | null
  disciplina: string
  ingreso: Date | null
  permanencia: 1 | 2 // 1 = nuevo (ingresó dentro del año), 2 = continúa
  nivelInicial: string
  nivelTermino: string
}

export type DatosAnexo4 = {
  titulo: string
  fecha: string // "Fecha: Marzo del 2025" (mes de corte del trimestre o mes actual)
  lista: FilaAnexo4[]
}

export function datosAnexo4(anio: number, deportistas: DeportistaAnexo[], trimestre = 0): DatosAnexo4 {
  const titulo = `NÓMINA DE DEPORTISTAS DEL PROGRAMA DE CENTRO DE ALTO RENDIMIENTO (CAR), ${anio}`
  let fecha: string
  if (trimestre) {
    // fecha de corte: último mes del trimestre elegido
    const mesCorte = MESES_ES[3 * trimestre - 1]
    fecha = `Fecha: ${mesCorte.charAt(0)}${mesCorte.slice(1).toLowerCase()} del ${anio}`
  } else {
    const hoy = new Date()
    const mesHoy = MESES_ES[hoy.getUTCMonth()]
    fecha = `Fecha: ${mesHoy.charAt(0)}${mesHoy.slice(1).toLowerCase()} del ${hoy.getUTCFullYear()}`
  }

  // nómina del periodo: activos y no retirados que ya estaban en el CAR al cierre
  // (año completo o fin del trimestre elegido; sin ingreso registrado: presente)
  const finPeriodo = finDe(anio, trimestre)
  const lista: FilaAnexo4[] = deportistas
    .filter((d) => {
      if (!d.activo || d.retirado) return false
      const fi = aFecha(d.fechaIngreso)
      return !fi || fi < finPeriodo
    })
    .sort((a, b) =>
      (a.apellidoPaterno + a.apellidoMaterno + a.nombres).localeCompare(b.apellidoPaterno + b.apellidoMaterno + b.nombres),
    )
    .map((d, i) => {
      const fi = aFecha(d.fechaIngreso)
      // edad al cierre del periodo: 31 de diciembre (año) o último día del trimestre
      const fnac = aFecha(d.fechaNacimiento)
      let edad: number | null = null
      if (fnac) {
        const corte = new Date(Date.UTC(anio, trimestre ? 3 * trimestre : 12, 0)) // último día incluido
        let e = corte.getUTCFullYear() - fnac.getUTCFullYear()
        const dm = corte.getUTCMonth() - fnac.getUTCMonth()
        if (dm < 0 || (dm === 0 && corte.getUTCDate() < fnac.getUTCDate())) e -= 1
        edad = Math.max(e, 0)
      }
      return {
        n: i + 1,
        car: 'CUSCO',
        paterno: String(d.apellidoPaterno).toUpperCase(),
        materno: String(d.apellidoMaterno).toUpperCase(),
        nombres: String(d.nombres).toUpperCase(),
        dni: String(d.dni ?? '').trim(),
        sexo: String(d.sexo).toUpperCase(),
        edad,
        disciplina: String(d.deporte).toUpperCase(),
        ingreso: fi,
        permanencia: (fi && fi.getUTCFullYear() === anio ? 1 : 2) as 1 | 2,
        nivelInicial: d.nivelTecnico,
        nivelTermino: d.nivelTecnico,
      }
    })

  return { titulo, fecha, lista }
}
