// ============================================================================
// ANEXOS ESTADÍSTICOS CAR — Excel oficial con las hojas F2.10, anexo3 y anexo4.
// Llena la PLANTILLA OFICIAL (templates/ANEXOS ESTADISTICOS CAR.xlsx)
// preservando diseño, celdas combinadas, bordes y configuración de página:
//   · F2.10  — deportistas por categoría (DECAN/DC/DP/DA) y disciplina, por trimestre.
//   · anexo3 — medallas por deportista y evento, desglosadas por mes (O/P/B).
//   · anexo4 — nómina de deportistas del programa CAR del año.
// Reglas de datos:
//   · F2.10 y anexo4 solo consideran deportistas ACTIVOS y no retirados.
//   · anexo3 suma las medallas de los deportistas activos (o los que el
//     administrador considere vía idsMedallas, igual que ANÁLISIS).
//   · F2.10 cuenta un deportista en el trimestre en que ya estaba ingresado
//     al CAR (fechaIngreso <= fin del trimestre; sin ingreso registrado se
//     considera presente todo el año).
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
const deporteBonito = (d: string) =>
  d.toLowerCase().replace(/\b[a-záéíóúñ]/g, (ch) => ch.toUpperCase()).replace(/\s+/g, ' ').trim()

const nivelCol: Record<string, number> = { DECAN: 0, DC: 1, DP: 2 }

