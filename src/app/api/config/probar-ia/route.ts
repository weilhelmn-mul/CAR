import { NextRequest, NextResponse } from 'next/server'
import { leerConfigApp, type ProveedorIA } from '@/lib/config-app'
import { llamarProveedor, mensajeAmigableIA } from '@/lib/ia'
import { pistaClaveInvalida } from '@/lib/proveedores-ia'

export const maxDuration = 60

// Prueba de conexión con un proveedor de IA (solo administrador): envía un
// mensaje mínimo y mide la latencia. Acepta un proveedor guardado (por id,
// sin necesidad de reenviar la clave) o uno aún no guardado (datos del formulario).
export async function POST(req: NextRequest) {
  if (!req.cookies.get('car_sesion')?.value) {
    return NextResponse.json({ error: 'Solo el administrador puede probar proveedores' }, { status: 403 })
  }
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'Cuerpo de la petición no válido' }, { status: 400 })
  try {
    const actual = await leerConfigApp({ sinCache: true })
    const id = String((b as Record<string, unknown>).id ?? '')
    const guardado = actual.iaProveedores.find((p) => p.id === id) ?? null
    const claveEnviada = String((b as Record<string, unknown>).apiKey ?? '').trim()
    const p: ProveedorIA = {
      id,
      nombre: String((b as Record<string, unknown>).nombre ?? guardado?.nombre ?? 'Proveedor').trim() || 'Proveedor',
      baseUrl: String((b as Record<string, unknown>).baseUrl ?? guardado?.baseUrl ?? '').trim().replace(/\/+$/, ''),
      apiKey: claveEnviada || guardado?.apiKey || '',
      modelo: String((b as Record<string, unknown>).modelo ?? guardado?.modelo ?? '').trim(),
      activo: false,
    }
    if (!/^https?:\/\//i.test(p.baseUrl)) return NextResponse.json({ ok: false, error: 'URL base no válida (debe empezar por http/https)' })
    if (!p.apiKey) return NextResponse.json({ ok: false, error: 'Falta la API key del proveedor' })
    if (!p.modelo) return NextResponse.json({ ok: false, error: 'Falta el nombre del modelo' })
    // formato de clave erróneo (p. ej. clave de OpenRouter en Groq): diagnóstico
    // inmediato sin gastar la llamada al proveedor
    const pista = pistaClaveInvalida(p.nombre, p.baseUrl, p.apiKey)
    if (pista) return NextResponse.json({ ok: false, error: pista })

    const t0 = Date.now()
    const texto = await llamarProveedor(
      p,
      'Estás en una prueba de conexión. Responde en una sola palabra.',
      'Responde únicamente con la palabra: OK',
      30_000,
    )
    return NextResponse.json({ ok: true, latenciaMs: Date.now() - t0, modelo: p.modelo, fragmento: texto.slice(0, 120) })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const cfg = await leerConfigApp().catch(() => null)
    const g = cfg?.iaProveedores.find((x) => x.id === String((b as Record<string, unknown> | null)?.id ?? ''))
    const nombre = String((b as Record<string, unknown> | null)?.nombre ?? g?.nombre ?? 'proveedor')
    // detalle técnico para el administrador, con la clave eliminada por seguridad
    const claveActual = String((b as Record<string, unknown> | null)?.apiKey ?? '') || g?.apiKey || ''
    const detalle = claveActual ? msg.split(claveActual).join('••••') : msg
    return NextResponse.json({ ok: false, error: mensajeAmigableIA(msg, nombre), detalle: detalle.slice(0, 300) })
  }
}
