// Utilidades de periodos — compartidas cliente/servidor (funciones puras)

export const MESES_ES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']

export type TipoPeriodo = 'MENSUAL' | 'BIMESTRAL' | 'TRIMESTRAL' | 'ANUAL'
export const TIPOS_PERIODO: TipoPeriodo[] = ['MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'ANUAL']

export function diasMes(anio: number, mes1a12: number): number {
  return new Date(Date.UTC(anio, mes1a12, 0)).getUTCDate()
}

/** ref: 'YYYY-MM' (mes/bimestre/trimestre empieza en ese mes) o 'YYYY' para anual */
export function rangoPeriodo(tipo: TipoPeriodo, ref: string): { desde: Date; hasta: Date; etiqueta: string; meses: number[] } {
  if (tipo === 'ANUAL') {
    const y = parseInt(ref.slice(0, 4))
    return {
      desde: new Date(Date.UTC(y, 0, 1)),
      hasta: new Date(Date.UTC(y + 1, 0, 1)),
      etiqueta: `AÑO ${y}`,
      meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    }
  }
  const y = parseInt(ref.slice(0, 4))
  const m = parseInt(ref.slice(5, 7))
  const nMeses = tipo === 'MENSUAL' ? 1 : tipo === 'BIMESTRAL' ? 2 : 3
  const meses: number[] = []
  for (let i = 0; i < nMeses; i++) meses.push(((m - 1 + i) % 12) + 1)
  const anios = meses.map((mm, i) => (m - 1 + i >= 12 ? y + 1 : y))
  const etiqueta = meses.length === 1 ? `${MESES_ES[m - 1]} ${y}` : `${MESES_ES[meses[0] - 1]} – ${MESES_ES[meses[meses.length - 1] - 1]} ${anios[anios.length - 1]}`
  const ultimoMes = meses[meses.length - 1]
  const ultimoAnio = anios[anios.length - 1]
  return {
    desde: new Date(Date.UTC(y, m - 1, 1)),
    // ultimoMes es 1-based: Date.UTC lo interpreta 0-based, por lo que (ultimoMes, día 1) = 1er día del mes siguiente
    hasta: new Date(Date.UTC(ultimoAnio, ultimoMes, 1)),
    etiqueta,
    meses,
  }
}

/** periodo anterior de igual duración (para comparar mejoras) */
export function periodoAnterior(tipo: TipoPeriodo, ref: string): string {
  if (tipo === 'ANUAL') return String(parseInt(ref) - 1)
  const y = parseInt(ref.slice(0, 4))
  const m = parseInt(ref.slice(5, 7))
  const paso = tipo === 'MENSUAL' ? 1 : tipo === 'BIMESTRAL' ? 2 : 3
  const mm = m - paso
  return mm <= 0 ? `${y - 1}-${String(mm + 12).padStart(2, '0')}` : `${y}-${String(mm).padStart(2, '0')}`
}

export type Quincena = { periodo: string; anio: number; mes: number; qn: 1 | 2; desde: Date; hasta: Date; d1: number; d2: number; etiqueta: string; etiquetaCorta: string }

/** periodo 'YYYY-MM-Q1' | 'YYYY-MM-Q2' */
export function infoQuincena(periodo: string): Quincena {
  const [y, m, q] = periodo.split('-')
  const anio = parseInt(y), mes = parseInt(m), qn = (q === 'Q2' ? 2 : 1)
  const d1 = qn === 1 ? 1 : 16
  const d2 = qn === 1 ? 15 : diasMes(anio, mes)
  const etiquetaCorta = `${String(d1).padStart(2, '0')} AL ${String(d2).padStart(2, '0')} ${MESES_ES[mes - 1]}`
  return {
    periodo, anio, mes, qn,
    desde: new Date(Date.UTC(anio, mes - 1, d1)),
    hasta: new Date(Date.UTC(anio, mes - 1, d2)),
    d1, d2,
    etiqueta: `DEL ${d1} AL ${d2} DE ${MESES_ES[mes - 1]} ${anio}`,
    etiquetaCorta,
  }
}

export function quincenasDeMes(ref: string): string[] {
  return [`${ref}-Q1`, `${ref}-Q2`]
}

/** ¿cumpleaños cae dentro de la quincena? (compara día y mes) */
export function cumpleEnQuincena(fechaNac: Date, q: Quincena): boolean {
  const mes = fechaNac.getUTCMonth() + 1
  const dia = fechaNac.getUTCDate()
  return mes === q.mes && dia >= q.d1 && dia <= q.d2
}

export function fmtFecha(d: Date | string | null | undefined): string {
  if (!d) return ''
  const dt = typeof d === 'string' ? new Date(d) : d
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`
}

export function fmtFechaCorta(d: Date | string): string {
  const dt = typeof d === 'string' ? new Date(d) : d
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`
}

/** marca legible: seg → "11.25" | "2:28.35" | "1:01:23.45"; metros → "7.12 m" */
export function marcaTexto(valor: number, unidad: string): string {
  if (unidad === 'seg') {
    const v = Math.max(0, valor)
    if (v >= 3600) {
      const h = Math.floor(v / 3600)
      const m = Math.floor((v - h * 3600) / 60)
      const s = v - h * 3600 - m * 60
      return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`
    }
    if (v >= 60) {
      const m = Math.floor(v / 60)
      const s = v - m * 60
      return `${m}:${s.toFixed(2).padStart(5, '0')}`
    }
    return v.toFixed(2)
  }
  return `${valor.toFixed(2)} m`
}

/** limpia sufijos comunes que el usuario puede pegar: "7.12 m", "12.35 metros", "11.25 s", "1:23.45 seg" */
function limpiarEntradaMarca(entrada: string): string {
  return String(entrada ?? '')
    .trim()
    .replace(',', '.')
    .replace(/\s*(metros?|mts?|m|segundos?|seg|s)\.?$/i, '')
    .replace(/\s+/g, '')
}

/**
 * Convierte lo escrito por el usuario en el valor numérico de la marca (segundos con
 * centésimas o metros). Acepta:
 *  · tiempo:  "11.25" | "11,25" | "82.5" (segundos sueltos) | "23:45.67" | "75:23.45"
 *    (minutos sobre la hora, convención atlética) | "1:23:45.67" (h:mm:ss.cc)
 *  · distancia: "7.12" | "7,12" | "7.12 m" (metros)
 * Devuelve { ok, valor } o { ok: false, error } con un mensaje claro en español.
 */
export function parseMarca(entrada: string, unidad: string): { ok: boolean; valor: number; error?: string } {
  const ERROR_TIEMPO = 'Formato de tiempo no válido (ej. 11.25, 23:45.67 o 1:23:45.67)'
  const limpio = limpiarEntradaMarca(entrada)
  if (!limpio) return { ok: false, valor: 0, error: 'Escribe la marca (ej. 11.25, 23:45.67 o 1:23:45.67)' }
  if (unidad !== 'seg') {
    const v = Number(limpio)
    if (!Number.isFinite(v) || v <= 0) return { ok: false, valor: 0, error: 'Distancia no válida (ej. 7.12 m)' }
    return { ok: true, valor: Math.round(v * 100) / 100 }
  }
  const partes = limpio.split(':')
  if (partes.length > 3 || partes.some((p) => p === '')) return { ok: false, valor: 0, error: ERROR_TIEMPO }
  let seg = 0
  for (let i = 0; i < partes.length; i++) {
    const p = Number(partes[i])
    if (!Number.isFinite(p)) return { ok: false, valor: 0, error: ERROR_TIEMPO }
    const esUltimo = i === partes.length - 1
    if (!esUltimo) {
      // bloques de horas y minutos: enteros ≥ 0. En h:mm:ss los minutos no pasan de 59;
      // en mm:ss los minutos pueden ser 60 o más (convención atlética, ej. "75:23.45")
      if (!Number.isInteger(p) || p < 0) return { ok: false, valor: 0, error: ERROR_TIEMPO }
      if (partes.length === 3 && i === 1 && p > 59) return { ok: false, valor: 0, error: 'Minutos fuera de rango (0–59) en formato h:mm:ss' }
    } else if (partes.length > 1 && (p < 0 || p >= 60)) {
      return { ok: false, valor: 0, error: 'Los segundos deben estar entre 0 y 59.99' }
    } else if (p < 0) {
      return { ok: false, valor: 0, error: 'Los segundos no pueden ser negativos' }
    }
    seg = seg * 60 + p
  }
  if (seg <= 0) return { ok: false, valor: 0, error: 'La marca debe ser mayor a 0' }
  return { ok: true, valor: Math.round(seg * 100) / 100 }
}

export function nombreCompleto(d: { apellidoPaterno: string; apellidoMaterno: string; nombres: string }): string {
  return `${d.apellidoPaterno} ${d.apellidoMaterno} ${d.nombres}`.replace(/\s+/g, ' ').trim()
}

export const CATEGORIAS = ['U-18', 'U-20', 'U-23', 'MAY', 'JUV']
export const NIVELES = ['DC', 'DECAN', 'DP']
export const MODALIDADES = ['INTERNO', 'EXTERNO']
export const DEPORTES = ['ATLETISMO', 'PARA ATLETISMO']
export const SEXOS = ['MASCULINO', 'FEMENINO']

export const HORARIO_DEFAULT = {
  manana: ['7:00–10:00', '7:00–10:00', '7:00–10:00', '7:00–10:00', '7:00–10:00', '6:00–11:00', 'DESCANSO'],
  tarde: ['16:00–18:00', '16:00–18:00', '16:00–18:00', '16:00–18:00', '16:00–18:00', 'DESCANSO', 'DESCANSO'],
  noche: ['DESCANSO', 'DESCANSO', 'DESCANSO', 'DESCANSO', 'DESCANSO', 'DESCANSO', 'DESCANSO'],
}
export const DIAS_SEM = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO']
