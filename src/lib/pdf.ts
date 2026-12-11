// Conversión XLSX → PDF con dos motores:
//   1) LibreOffice (soffice) — disponible localmente y en Cloud Run (Dockerfile);
//      máxima fidelidad con la plantilla oficial.
//   2) Renderizador nativo en JavaScript (pdf-lib + exceljs) — funciona en
//      funciones serverless como Vercel, donde no hay binarios de LibreOffice.
// Selección automática: si existe soffice se usa LibreOffice; si no, el motor JS.
// La variable PDF_MOTOR=js|libreoffice fuerza uno explícitamente.
import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import ExcelJS from 'exceljs'
import { PDFDocument, StandardFonts, rgb, type Color, type PDFFont, type PDFPage } from 'pdf-lib'

let cadena: Promise<unknown> = Promise.resolve()

export async function xlsxAPdf(xlsx: Buffer, nombreBase: string): Promise<Buffer> {
  const tarea = cadena.then(() => convertir(xlsx, nombreBase))
  cadena = tarea.catch(() => null)
  return tarea
}

async function convertir(xlsx: Buffer, nombreBase: string): Promise<Buffer> {
  const motor = (process.env.PDF_MOTOR ?? '').toLowerCase()
  if (motor === 'js') return renderizarPdf(xlsx)
  if (motor !== 'libreoffice' && (await sofficeDisponible())) return convertirLibre(xlsx, nombreBase)
  return renderizarPdf(xlsx)
}

// ---------------------------------------------------------------------------
// Motor LibreOffice (local / Cloud Run)
// ---------------------------------------------------------------------------
let haySoffice: Promise<boolean> | null = null

function sofficeDisponible(): Promise<boolean> {
  haySoffice ??= new Promise<boolean>((res) => {
    execFile('soffice', ['--version'], { timeout: 20000 }, (err) => res(!err))
  })
  return haySoffice
}

async function convertirLibre(xlsx: Buffer, nombreBase: string): Promise<Buffer> {
  if (!(await sofficeDisponible())) return renderizarPdf(xlsx)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-'))
  const base = nombreBase.replace(/[^\w\-. ]+/g, '_')
  const entrada = path.join(dir, `${base}.xlsx`)
  fs.writeFileSync(entrada, xlsx)
  try {
    await new Promise<void>((res, rej) => {
      execFile('soffice', ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', dir, entrada], { timeout: 120000 }, (err) => (err ? rej(err) : res()))
    })
    return fs.readFileSync(path.join(dir, `${base}.pdf`))
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* noop */ }
  }
}

// ---------------------------------------------------------------------------
// Motor JavaScript: dibuja el libro de ExcelJS en un PDF con pdf-lib.
// Respeta celdas combinadas, anchos de columna, alturas de fila, rellenos,
// bordes, colores de letra, negritas y tamaños; envuelve texto largo y parte
// páginas automáticamente. Ideal para serverless (sin binarios).
// ---------------------------------------------------------------------------
const MARGEN = 24
const A4 = { ancho: 595.28, alto: 841.89 }
const LINEA = 1.22 // interlineado relativo al tamaño de letra
const MAX_PAGINAS = 40

type Rango = { r1: number; c1: number; r2: number; c2: number }

/** reemplaza glifos fuera de WinAnsi (fuentes estándar de pdf-lib) por equivalentes seguros */
function sanear(t: string): string {
  const mapa: Record<string, string> = {
    '✓': '*', '✔': '*', '☑': '*', '✗': 'x', '✘': 'x', '★': '*', '☆': '*', '●': '*', '○': '*',
    '→': '->', '←': '<-', '↑': '^', '↓': 'v', '≥': '>=', '≤': '<=', '≠': '!=', '≈': '~', '⇒': '=>',
    '…': '...', '–': '-', '\u00A0': ' ',
  }
  let s = ''
  for (const ch of t) {
    if (mapa[ch] !== undefined) { s += mapa[ch]; continue }
    const c = ch.codePointAt(0) ?? 0
    // latín básico + latín-1: acentos españoles, °, ×, ÷, ¿, ¡, •, comillas tipográficas, guiones
    if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255)) s += ch
    else if (ch === '•' || ch === '—' || ch === '‘' || ch === '’' || ch === '“' || ch === '”' || ch === '‚' || ch === '„') s += ch
    else if (c === 9) s += ' '
    else s += '?'
  }
  return s
}

function textoDeCelda(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Date) return `${String(v.getUTCDate()).padStart(2, '0')}/${String(v.getUTCMonth() + 1).padStart(2, '0')}/${v.getUTCFullYear()}`
  const o = v as unknown as Record<string, unknown>
  if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('')
  if (typeof o.text === 'string') return o.text // hipervínculo
  if (o.result !== undefined && o.result !== null) return textoDeCelda(o.result as ExcelJS.CellValue) // fórmula
  if (o.error !== undefined) return ''
  return String(v)
}

