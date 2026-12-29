// ============================================================================
// Configuración de la aplicación (pestaña Configuración — solo administrador).
// Guarda: proveedores de IA compatibles OpenAI (baseUrl, apiKey, modelo) y
// credenciales de acceso personalizadas.
//   · Producción (firestore) → documento config/app de Firestore.
//   · Desarrollo local (SQLite) → archivo db/config-app.json.
// Las API keys NUNCA salen completas al cliente: la API las devuelve
// enmascaradas y al guardar, una cadena vacía conserva la clave existente.
// ============================================================================
import fs from 'fs'
import path from 'path'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { firestoreAdmin, MODO_BACKEND } from './db'
import { esErrorCuota } from './errores-db'

export type ProveedorIA = {
  id: string
  nombre: string
  baseUrl: string
  apiKey: string
  modelo: string
  activo: boolean
}

export type ConfigApp = {
  iaProveedores: ProveedorIA[]
  credenciales?: { usuario?: string; contrasenaHash?: string }
  actualizado?: string
}

const RUTA_JSON = path.join(process.cwd(), 'db', 'config-app.json')
const TTL_MS = 60 * 1000 // 1 min: propagación rápida entre instancias (Vercel)

let cache: { valor: ConfigApp; t: number } | null = null

/** Firestore del proyecto (la inicialización vive en db.ts). */
function firestore(): Firestore | null {
  if (MODO_BACKEND !== 'firestore') return null
  try {
    return firestoreAdmin()
  } catch {
    return null
  }
}

const CONFIG_VACIA: ConfigApp = { iaProveedores: [] }

function normalizar(c: unknown): ConfigApp {
  const crudo = (c ?? {}) as Record<string, unknown>
  const lista = Array.isArray(crudo.iaProveedores) ? crudo.iaProveedores : []
  const cred = (crudo.credenciales ?? {}) as Record<string, unknown>
  return {
    iaProveedores: lista.slice(0, 10).map((p) => {
      const x = (p ?? {}) as Record<string, unknown>
      return {
        id: String(x.id ?? ''),
        nombre: String(x.nombre ?? '').slice(0, 60),
        baseUrl: String(x.baseUrl ?? '').trim(),
        apiKey: String(x.apiKey ?? ''),
        modelo: String(x.modelo ?? '').trim().slice(0, 120),
        activo: x.activo === true,
      }
    }),
    credenciales: cred.usuario || cred.contrasenaHash
      ? { usuario: String(cred.usuario ?? ''), contrasenaHash: String(cred.contrasenaHash ?? '') }
      : undefined,
    actualizado: typeof crudo.actualizado === 'string' ? crudo.actualizado : undefined,
  }
}

function leerJsonLocal(): ConfigApp {
  try {
    return normalizar(JSON.parse(fs.readFileSync(RUTA_JSON, 'utf8')))
  } catch {
    return CONFIG_VACIA
  }
}

function escribirJsonLocal(cfg: ConfigApp): void {
  fs.mkdirSync(path.dirname(RUTA_JSON), { recursive: true })
  fs.writeFileSync(RUTA_JSON, JSON.stringify(cfg, null, 2))
}

/** Lee la configuración completa (caché de 1 min; sinCache = siempre desde el almacenamiento). */
export async function leerConfigApp(opciones?: { sinCache?: boolean }): Promise<ConfigApp> {
  if (!opciones?.sinCache && cache && Date.now() - cache.t < TTL_MS) return cache.valor
  const fsFirestore = firestore()
  if (!fsFirestore) {
    const valor = leerJsonLocal()
    cache = { valor, t: Date.now() }
    return valor
  }
  try {
    const snap = await fsFirestore.collection('config').doc('app').get()
    const valor = snap.exists ? normalizar(snap.data()) : CONFIG_VACIA
    cache = { valor, t: Date.now() }
    return valor
  } catch (e) {
    // Cuota agotada: sirve el último valor conocido en memoria si existe
    if (esErrorCuota(e) && cache) return cache.valor
    throw e
  }
}

/** Fusiona y guarda la configuración (escribe y refresca la caché). */
export async function guardarConfigApp(patch: Partial<ConfigApp>): Promise<ConfigApp> {
  const actual = await leerConfigApp()
  const nuevo: ConfigApp = {
    iaProveedores: patch.iaProveedores ?? actual.iaProveedores,
    credenciales: patch.credenciales !== undefined ? (patch.credenciales || undefined) : actual.credenciales,
    actualizado: new Date().toISOString(),
  }
  const fsFirestore = firestore()
  if (!fsFirestore) escribirJsonLocal(nuevo)
  else {
    // Firestore rechaza valores undefined: solo se escriben los campos presentes
    const cuerpo: Record<string, unknown> = {
      iaProveedores: nuevo.iaProveedores.map((p) => ({
        id: p.id, nombre: p.nombre, baseUrl: p.baseUrl, apiKey: p.apiKey, modelo: p.modelo, activo: p.activo,
      })),
      actualizado: nuevo.actualizado,
    }
    if (nuevo.credenciales) {
      cuerpo.credenciales = {
        usuario: nuevo.credenciales.usuario ?? '',
        contrasenaHash: nuevo.credenciales.contrasenaHash ?? '',
      }
    }
    await fsFirestore.collection('config').doc('app').set(cuerpo as never)
  }
  cache = { valor: nuevo, t: Date.now() }
  return nuevo
}

/**
 * Proveedores de IA usables ordenados: primero el activo y luego los demás
 * (respaldos), todos con URL base, clave y modelo configurados. La IA los
 * intenta en orden: si el activo falla (cuota, clave, saturación), usa el
 * siguiente automáticamente.
 */
export async function proveedoresIAOrdenados(): Promise<ProveedorIA[]> {
  try {
    const cfg = await leerConfigApp()
    const usables = cfg.iaProveedores.filter((p) => p.baseUrl && p.apiKey && p.modelo)
    return [...usables.filter((p) => p.activo), ...usables.filter((p) => !p.activo)]
  } catch {
    return [] // ante error de configuración se cae al proveedor por entorno
  }
}

/** Enmascara una clave para mostrarla al administrador: nunca se envía completa. */
export function enmascararClave(k: string): string {
  const t = k.trim()
  if (!t) return ''
  if (t.length <= 10) return '••••••'
  return `${t.slice(0, 4)}••••••${t.slice(-4)}`
}