export async function exportAnexos(
  anio: number,
  deportistas: DeportistaAnexo[],
  resultados: ResultadoAnexo[],
  idsMedallas?: number[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(fs.readFileSync(plantilla('ANEXOS ESTADISTICOS CAR.xlsx')) as unknown as ExcelJS.Buffer)

  armarF210(wb.getWorksheet('F2.10')!, anio, deportistas)
  armarAnexo3(wb.getWorksheet('anexo3')!, anio, deportistas, resultados, idsMedallas)
  armarAnexo4(wb.getWorksheet('anexo4')!, anio, deportistas)

  const ab = await wb.xlsx.writeBuffer()
  return Buffer.from(ab as ArrayBuffer)
}

// ============================================================
// F2.10 — deportistas por categoría y disciplina, por trimestre
// ============================================================
function armarF210(ws: ExcelJS.Worksheet, anio: number, deportistas: DeportistaAnexo[]) {
  ws.getCell('A3').value = `PERÍODO : ENERO - DICIEMBRE ${anio}`

  // limpiar los valores viejos de la zona de datos (se conservan las fórmulas y los estilos)
  for (let r = 9; r <= 37; r++) {
    for (let c = 4; c <= 23; c++) {
      const cell = ws.getCell(r, c)
      const v = cell.value
      if (v !== null && v !== undefined && !(typeof v === 'object' && (v as ExcelJS.CellFormulaValue).formula)) {
        cell.value = null
      }
    }
    // total por trimestre de cada fila (uniforme: D..G, I..L, N..Q, S..V)
    ws.getCell(r, 8).value = { formula: `SUM(D${r}:G${r})` }
    ws.getCell(r, 13).value = { formula: `SUM(I${r}:L${r})` }
    ws.getCell(r, 18).value = { formula: `SUM(N${r}:Q${r})` }
    ws.getCell(r, 23).value = { formula: `SUM(S${r}:V${r})` }
  }
  // totales por columna de la fila 38 (incluye T38 que venía con un valor suelto)
  const letra = (c: number) => ws.getColumn(c).letter
  for (let c = 4; c <= 23; c++) {
    ws.getCell(38, c).value = { formula: `SUM(${letra(c)}9:${letra(c)}37)` }
  }

  // deportistas que cuentan: activos y no retirados; presentes en el trimestre si
  // ya habían ingresado al CAR al terminar el trimestre (sin ingreso registrado: todo el año)
  const elegibles = deportistas.filter((d) => d.activo && !d.retirado)
  // filas del CAR Cusco según el deporte: 13 = Atletismo, 14 = Para Atletismo
  const filaDe = (deporte: string) => (deporte.toUpperCase().includes('PARA') ? 14 : 13)
  for (let t = 1; t <= 4; t++) {
    const finTrimestre = new Date(Date.UTC(anio, 3 * t, 1)) // exclusivo
    const presentes = elegibles.filter((d) => {
      const fi = aFecha(d.fechaIngreso)
      return !fi || fi < finTrimestre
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
// anexo3 — medallas por deportista y evento, por mes (O/P/B)
// ============================================================
function armarAnexo3(
  ws: ExcelJS.Worksheet,
  anio: number,
  deportistas: DeportistaAnexo[],
  resultados: ResultadoAnexo[],
  idsMedallas?: number[],
) {
  const PRIMERA = 9
  ws.getCell('A3').value = `PERÍODO: ENERO - DICIEMBRE ${anio}`
  ws.getCell('B8').value = 'CUSCO' // única sección (CAR Cusco)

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

  // medallas del año: resultados con puesto 1 (oro), 2 (plata) o 3 (bronce) de los
  // deportistas considerados (activos por defecto, o la lista del administrador)
  const considerados = new Set<number>(idsMedallas ?? deportistas.filter((d) => d.activo && !d.retirado).map((d) => d.id))
  const porDep = new Map<number, ResultadoAnexo[]>()
  resultados.forEach((res) => {
    if (res.puesto !== 1 && res.puesto !== 2 && res.puesto !== 3) return
    if (!considerados.has(res.deportistaId)) return
    const lista = porDep.get(res.deportistaId) ?? []
    lista.push(res)
    porDep.set(res.deportistaId, lista)
  })

  // grupos de deportistas ordenados por apellidos; eventos por fecha ascendente
  const grupos = [...porDep.keys()]
    .map((id) => ({ dep: resultados.find((r) => r.deportistaId === id)?.dep, eventos: (porDep.get(id) ?? []).sort((a, b) => aFecha(a.fecha)!.getTime() - aFecha(b.fecha)!.getTime()) }))
    .filter((g) => !!g.dep)
    .sort((a, b) => {
      const da = a.dep as DeportistaAnexo, db = b.dep as DeportistaAnexo
      return (da.apellidoPaterno + da.apellidoMaterno + da.nombres).localeCompare(db.apellidoPaterno + db.apellidoMaterno + db.nombres)
    })

  let fila = PRIMERA
  let numero = 0
  for (const g of grupos) {
    const dep = g.dep as DeportistaAnexo
    numero += 1
    const primera = fila
    for (const ev of g.eventos) {
      aplicarFila(ws, fila, 1, 46, est12)
      ws.getCell(fila, 1).value = numero
      ws.getCell(fila, 2).value = 'CUSCO'
      ws.getCell(fila, 3).value = `${dep.nombres} ${dep.apellidoPaterno} ${dep.apellidoMaterno}`.replace(/\s+/g, ' ').trim()
      // tipo evento: 1 = Nacional, 2 = Internacional
      ws.getCell(fila, 4).value = (ev.nivel ?? '').toUpperCase().includes('INTERNACIONAL') ? 2 : 1
      // denominación: evento / sede / prueba en líneas separadas
      const lineas = [String(ev.competencia ?? '').trim()]
      if (ev.sede && String(ev.sede).trim()) lineas.push(String(ev.sede).trim())
      if (ev.prueba && String(ev.prueba).trim()) lineas.push(String(ev.prueba).trim())
      ws.getCell(fila, 5).value = lineas.join('\n')
      ws.getCell(fila, 6).value = deporteBonito(dep.deporte)
      // totales de la fila (oro, plata, bronce y suma)
      ws.getCell(fila, 7).value = { formula: `SUM(K${fila},N${fila},Q${fila},T${fila},W${fila},Z${fila})` }
      ws.getCell(fila, 8).value = { formula: `SUM(L${fila},O${fila},R${fila},U${fila},X${fila},AA${fila})` }
      ws.getCell(fila, 9).value = { formula: `SUM(M${fila},P${fila},S${fila},V${fila},Y${fila},AB${fila})` }
      ws.getCell(fila, 10).value = { formula: `SUM(G${fila}:I${fila})` }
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
    // el encabezado del grupo (Nº, CAR y nombre) se combina a lo largo de sus eventos;
    // los estilos de las esclavas ya quedaron aplicados, por eso se combina sin estilo
    if (fila - 1 > primera) {
      for (const col of ['A', 'B', 'C']) {
        ws.mergeCellsWithoutStyle(`${col}${primera}:${col}${fila - 1}`)
      }
    }
  }

  // fila TOTAL con sumas de la zona real
  const ultima = Math.max(fila - 1, PRIMERA)
  const ft = fila
  aplicarFila(ws, ft, 1, 46, est59)
  ws.getCell(ft, 1).value = 'TOTAL'
  ws.mergeCellsWithoutStyle(`A${ft}:F${ft}`)
  for (let c = 7; c <= 46; c++) {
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
function armarAnexo4(ws: ExcelJS.Worksheet, anio: number, deportistas: DeportistaAnexo[]) {
  const PRIMERA = 8
  ws.getCell('A2').value = `NÓMINA DE DEPORTISTAS DEL PROGRAMA DE CENTRO DE ALTO RENDIMIENTO (CAR), ${anio}`
  const hoy = new Date()
  const mesHoy = MESES_ES[hoy.getUTCMonth()]
  ws.getCell('A4').value = `Fecha: ${mesHoy.charAt(0)}${mesHoy.slice(1).toLowerCase()} del ${hoy.getUTCFullYear()}`

  const est8 = capturarFila(ws, 8, 1, 13)
  for (let r = PRIMERA; r <= Math.max(ws.rowCount, 26); r++) {
    const row = ws.getRow(r)
    row.eachCell({ includeEmpty: true }, (c) => {
      c.value = null
      c.style = {}
    })
    ;(row as unknown as { height?: number }).height = undefined
  }

  // nómina del año: activos y no retirados que ya estaban en el CAR al cierre del
  // año (mismo criterio de presencia que la F2.10; sin ingreso registrado: presente)
  const finAnio = new Date(Date.UTC(anio + 1, 0, 1))
  const lista = deportistas
    .filter((d) => {
      if (!d.activo || d.retirado) return false
      const fi = aFecha(d.fechaIngreso)
      return !fi || fi < finAnio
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
    // edad al 31 de diciembre del año de la nómina
    const fnac = aFecha(d.fechaNacimiento)
    ws.getCell(fila, 8).value = fnac ? anio - fnac.getUTCFullYear() : null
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