function colorDe(argb: string | undefined, def: Color) {
  if (!argb || argb.length < 6) return def
  const hex = argb.slice(-8)
  const r = parseInt(hex.slice(2, 4), 16) / 255
  const g = parseInt(hex.slice(4, 6), 16) / 255
  const b = parseInt(hex.slice(6, 8), 16) / 255
  return rgb(r, g, b)
}

function medir(s: string, f: PDFFont, tam: number): number {
  try { return f.widthOfTextAtSize(s, tam) } catch { return s.length * tam * 0.5 }
}

/** envuelve el texto al ancho dado respetando saltos de línea explícitos */
function partirLineas(t: string, ancho: number, f: PDFFont, tam: number): string[] {
  const res: string[] = []
  for (const bloque of t.split(/\r?\n/)) {
    if (bloque === '') { res.push(''); continue }
    const palabras = bloque.split(/ +/)
    let actual = ''
    for (const p of palabras) {
      const cand = actual ? `${actual} ${p}` : p
      if (medir(cand, f, tam) <= ancho) { actual = cand; continue }
      if (actual) { res.push(actual); actual = '' }
      if (medir(p, f, tam) > ancho) {
        // palabra más ancha que la línea: cortar por caracteres
        let resto = p
        while (medir(resto, f, tam) > ancho) {
          let i = resto.length
          while (i > 1 && medir(resto.slice(0, i), f, tam) > ancho) i--
          res.push(resto.slice(0, i))
          resto = resto.slice(i)
        }
        actual = resto
      } else {
        actual = p
      }
    }
    res.push(actual)
  }
  return res
}

