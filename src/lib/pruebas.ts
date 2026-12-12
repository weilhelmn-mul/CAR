// Catálogo estandarizado de pruebas de atletismo (incluye Para Atletismo: los
// nombres de prueba son los mismos, el campo "deporte" distingue el grupo).
// Usado por la ficha 360 (selector especialidad → prueba), por el registro de
// resultados (normalización al guardar) y por el análisis deportivo (lectura).
//
// Problema que resuelve: la misma prueba se registró con nombres distintos
// ("5000 m", "5 k", "5 KM", "5000mts"…), lo que la hacía contar como pruebas
// separadas en el análisis grupal e individual.

export type Especialidad =
  | 'VELOCIDAD' | 'VALLAS' | 'MEDIO FONDO' | 'FONDO'
  | 'MARCHA' | 'SALTOS' | 'LANZAMIENTOS' | 'COMBINADAS'

export const ESPECIALIDADES: Especialidad[] = [
  'VELOCIDAD', 'VALLAS', 'MEDIO FONDO', 'FONDO', 'MARCHA', 'SALTOS', 'LANZAMIENTOS', 'COMBINADAS',
]

export type PruebaDef = { nombre: string; especialidad: Especialidad; unidad: 'seg' | 'm' }

export const CATALOGO: PruebaDef[] = [
  // VELOCIDAD
  { nombre: '60 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  { nombre: '100 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  { nombre: '200 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  { nombre: '300 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  { nombre: '400 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  { nombre: 'Relevos 4x100 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  { nombre: 'Relevos 4x400 m', especialidad: 'VELOCIDAD', unidad: 'seg' },
  // VALLAS
  { nombre: 'Vallas 60 m', especialidad: 'VALLAS', unidad: 'seg' },
  { nombre: 'Vallas 80 m', especialidad: 'VALLAS', unidad: 'seg' },
  { nombre: 'Vallas 100 m', especialidad: 'VALLAS', unidad: 'seg' },
  { nombre: 'Vallas 110 m', especialidad: 'VALLAS', unidad: 'seg' },
  { nombre: 'Vallas 300 m', especialidad: 'VALLAS', unidad: 'seg' },
  { nombre: 'Vallas 400 m', especialidad: 'VALLAS', unidad: 'seg' },
  // MEDIO FONDO
  { nombre: '600 m', especialidad: 'MEDIO FONDO', unidad: 'seg' },
  { nombre: '800 m', especialidad: 'MEDIO FONDO', unidad: 'seg' },
  { nombre: '1000 m', especialidad: 'MEDIO FONDO', unidad: 'seg' },
  { nombre: '1500 m', especialidad: 'MEDIO FONDO', unidad: 'seg' },
  { nombre: '2000 m', especialidad: 'MEDIO FONDO', unidad: 'seg' },
  // FONDO
  { nombre: '3000 m', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: '5000 m', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: '10000 m', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: 'Cross', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: 'Media maratón', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: 'Maratón', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: '2000 m obstáculos', especialidad: 'FONDO', unidad: 'seg' },
  { nombre: '3000 m obstáculos', especialidad: 'FONDO', unidad: 'seg' },
  // MARCHA
  { nombre: 'Marcha 2000 m', especialidad: 'MARCHA', unidad: 'seg' },
  { nombre: 'Marcha 3000 m', especialidad: 'MARCHA', unidad: 'seg' },
  { nombre: 'Marcha 5000 m', especialidad: 'MARCHA', unidad: 'seg' },
  { nombre: 'Marcha 10000 m', especialidad: 'MARCHA', unidad: 'seg' },
  { nombre: 'Marcha 20 km', especialidad: 'MARCHA', unidad: 'seg' },
  { nombre: 'Marcha 35 km', especialidad: 'MARCHA', unidad: 'seg' },
  // SALTOS
  { nombre: 'Salto de longitud', especialidad: 'SALTOS', unidad: 'm' },
  { nombre: 'Salto triple', especialidad: 'SALTOS', unidad: 'm' },
  { nombre: 'Salto de altura', especialidad: 'SALTOS', unidad: 'm' },
  { nombre: 'Salto con pértiga', especialidad: 'SALTOS', unidad: 'm' },
  // LANZAMIENTOS
  { nombre: 'Lanzamiento de bala', especialidad: 'LANZAMIENTOS', unidad: 'm' },
  { nombre: 'Lanzamiento de disco', especialidad: 'LANZAMIENTOS', unidad: 'm' },
  { nombre: 'Lanzamiento de jabalina', especialidad: 'LANZAMIENTOS', unidad: 'm' },
  { nombre: 'Lanzamiento de martillo', especialidad: 'LANZAMIENTOS', unidad: 'm' },
  { nombre: 'Lanzamiento de clava', especialidad: 'LANZAMIENTOS', unidad: 'm' },
  // COMBINADAS (puntos: mayor es mejor → unidad 'm'; incluyen las combinadas infantiles/juveniles)
  { nombre: 'Triatlón', especialidad: 'COMBINADAS', unidad: 'm' },
  { nombre: 'Tetratlón', especialidad: 'COMBINADAS', unidad: 'm' },
  { nombre: 'Pentatlón', especialidad: 'COMBINADAS', unidad: 'm' },
  { nombre: 'Octatlón', especialidad: 'COMBINADAS', unidad: 'm' },
  { nombre: 'Heptatlón', especialidad: 'COMBINADAS', unidad: 'm' },
  { nombre: 'Decatlón', especialidad: 'COMBINADAS', unidad: 'm' },
]

// ---------- utilidades de comparación (mayúsculas/acentos/espacios) ----------

const plegar = (s: string) =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()

const mapaCatalogo = new Map(CATALOGO.map((p) => [plegar(p.nombre), p]))

export function especialidadDe(nombre: string): Especialidad | null {
  return mapaCatalogo.get(plegar(nombre))?.especialidad ?? null
}

export function unidadDe(nombre: string): 'seg' | 'm' | null {
  return mapaCatalogo.get(plegar(nombre))?.unidad ?? null
}

export function pruebasDeEspecialidad(esp: Especialidad): PruebaDef[] {
  return CATALOGO.filter((p) => p.especialidad === esp)
}

// ---------- extracción de distancias ----------

// "5000 m", "5k", "5 KM", "5000mts", "60 metros", "42.195 km", "21k" → metros
function extraerMetros(s: string): number | null {
  const m = s.toLowerCase().match(/(\d{1,6}(?:[.,]\d{1,4})?)\s*(km|kilometros|k\b|mts|metros|m\b)?/)
  if (!m) return null
  const v = parseFloat(m[1].replace(',', '.'))
  if (!Number.isFinite(v) || v <= 0) return null
  const u = m[2] ?? ''
  if (u.startsWith('k')) return Math.round(v * 1000)
  return Math.round(v)
}

// el texto completo es una distancia («5000», «5k», «5000 m», «60 metros»), no un
// texto largo que contiene un número
const esDistanciaPura = (f: string) => /^\d{1,6}(?:[.,]\d{1,4})?\s*(km|kilometros|k|mts|metros|m)?$/.test(f)

const DISTANCIAS: Record<number, string> = {
  50: '50 m', 60: '60 m', 80: '80 m', 100: '100 m', 150: '150 m', 200: '200 m',
  300: '300 m', 400: '400 m', 500: '500 m', 600: '600 m', 800: '800 m',
  1000: '1000 m', 1500: '1500 m', 2000: '2000 m', 3000: '3000 m',
  5000: '5000 m', 10000: '10000 m',
}

const MARCHA_METROS: Record<number, string> = {
  2000: 'Marcha 2000 m', 3000: 'Marcha 3000 m', 5000: 'Marcha 5000 m', 10000: 'Marcha 10000 m',
  20000: 'Marcha 20 km', 35000: 'Marcha 35 km',
}

// ---------- normalizador ----------

// Convierte cualquier variante escrita al nombre estándar del catálogo.
// pruebaPrincipal (la prueba habitual del deportista) sirve de contexto para
// desambiguar: un atleta de marcha que registra "5 k" → "Marcha 5000 m",
// mientras que para el resto "5 k" → "5000 m" (pista).
// Si no reconoce el texto, lo devuelve limpio (no inventa nombres).
export function normalizarPrueba(texto: string, pruebaPrincipal?: string | null): string {
  const crudo = String(texto ?? '').replace(/\s+/g, ' ').trim()
  if (!crudo) return ''
  const f = plegar(crudo)

  const principal = plegar(pruebaPrincipal ?? '')
  const principalEsMarcha = /marcha|caminat/.test(principal) || especialidadDe(principal) === 'MARCHA'

  const exacta = mapaCatalogo.get(f)
  if (exacta) {
    // contexto: atleta de marcha cuyo registro de pista coincide con una distancia de marcha
    // (FONDO y MEDIO FONDO cubren 2000/3000/5000/10000; los km de ruta no necesitan remapeo)
    const mExacta = extraerMetros(exacta.nombre)
    if ((exacta.especialidad === 'FONDO' || exacta.especialidad === 'MEDIO FONDO') && mExacta && MARCHA_METROS[mExacta] && principalEsMarcha) {
      return MARCHA_METROS[mExacta]
    }
    return exacta.nombre
  }

  const metros = extraerMetros(crudo)

  // MARCHA (marcha atlética / caminata)
  if (/marcha|caminat/.test(f)) {
    if (metros != null) {
      const mm = MARCHA_METROS[metros]
      if (mm) return mm
      if (metros >= 20 && metros <= 43000) return metros >= 20000 ? `Marcha ${metros / 1000} km` : `Marcha ${metros} m`
    }
    return crudo
  }
  // VALLAS («60 m vallas», «vallas 80», «60mv», «110 m v»)
  const mv = f.match(/(\d{1,4})\s*m\s*v\b/)
  const metrosVallas = mv ? Number(mv[1]) : metros
  if (/vallas?|(\d{1,4})\s*m\s*v\b/.test(f)) {
    if (metrosVallas != null && metrosVallas >= 20 && metrosVallas <= 1000) return `Vallas ${metrosVallas} m`
    return crudo
  }
  // OBSTÁCULOS (steeple)
  if (/obstacul|steeple/.test(f)) {
    const d = metros ?? 3000
    return `${d} m obstáculos`
  }
  // RELEVOS
  if (/relevo|posta|4\s*x\s*4|4x4/.test(f) && /4\s*x\s*4|4x4|1600/.test(f)) return 'Relevos 4x400 m'
  if (/relevo|posta|4\s*x\s*1|4x1/.test(f)) return 'Relevos 4x100 m'
  // SALTOS
  if (/pertiga|garrocha/.test(f)) return 'Salto con pértiga'
  if (/triple/.test(f)) return 'Salto triple'
  if (/altura|salto alto|\balto\b/.test(f)) return 'Salto de altura'
  if (/longitud|\blargo\b|\blong\b/.test(f)) return 'Salto de longitud'
  // LANZAMIENTOS
  if (/bala|\bpeso\b/.test(f)) return 'Lanzamiento de bala'
  if (/disco/.test(f)) return 'Lanzamiento de disco'
  if (/jabalina/.test(f)) return 'Lanzamiento de jabalina'
  if (/martillo/.test(f)) return 'Lanzamiento de martillo'
  if (/clava/.test(f)) return 'Lanzamiento de clava'
  // COMBINADAS — tallos que cubren ambas ortografías: «decatlón» y «decathlon» (el «h»
  // de la forma inglesa rompe el stem «decatl», por eso se usa el tallo sin la «l» final).
  // «triple» (salto) se resuelve antes en la rama de SALTOS, así que no hay conflicto.
  if (/decat/.test(f)) return 'Decatlón'
  if (/heptat/.test(f)) return 'Heptatlón'
  if (/octat/.test(f)) return 'Octatlón'
  if (/tetrat/.test(f)) return 'Tetratlón'
  if (/triat/.test(f)) return 'Triatlón'
  if (/pentat/.test(f)) return 'Pentatlón'
  // CROSS («cross country», «campo traviesa», «cross»)
  if (/cross|campo\s+a?\s*traves|campo\s+traviesa/.test(f)) return 'Cross'
  // MARATÓN
  if (/media\s+maraton|half marathon/.test(f)) return 'Media maratón'
  if (/maraton/.test(f)) return 'Maratón'
  // DISTANCIA CON CALIFICADOR SUELTO («1500m-mayores», «400m-juveniles», «5000 m - serie 2»):
  // si el prefijo es una distancia pura y se normaliza a un nombre estándar, se usa ese.
  const conCalif = f.match(/^(\d{1,6}(?:[.,]\d{1,4})?\s*(?:km|kilometros|k|mts|metros|m)?)\s*[-–]\s*\S/)
  if (conCalif) {
    const normPrefijo = normalizarPrueba(conCalif[1], pruebaPrincipal)
    if (especialidadDe(normPrefijo)) return normPrefijo
  }
  // DISTANCIAS PURAS ("5000 m", "5k", "5 KM", "5000mts", "1500")
  if (metros != null && metros >= 20 && esDistanciaPura(f)) {
    if (metros >= 20500 && metros <= 21500) return 'Media maratón'
    if (metros >= 41000 && metros <= 43000) return 'Maratón'
    const directa = DISTANCIAS[metros]
    if (directa) {
      // contexto: atleta de marcha con registro de pista de la misma distancia
      if (principalEsMarcha && MARCHA_METROS[metros]) return MARCHA_METROS[metros]
      return directa
    }
    if (metros <= 43000) return metros >= 20000 ? `${metros / 1000} km` : `${metros} m`
  }
  return crudo
}
