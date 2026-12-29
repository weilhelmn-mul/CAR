// ============================================================================
// ANEXOS ESTADÍSTICOS CAR — Excel oficial con las hojas F2.10, anexo3 y anexo4.
// Llena la PLANTILLA OFICIAL (templates/ANEXOS ESTADISTICOS CAR.xlsx)
// preservando diseño, celdas combinadas, bordes y configuración de página:
//   · F2.10  — deportistas por categoría (DECAN/DC/DP/DA) y disciplina, por trimestre.
//   · anexo3 — medallas por deportista y evento, desglosadas por mes (O/P/B);
//     lista a TODOS los deportistas considerados (con medallas primero, luego el
//     resto sin medallas) y muestra una fila de sección por cada CAR oficial
//     (Arequipa, Cusco, Junín, Loreto, VIDENA), según la plantilla IPD.
//   · anexo4 — nómina de deportistas del programa CAR del año.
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
// ============================================================================
import ExcelJS from 'exceljs'
import path from 'path'
import fs from 'fs'
import { MESES_ES } from './periodos'

const plantilla = (nombre: string) => path.join(process.cwd(), 'templates', nombre)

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

type Estilo = Partial<ExcelJS.Style> | undefined

// Clona el estilo de una celda (referencias compartidas se romperían al asignar)
function clonar(est: Estilo): Estilo {
  if (!est || !Object.keys(est).length) return undefined
  return JSON.parse(JSON.stringify(est)) as ExcelJS.Style
}

// Captura los estilos por columna de una fila (1-indexed, colIni..colFin)
function capturarFila(ws: ExcelJS.Worksheet, fila: number, colIni: number, colFin: number): Estilo[] {
  const row = ws.getRow(fila)
  const est: Estilo[] = []
  for (let c = colIni; c <= colFin; c++) est.push(clonar(row.getCell(c).style))
  return est
}

// Aplica los estilos capturados a una fila destino (mismas posiciones)
function aplicarFila(ws: ExcelJS.Worksheet, fila: number, colIni: number, colFin: number, est: Estilo[]) {
  const row = ws.getRow(fila)
  for (let c = colIni; c <= colFin; c++) {
    const e = est[c - colIni]
    if (e) row.getCell(c).style = e
  }
}

const aFecha = (v: unknown): Date | null => {
  if (!v) return null
  const d = new Date(v as string | Date)
  return Number.isNaN(d.getTime()) ? null : d
}