export async function renderizarPdf(xlsx: Buffer): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(xlsx as unknown as ArrayBuffer)

  const doc = await PDFDocument.create()
  doc.setProducer('Sistema de Gestión de Formatos AT — CAR Cusco')
  doc.setCreator('Sistema de Gestión de Formatos AT — CAR Cusco')
  const normal = await doc.embedFont(StandardFonts.Helvetica)
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold)
  const negro = rgb(0, 0, 0)

  for (const ws of wb.worksheets) {
    // alcance real del contenido: última fila/columna con valor, extendido por combinaciones
    let ultimaFila = 0
    let ultimaCol = 0
    ws.eachRow({ includeEmpty: false }, (fila, n) => {
      ultimaFila = Math.max(ultimaFila, n)
      fila.eachCell({ includeEmpty: false }, (_cell, c) => { ultimaCol = Math.max(ultimaCol, c) })
    })
    const nFilas = Math.max(ultimaFila, ws.rowCount)
    const nCols = Math.max(ultimaCol, ws.columnCount)
    if (nFilas === 0 || nCols === 0) continue

    // anchos de columna en pt (excel guarda "caracteres"; ≈ 7 px por carácter)
    const anchos: number[] = [0] // índices 1..nCols
    for (let c = 1; c <= nCols; c++) {
      const w = ws.getColumn(c).width ?? 8.43
      anchos[c] = (Math.round(w * 7) + 5) * 0.75
    }

    // celdas combinadas: rangos ancla y celdas cubiertas
    const anclas = new Map<string, Rango>()
    const cubiertas = new Set<string>()
    let maxFilaMerge = 0
    let maxColMerge = 0
    for (const ref of ((ws as unknown as { model?: { merges?: string[] } }).model?.merges ?? [])) {
      const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref)
      if (!m) continue
      const colDe = (s: string) => s.split('').reduce((a, ch) => a * 26 + (ch.charCodeAt(0) - 64), 0)
      const rango: Rango = { r1: Number(m[2]), c1: colDe(m[1]), r2: Number(m[4]), c2: colDe(m[3]) }
      anclas.set(`${rango.r1},${rango.c1}`, rango)
      maxFilaMerge = Math.max(maxFilaMerge, rango.r2)
      maxColMerge = Math.max(maxColMerge, rango.c2)
      for (let r = rango.r1; r <= rango.r2; r++) {
        for (let c = rango.c1; c <= rango.c2; c++) {
          if (r !== rango.r1 || c !== rango.c1) cubiertas.add(`${r},${c}`)
        }
      }
    }
    // recorte: filas y columnas con contenido real (valores, combinaciones,
    // o rellenos/bordes visibles en el caso de las columnas finales)
    const nF = Math.max(ultimaFila, maxFilaMerge)
    let nC = Math.max(ultimaCol, maxColMerge)
    exterior:
    for (let r = 1; r <= nF; r++) {
      for (let c = nC + 1; c <= nCols; c++) {
        const cell = ws.getRow(r).getCell(c)
        const fill = cell.fill as { pattern?: string; fgColor?: { argb?: string } } | undefined
        const bordes = cell.border as Record<string, { style?: string } | undefined> | undefined
        const conEstilo = (fill?.pattern === 'solid' && !!fill.fgColor?.argb) || !!(bordes && Object.values(bordes).some((b) => b?.style))
        if (conEstilo) { nC = nCols; break exterior }
      }
    }
    if (nF === 0 || nC === 0) continue
    const anchoTotal = anchos.slice(1, nC + 1).reduce((a, b) => a + b, 0)

    // desbordamiento como Excel: texto alineado a la izquierda se extiende sobre
    // celdas contiguas vacías (sin wrap) para no recortarlo
    const extensiones = new Map<string, number>() // 'r,c' -> columnas extra
    for (let r = 1; r <= nF; r++) {
      for (let c = 1; c <= nC; c++) {
        if (cubiertas.has(`${r},${c}`)) continue
        const cell = ws.getRow(r).getCell(c)
        if (!textoDeCelda(cell.value)) continue
        const align = cell.alignment?.horizontal ?? 'left'
        if (align !== 'left' || cell.alignment?.wrapText) continue
        let ext = 0
        for (let cc = c + 1; cc <= nC; cc++) {
          if (textoDeCelda(ws.getRow(r).getCell(cc).value)) break
          ext++
        }
        if (ext > 0) extensiones.set(`${r},${c}`, ext)
      }
    }

    // pasada 1: alturas base + crecimiento para texto envuelto
    const alturasBase: number[] = [0]
    for (let r = 1; r <= nFilas; r++) alturasBase[r] = ws.getRow(r).height ?? 15
    const extra = new Map<number, number>()
    const celdaAlto = (r: Rango) => {
      let s = 0
      for (let i = r.r1; i <= r.r2; i++) s += alturasBase[i] + (extra.get(i) ?? 0)
      return s
    }
    for (let r = 1; r <= nF; r++) {
      for (let c = 1; c <= nC; c++) {
        if (cubiertas.has(`${r},${c}`)) continue
        const cell = ws.getRow(r).getCell(c)
        const t = sanear(textoDeCelda(cell.value))
        if (!t) continue
        const rango = anclas.get(`${r},${c}`) ?? { r1: r, c1: c, r2: r, c2: c }
        const ext = extensiones.get(`${r},${c}`) ?? 0
        const anchoCelda = Math.max(
          anchos.slice(rango.c1, Math.min(rango.c2, nC) + 1).reduce((a, b) => a + b, 0)
          + anchos.slice(Math.min(rango.c2, nC) + 1, Math.min(rango.c2, nC) + 1 + ext).reduce((a, b) => a + b, 0)
          - 8, 12)
        const tam = cell.font?.size ?? 11
        const f = cell.font?.bold ? negrita : normal
        const lineas = partirLineas(t, anchoCelda, f, tam).length
        const necesario = lineas * tam * LINEA + 6
        const disponible = celdaAlto(rango)
        if (necesario > disponible) {
          const repartir = (necesario - disponible) / (rango.r2 - rango.r1 + 1)
          for (let rr = rango.r1; rr <= rango.r2; rr++) extra.set(rr, (extra.get(rr) ?? 0) + repartir)
        }
      }
    }
    const alturas: number[] = [0]
    for (let r = 1; r <= nFilas; r++) alturas[r] = alturasBase[r] + (extra.get(r) ?? 0)

    // orientación y escala para caber en la página (respeta la plantilla)
    const orientacion = ws.pageSetup?.orientation
    const apaisada = orientacion === 'landscape' ? true : orientacion === 'portrait' ? false : anchoTotal > A4.ancho - 2 * MARGEN
    const pagW = apaisada ? A4.alto : A4.ancho
    const pagH = apaisada ? A4.ancho : A4.alto
    const escala = Math.min(1, (pagW - 2 * MARGEN) / anchoTotal)
    const aw = anchos.map((a) => a * escala)
    const anchoTotalEsc = anchoTotal * escala
    const centrada = (ws.pageSetup as { horizontalCentered?: boolean } | undefined)?.horizontalCentered === true
    const x0 = centrada ? (pagW - anchoTotalEsc) / 2 : MARGEN
    const anchoSpan = (r: Rango) => aw.slice(r.c1, Math.min(r.c2, nC) + 1).reduce((a, b) => a + b, 0)
    const altoSpanEsc = (r: Rango) => {
      let s = 0
      for (let i = r.r1; i <= r.r2; i++) s += alturas[i] * escala
      return s
    }

    // pasada 2: dibujar con salto de página por fila
    let pag: PDFPage = doc.addPage([pagW, pagH])
    let y = pagH - MARGEN
    let paginas = 1
    for (let r = 1; r <= nF; r++) {
      const hFila = alturas[r] * escala
      if (process.env.PDF_DEBUG && r >= 18 && r <= 25) console.error(`[pdf] fila ${r} altura=${alturas[r]} y=${y.toFixed(1)} hFila=${hFila.toFixed(1)} fondo=${(y - hFila).toFixed(1)}`)
      if (y - hFila < MARGEN) {
        if (paginas >= MAX_PAGINAS) break
        pag = doc.addPage([pagW, pagH])
        paginas++
        y = pagH - MARGEN
      }
      const yFondo = y - hFila

      // rellenos y bordes de todas las celdas (incluidas las cubiertas por combinación)
      for (let c = 1; c <= nC; c++) {
        const cell = ws.getRow(r).getCell(c)
        const x = x0 + aw.slice(1, c).reduce((a, b) => a + b, 0)
        const w = aw[c]
        const fill = cell.fill as { pattern?: string; fgColor?: { argb?: string } } | undefined
        if (fill?.pattern === 'solid' && fill.fgColor?.argb) {
          pag.drawRectangle({ x, y: yFondo, width: w, height: hFila, color: colorDe(fill.fgColor.argb, rgb(1, 1, 1)) })
        }
        const bordes = cell.border as Record<string, { style?: string; color?: { argb?: string } } | undefined> | undefined
        if (bordes) {
          const trazo = (lado: string, sx: number, sy: number, ex: number, ey: number) => {
            const b = bordes[lado]
            if (!b?.style) return
            const grosor = b.style === 'thick' ? 2 : b.style === 'medium' || b.style === 'double' ? 1.4 : 0.7
            pag.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: grosor, color: b.color?.argb ? colorDe(b.color.argb, negro) : negro })
          }
          trazo('top', x, y, x + w, y)
          trazo('bottom', x, yFondo, x + w, yFondo)
          trazo('left', x, y, x, yFondo)
          trazo('right', x + w, y, x + w, yFondo)
        }
      }

      // texto de celdas ancla (envuelto y alineado)
      for (let c = 1; c <= nC; c++) {
        if (cubiertas.has(`${r},${c}`)) continue
        const cell = ws.getRow(r).getCell(c)
        const t = sanear(textoDeCelda(cell.value))
        if (!t) continue
        const rango = anclas.get(`${r},${c}`) ?? { r1: r, c1: c, r2: r, c2: c }
        const x = x0 + aw.slice(1, rango.c1).reduce((a, b) => a + b, 0)
        const ext2 = extensiones.get(`${r},${c}`) ?? 0
        const w = anchoSpan(rango)
          + aw.slice(Math.min(rango.c2, nC) + 1, Math.min(rango.c2, nC) + 1 + ext2).reduce((a, b) => a + b, 0)
        const h = altoSpanEsc(rango)
        const yFondoSpan = y - h
        const tam = (cell.font?.size ?? 11) * escala
        const f = cell.font?.bold ? negrita : normal
        const color = cell.font?.color?.argb ? colorDe(cell.font.color.argb, negro) : negro
        const lineas = partirLineas(t, Math.max(w - 8, 10), f, tam)
        const altoLinea = tam * LINEA
        const valign = cell.alignment?.vertical
        const esValor = typeof cell.value === 'number' || (cell.value as { result?: unknown } | null)?.result !== undefined
        const halign = cell.alignment?.horizontal ?? (esValor ? 'right' : 'left')
        let yTexto = valign === 'top'
          ? y - altoLinea
          : valign === 'bottom'
            ? yFondoSpan + 4 + altoLinea
            : yFondoSpan + (h - lineas.length * altoLinea) / 2 + altoLinea
        for (const linea of lineas) {
          let xTexto = x + 4
          const anchoLinea = medir(linea, f, tam)
          if (halign === 'center') xTexto = x + (w - anchoLinea) / 2
          else if (halign === 'right') xTexto = x + w - anchoLinea - 4
          if (yTexto - altoLinea * 0.85 >= yFondoSpan) {
            if (process.env.PDF_DEBUG && r >= 20 && r <= 23) console.error(`[pdf] texto r${r}c${c} '${linea.slice(0, 24)}' x=${xTexto.toFixed(1)} y=${(yTexto - altoLinea * 0.2).toFixed(1)} yFondoSpan=${yFondoSpan.toFixed(1)} h=${h.toFixed(1)}`)
            try { pag.drawText(linea, { x: xTexto, y: yTexto - altoLinea * 0.2, size: tam, font: f, color }) } catch { /* glifo raro: omitir línea */ }
          }
          yTexto -= altoLinea
        }
      }
      y = yFondo
    }
  }

  return Buffer.from(await doc.save())
}
