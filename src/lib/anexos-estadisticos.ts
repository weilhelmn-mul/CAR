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
// Toda la LÓGICA DE DATOS vive en `anexos-datos.ts`, compartida con la vista
// previa de la APP (/api/anexos/preview): lo que se ve es lo que se genera.
// Aquí solo queda el volcado al libro Excel (estilos, merges y fórmulas).
// ============================================================================
import ExcelJS from 'exceljs'
import path from 'path'
import fs from 'fs'
import { MESES_ES } from './periodos'
import {
  datosF210, datosAnexo3, datosAnexo4, FILAS_F210,
  type DeportistaAnexo, type ResultadoAnexo, type DatosF210, type DatosAnexo3, type DatosAnexo4,
} from './anexos-datos'

export type { DeportistaAnexo, ResultadoAnexo }

const plantilla = (nombre: string) => path.join(process.cwd(), 'templates', nombre)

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

  const d210 = datosF210(anio, deportistas, trim)
  const d3 = datosAnexo3(anio, deportistas, resultados, idsMedallas, trim)
  const d4 = datosAnexo4(anio, deportistas, trim)

  armarF210(wb.getWorksheet('F2.10')!, trim, d210)
  armarAnexo3(wb.getWorksheet('anexo3')!, trim, d3)
  armarAnexo4(wb.getWorksheet('anexo4')!, trim, d4)

  const ab = await wb.xlsx.writeBuffer()
  return Buffer.from(ab as ArrayBuffer)
}

// ============================================================
// F2.10 — deportistas por categoría y disciplina, por trimestre
// ============================================================
function armarF210(ws: ExcelJS.Worksheet, trimestre: number, datos: DatosF210) {
  ws.getCell('A3').value = `PERÍODO : ${datos.periodo}`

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
  // totales por columna de la fila 38 (incluye T38 que venía con un valor suelto):
  // TODAS las columnas del rango llevan fórmula, incluida DA
  const letra = (c: number) => ws.getColumn(c).letter
  for (const clave of Object.keys(datos.totalFila)) {
    const c = Number(clave)
    ws.getCell(38, c).value = { formula: `SUM(${letra(c)}9:${letra(c)}37)` }
  }

  // valores de las filas del CAR Cusco (13 = Atletismo, 14 = Para Atletismo):
  // solo el bloque de columnas del trimestre (o de los 4 con año completo)
  for (const bloque of datos.bloques) {
    const colBase = 4 + (bloque.trimestre - 1) * 5 // D=4, I=9, N=14, S=19
    // total de fila solo en las filas del CAR Cusco (como la plantilla: las demás filas
    // del formato pertenecen a otros CARs que la aplicación no gestiona y quedan vacías)
    const l1 = ws.getColumn(colBase).letter
    const l2 = ws.getColumn(colBase + 3).letter
    for (const f of [13, 14]) {
      ws.getCell(f, colBase + 4).value = { formula: `SUM(${l1}${f}:${l2}${f})` }
    }
    for (const f of [13, 14]) {
      const cel = bloque.celdas[f]
      if (!cel) continue
      ws.getCell(f, colBase).value = cel.decan      // DECAN
      ws.getCell(f, colBase + 1).value = cel.dc     // DC
      ws.getCell(f, colBase + 2).value = cel.dp     // DP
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

function armarAnexo3(ws: ExcelJS.Worksheet, trimestre: number, datos: DatosAnexo3) {
  const PRIMERA = 9
  const [mesIni, mesFin] = datos.mesesVisibles
  ws.getCell('A3').value = `PERÍODO: ${datos.periodo}`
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

  let fila = PRIMERA
  for (const f of datos.filas) {
    if (f.tipo === 'seccion') {
      // CAR sin deportistas: solo la fila de sección con su nombre
      aplicarFila(ws, fila, 1, 46, est12)
      ws.getCell(fila, 2).value = f.car
      ws.getRow(fila).height = 18
      fila += 1
      continue
    }
    const dep = f
    const primera = fila
    for (const ev of dep.eventos) {
      aplicarFila(ws, fila, 1, 46, est12)
      ws.getCell(fila, 1).value = dep.numero
      ws.getCell(fila, 2).value = dep.car
      ws.getCell(fila, 3).value = dep.nombre
      // tipo evento: 1 = Nacional, 2 = Internacional
      ws.getCell(fila, 4).value = ev.tipoEvento
      // denominación: evento / sede / prueba en líneas separadas
      ws.getCell(fila, 5).value = ev.denominacion
      ws.getCell(fila, 6).value = dep.disciplina
      // totales de la fila (oro, plata, bronce y suma) sobre los 12 meses
      totalesAnexo3(ws, fila)
      // marca de la medalla en el mes del resultado: 1 = oro, 2 = plata, 3 = bronce
      const colMes = 11 + (ev.mes - 1) * 3 // K=ENE, N=FEB, …
      ws.getCell(fila, colMes + (ev.puesto === 1 ? 0 : ev.puesto === 2 ? 1 : 2)).value = 1
      // altura según el contenido (los combinados no crecen solos)
      const filasNombre = Math.ceil((dep.nombre.replace(/\s/g, '')).length / 20)
      const filasEvento = ev.denominacion.split('\n').length
      ws.getRow(fila).height = Math.max(filasNombre, filasEvento, 1) * 14.25
      fila += 1
    }
    // deportista sin medallas en el periodo: una fila con Nº, CAR, nombre y
    // disciplina (sin tipo evento ni denominación), con totales en blanco
    if (!dep.eventos.length) {
      aplicarFila(ws, fila, 1, 46, est12)
      ws.getCell(fila, 1).value = dep.numero
      ws.getCell(fila, 2).value = dep.car
      ws.getCell(fila, 3).value = dep.nombre
      ws.getCell(fila, 6).value = dep.disciplina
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
function armarAnexo4(ws: ExcelJS.Worksheet, trimestre: number, datos: DatosAnexo4) {
  const PRIMERA = 8
  ws.getCell('A2').value = datos.titulo
  ws.getCell('A4').value = datos.fecha

  const est8 = capturarFila(ws, 8, 1, 13)
  for (let r = PRIMERA; r <= Math.max(ws.rowCount, 26); r++) {
    const row = ws.getRow(r)
    row.eachCell({ includeEmpty: true }, (c) => {
      c.value = null
      c.style = {}
    })
    ;(row as unknown as { height?: number }).height = undefined
  }

  datos.lista.forEach((d, i) => {
    const fila = PRIMERA + i
    aplicarFila(ws, fila, 1, 13, est8)
    ws.getCell(fila, 1).value = d.n
    ws.getCell(fila, 2).value = d.car
    ws.getCell(fila, 3).value = d.paterno
    ws.getCell(fila, 4).value = d.materno
    ws.getCell(fila, 5).value = d.nombres
    ws.getCell(fila, 6).value = /^\d+$/.test(d.dni) ? Number(d.dni) : d.dni
    ws.getCell(fila, 7).value = d.sexo
    ws.getCell(fila, 8).value = d.edad
    ws.getCell(fila, 9).value = d.disciplina
    ws.getCell(fila, 10).value = d.ingreso ?? ''
    ws.getCell(fila, 11).value = d.permanencia
    ws.getCell(fila, 12).value = d.nivelInicial
    ws.getCell(fila, 13).value = d.nivelTermino
  })
}