// "ATLETISMO" → "Atletismo"; "PARA ATLETISMO" → "Para Atletismo"
// "JHONS FILDER ROJAS HUILLCA" → "Jhons Filder Rojas Huillca"; "HUAMÁN" → "Huamán"
// (capitaliza solo la primera letra de cada palabra; \b de JS no considera acentos)
const capitalizar = (d: string) =>
  d.toLowerCase().replace(/\s+/g, ' ').trim().replace(/(^|[\s'’\-])([a-záéíóúñü])/g, (_, p, ch) => p + ch.toUpperCase())

const deporteBonito = capitalizar

// nombre en capitalización natural, como la plantilla IPD
const nombreBonito = capitalizar

const nivelCol: Record<string, number> = { DECAN: 0, DC: 1, DP: 2 }

const ROMANOS = ['I', 'II', 'III', 'IV']

// Meses (1..12) que cubre el trimestre; 0 = año completo (1..12)
function mesesDe(trimestre: number): [number, number] {
  if (!trimestre) return [1, 12]
  return [3 * (trimestre - 1) + 1, 3 * trimestre]
}

// Última fecha dentro del periodo (exclusiva como fin, inclusiva como corte de presencia/edad)
function finDe(anio: number, trimestre: number): Date {
  return new Date(Date.UTC(anio, trimestre ? 3 * trimestre : 12, 1))
}

export async function exportAnexos(
  anio: number,
  deportistas: DeportistaAnexo[],
  resultados: ResultadoAnexo[],
  idsMedallas?: number[],
  trimestre?: number, // 0 o ausente = año completo; 1..4 = solo ese trimestre
): Promise<Buffer> {
  const trim = Math.min(Math.max(trimestre ?? 0, 0), 4)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(fs.readFileSync(plantilla('ANEXOS ESTADISTICOS CAR.xlsx')) as unknown as ExcelJS.Buffer)

  armarF210(wb.getWorksheet('F2.10')!, anio, deportistas, trim)
  armarAnexo3(wb.getWorksheet('anexo3')!, anio, deportistas, resultados, idsMedallas, trim)
  armarAnexo4(wb.getWorksheet('anexo4')!, anio, deportistas, trim)

  const ab = await wb.xlsx.writeBuffer()
  return Buffer.from(ab as ArrayBuffer)
}

// ============================================================
// F2.10 — deportistas por categoría y disciplina, por trimestre
// ============================================================
function armarF210(ws: ExcelJS.Worksheet, anio: number, deportistas: DeportistaAnexo[], trimestre: number) {
  const [mesIni, mesFin] = mesesDe(trimestre)
  ws.getCell('A3').value = `PERÍODO : ${MESES_ES[mesIni - 1]} - ${MESES_ES[mesFin - 1]} ${anio}`

  // limpiar los valores viejos de la zona de datos (valores y fórmulas de fila;
  // el total de fila se reescribe después solo en las filas del CAR Cusco, igual
  // que la plantilla oficial donde las demás filas muestran el total vacío)
  for (let r = 9; r <= 37; r++) {
    for (let c = 4; c <= 23; c++) {
      const cell = ws.getCell(r, c)
      const v = cell.value
      if (v !== null && v !== undefined) cell.value = null
    }
  }
  // limpiar también fórmulas y valores de los bloques que NO se piden
  // (si quedaran fórmulas de la plantilla, los otros trimestres mostrarían 0)
  if (trimestre) {
    for (let t = 1; t <= 4; t++) {
      if (t === trimestre) continue
      for (let r = 9; r <= 38; r++) {
        for (let c = 4 + (t - 1) * 5; c <= 8 + (t - 1) * 5; c++) ws.getCell(r, c).value = null
      }
    }
  }
  // totales por columna de la fila 38 (incluye T38 que venía con un valor suelto)
  const letra = (c: number) => ws.getColumn(c).letter
  for (let c = 4; c <= 23; c++) {
    const bloque = Math.floor((c - 4) / 5) + 1
    if (trimestre && bloque !== trimestre) continue
    ws.getCell(38, c).value = { formula: `SUM(${letra(c)}9:${letra(c)}37)` }
  }

  // deportistas que cuentan: activos y no retirados; presentes en cada trimestre si
  // ya habían ingresado al CAR al terminar ESE trimestre (sin ingreso registrado: todo el año);
  // así el año completo muestra en cada bloque solo quienes estaban en ese trimestre
  const elegibles = deportistas.filter((d) => d.activo && !d.retirado)
  // filas del CAR Cusco según el deporte: 13 = Atletismo, 14 = Para Atletismo
  const filaDe = (deporte: string) => (deporte.toUpperCase().includes('PARA') ? 14 : 13)
  for (let t = 1; t <= 4; t++) {
    if (trimestre && t !== trimestre) continue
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
    const colBase = 4 + (t - 1) * 5 // D=4, I=9, N=14, S=19
    // total de fila solo en las filas del CAR Cusco (como la plantilla: las demás filas
    // del formato pertenecen a otros CARs que la aplicación no gestiona y quedan vacías)
    const l1 = ws.getColumn(colBase).letter
    const l2 = ws.getColumn(colBase + 3).letter
    for (const f of [13, 14]) {
      ws.getCell(f, colBase + 4).value = { formula: `SUM(${l1}${f}:${l2}${f})` }
    }
    for (const f of [13, 14]) {
      const arr = cuenta.get(f) ?? [0, 0, 0]
      ws.getCell(f, colBase).value = arr[0] || null      // DECAN
      ws.getCell(f, colBase + 1).value = arr[1] || null  // DC
      ws.getCell(f, colBase + 2).value = arr[2] || null  // DP
      // DA (colBase + 3) queda vacío: la base de datos no registra ese nivel
    }
  }
}

// ============================================================
// anexo3 — medallas por deportista y evento, por mes (O/P/B);
//          lista TODOS los deportistas considerados y secciones por CAR
// ============================================================

// columnas de los 12 meses: K=ENE … AR=DIC (cada mes ocupa 3 columnas O/P/B)
const MESES_COLS = [11, 14, 17, 20, 23, 26, 29, 32, 35, 38, 41, 44]

// totales de una fila del anexo 3: oro (G), plata (H), bronce (I) y suma (J)
function totalesAnexo3(ws: ExcelJS.Worksheet, fila: number) {
  const letra = (c: number) => ws.getColumn(c).letter
  ws.getCell(fila, 7).value = { formula: `SUM(${MESES_COLS.map((c) => letra(c) + fila).join(',')})` }
  ws.getCell(fila, 8).value = { formula: `SUM(${MESES_COLS.map((c) => letra(c + 1) + fila).join(',')})` }
  ws.getCell(fila, 9).value = { formula: `SUM(${MESES_COLS.map((c) => letra(c + 2) + fila).join(',')})` }
  ws.getCell(fila, 10).value = { formula: `SUM(G${fila}:I${fila})` }
}

function armarAnexo3(
  ws: ExcelJS.Worksheet,
  anio: number,
  deportistas: DeportistaAnexo[],
  resultados: ResultadoAnexo[],
  idsMedallas?: number[],
  trimestre = 0,
) {
  const PRIMERA = 9
  // la fila 8 es la sección «Arequipa» (primer CAR del formato, sin deportistas);
  // de la fila 9 en adelante: Cusco (los deportistas de la aplicación) y el resto
  // de CARs oficiales como filas de sección sin datos, igual que la plantilla
  const CARS = ['Cusco', 'Junín', 'Loreto', 'VIDENA']
  const [mesIni, mesFin] = mesesDe(trimestre)
  ws.getCell('A3').value = `PERÍODO: ${MESES_ES[mesIni - 1]} - ${MESES_ES[mesFin - 1]} ${anio}`
  ws.getCell('B8').value = 'Arequipa' // fila de sección del primer CAR (encabezado)

  // estilos modelo capturados ANTES de limpiar la zona de datos
  const est12 = capturarFila(ws, 12, 1, 46)   // fila de evento (bordes completos)
  const est59 = capturarFila(ws, 59, 1, 46)   // fila TOTAL
  const est60 = capturarFila(ws, 60, 1, 46)   // pie «Fuente»
  const est61 = capturarFila(ws, 61, 1, 46)   // pie «Elaboración»
  const val60 = ws.getCell('A60').value
  const val61 = ws.getCell('A61').value

  // deshacer todos los merges de la zona de datos (grupos de deportistas y TOTAL)
  for (const rango of [...ws.model.merges]) {
    const top = parseInt(rango.split(':')[0].replace(/[A-Z]/g, ''), 10)
    if (top >= PRIMERA) ws.unMergeCells(rango)
  }
  // limpiar valores, estilos y alturas de la zona antigua
  for (let r = PRIMERA; r <= Math.max(ws.rowCount, 61); r++) {
    const row = ws.getRow(r)
    row.eachCell({ includeEmpty: true }, (c) => {
      c.value = null
      c.style = {}
    })
    ;(row as unknown as { height?: number }).height = undefined
  }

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

  let fila = PRIMERA
  let numero = 0
  for (const car of CARS) {
    const delCar = car === 'Cusco' ? grupos : []
    // CAR sin deportistas: solo la fila de sección con su nombre
    if (!delCar.length) {
      aplicarFila(ws, fila, 1, 46, est12)
      ws.getCell(fila, 2).value = car
      ws.getRow(fila).height = 18
      fila += 1
      continue
    }
    for (const g of delCar) {
      const dep = g.dep
      numero += 1
      const primera = fila
      for (const ev of g.eventos) {
        aplicarFila(ws, fila, 1, 46, est12)
        ws.getCell(fila, 1).value = numero
        ws.getCell(fila, 2).value = car
        ws.getCell(fila, 3).value = nombreBonito(`${dep.nombres} ${dep.apellidoPaterno} ${dep.apellidoMaterno}`)
        // tipo evento: 1 = Nacional, 2 = Internacional
        ws.getCell(fila, 4).value = (ev.nivel ?? '').toUpperCase().includes('INTERNACIONAL') ? 2 : 1
        // denominación: evento / sede / prueba en líneas separadas
        const lineas = [String(ev.competencia ?? '').trim()]
        if (ev.sede && String(ev.sede).trim()) lineas.push(String(ev.sede).trim())
        if (ev.prueba && String(ev.prueba).trim()) lineas.push(String(ev.prueba).trim())
        ws.getCell(fila, 5).value = lineas.join('\n')
        ws.getCell(fila, 6).value = deporteBonito(dep.deporte)
        // totales de la fila (oro, plata, bronce y suma) sobre los 12 meses
        totalesAnexo3(ws, fila)
        // marca de la medalla en el mes del resultado: 1 = oro, 2 = plata, 3 = bronce
        const f = aFecha(ev.fecha)
        if (f) {
          const mes = f.getUTCMonth() + 1
          const colMes = 11 + (mes - 1) * 3 // K=ENE, N=FEB, …
          ws.getCell(fila, colMes + (ev.puesto === 1 ? 0 : ev.puesto === 2 ? 1 : 2)).value = 1
        }
        // altura según el contenido (los combinados no crecen solos)
        const filasNombre = Math.ceil((dep.nombres + dep.apellidoPaterno + dep.apellidoMaterno).length / 20)
        const filasEvento = lineas.length
        ws.getRow(fila).height = Math.max(filasNombre, filasEvento, 1) * 14.25
        fila += 1
      }
      // deportista sin medallas en el periodo: una fila con Nº, CAR, nombre y
      // disciplina (sin tipo evento ni denominación), con totales en blanco
      if (!g.eventos.length) {
        aplicarFila(ws, fila, 1, 46, est12)
        ws.getCell(fila, 1).value = numero
        ws.getCell(fila, 2).value = car
        ws.getCell(fila, 3).value = nombreBonito(`${dep.nombres} ${dep.apellidoPaterno} ${dep.apellidoMaterno}`)
        ws.getCell(fila, 6).value = deporteBonito(dep.deporte)
        totalesAnexo3(ws, fila)
        ws.getRow(fila).height = 18
        fila += 1
      }
      // el encabezado del grupo (Nº, CAR y nombre) se combina a lo largo de sus eventos;
      // los estilos de las esclavas ya quedaron aplicados, por eso se combina sin estilo
      if (fila - 1 > primera) {
        for (const col of ['A', 'B', 'C']) {
          ws.mergeCellsWithoutStyle(`${col}${primera}:${col}${fila - 1}`)
        }
      }
    }
  }

  // fila TOTAL con sumas de la zona real; con trimestre elegido solo se suman
  // las columnas G..J y los meses del trimestre (los demás quedan en blanco)
  const ultima = Math.max(fila - 1, PRIMERA)
  const ft = fila
  aplicarFila(ws, ft, 1, 46, est59)
  ws.getCell(ft, 1).value = 'TOTAL'
  ws.mergeCellsWithoutStyle(`A${ft}:F${ft}`)
  for (let c = 7; c <= 46; c++) {
    if (trimestre && c >= 11) {
      const mesCol = Math.floor((c - 11) / 3) + 1 // K=11 → ENE(1)
      if (mesCol < mesIni || mesCol > mesFin) continue
    }
    const l = ws.getColumn(c).letter
    ws.getCell(ft, c).value = { formula: `SUM(${l}${PRIMERA}:${l}${ultima})` }
  }
  ws.getRow(ft).height = 18
  // pies del anexo (Fuente y Elaboración)
  aplicarFila(ws, ft + 1, 1, 46, est60)
  ws.getCell(ft + 1, 1).value = val60
  aplicarFila(ws, ft + 2, 1, 46, est61)
  ws.getCell(ft + 2, 1).value = val61
}

// ============================================================
// anexo4 — nómina de deportistas del programa CAR del año
// ============================================================
function armarAnexo4(ws: ExcelJS.Worksheet, anio: number, deportistas: DeportistaAnexo[], trimestre = 0) {
  const PRIMERA = 8
  ws.getCell('A2').value = `NÓMINA DE DEPORTISTAS DEL PROGRAMA DE CENTRO DE ALTO RENDIMIENTO (CAR), ${anio}`
  if (trimestre) {
    // fecha de corte: último mes del trimestre elegido
    const mesCorte = MESES_ES[3 * trimestre - 1]
    ws.getCell('A4').value = `Fecha: ${mesCorte.charAt(0)}${mesCorte.slice(1).toLowerCase()} del ${anio}`
  } else {
    const hoy = new Date()
    const mesHoy = MESES_ES[hoy.getUTCMonth()]
    ws.getCell('A4').value = `Fecha: ${mesHoy.charAt(0)}${mesHoy.slice(1).toLowerCase()} del ${hoy.getUTCFullYear()}`
  }

  const est8 = capturarFila(ws, 8, 1, 13)
  for (let r = PRIMERA; r <= Math.max(ws.rowCount, 26); r++) {
    const row = ws.getRow(r)
    row.eachCell({ includeEmpty: true }, (c) => {
      c.value = null
      c.style = {}
    })
    ;(row as unknown as { height?: number }).height = undefined
  }

  // nómina del periodo: activos y no retirados que ya estaban en el CAR al cierre
  // (año completo o fin del trimestre elegido; sin ingreso registrado: presente)
  const finPeriodo = finDe(anio, trimestre)
  const lista = deportistas
    .filter((d) => {
      if (!d.activo || d.retirado) return false
      const fi = aFecha(d.fechaIngreso)
      return !fi || fi < finPeriodo
    })
    .sort((a, b) =>
      (a.apellidoPaterno + a.apellidoMaterno + a.nombres).localeCompare(b.apellidoPaterno + b.apellidoMaterno + b.nombres),
    )

  lista.forEach((d, i) => {
    const fila = PRIMERA + i
    aplicarFila(ws, fila, 1, 13, est8)
    ws.getCell(fila, 1).value = i + 1
    ws.getCell(fila, 2).value = 'CUSCO'
    ws.getCell(fila, 3).value = String(d.apellidoPaterno).toUpperCase()
    ws.getCell(fila, 4).value = String(d.apellidoMaterno).toUpperCase()
    ws.getCell(fila, 5).value = String(d.nombres).toUpperCase()
    const dni = String(d.dni ?? '').trim()
    ws.getCell(fila, 6).value = /^\d+$/.test(dni) ? Number(dni) : dni
    ws.getCell(fila, 7).value = String(d.sexo).toUpperCase()
    // edad al cierre del periodo: 31 de diciembre (año) o último día del trimestre
    const fnac = aFecha(d.fechaNacimiento)
    if (fnac) {
      const corte = new Date(Date.UTC(anio, trimestre ? 3 * trimestre : 12, 0)) // último día incluido
      let edad = corte.getUTCFullYear() - fnac.getUTCFullYear()
      const dm = corte.getUTCMonth() - fnac.getUTCMonth()
      if (dm < 0 || (dm === 0 && corte.getUTCDate() < fnac.getUTCDate())) edad -= 1
      ws.getCell(fila, 8).value = Math.max(edad, 0)
    } else {
      ws.getCell(fila, 8).value = null
    }
    ws.getCell(fila, 9).value = String(d.deporte).toUpperCase()
    const fi = aFecha(d.fechaIngreso)
    ws.getCell(fila, 10).value = fi ?? ''
    // permanencia: 1 = nuevo (ingresó dentro del año), 2 = continúa
    const nuevo = fi && fi.getUTCFullYear() === anio
    ws.getCell(fila, 11).value = nuevo ? 1 : 2
    ws.getCell(fila, 12).value = d.nivelTecnico
    ws.getCell(fila, 13).value = d.nivelTecnico
  })
}
