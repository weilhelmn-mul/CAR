import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { leerConfigApp, guardarConfigApp, enmascararClave, type ProveedorIA } from '@/lib/config-app'
import { MODO_BACKEND } from '@/lib/db'
import { respuestaErrorDB } from '@/lib/errores-db'

export const maxDuration = 30

// La pestaña Configuración es exclusiva del administrador: el middleware de
// sesión (car_sesion) ya bloquea /api/* sin sesión y la única cuenta del
// sistema es la del administrador (CAR_USUARIO). Aun así se valida de nuevo
// aquí por defensa en profundidad.
function esAdmin(req: NextRequest): boolean {
  return Boolean(req.cookies.get('car_sesion')?.value)
}

function fuenteIA(): string {
  const base = (process.env.ZAI_BASE_URL ?? '').trim()
  const key = (process.env.ZAI_API_KEY ?? '').trim()
  if (base && key) return 'variables de entorno (ZAI_BASE_URL)'
  if (base || key) return 'variables de entorno incompletas'
  return 'gateway interno de desarrollo (.z-ai-config)'
}

export async function GET(req: NextRequest) {
  if (!esAdmin(req)) return NextResponse.json({ error: 'Solo el administrador puede ver la configuración' }, { status: 403 })
  try {
    const cfg = await leerConfigApp()
    const activo = cfg.iaProveedores.find((p) => p.activo) ?? null
    return NextResponse.json({
      backend: MODO_BACKEND,
      ia: {
        proveedores: cfg.iaProveedores.map((p) => ({
          id: p.id, nombre: p.nombre, baseUrl: p.baseUrl, modelo: p.modelo,
          activo: p.activo, apiKeyEstablecida: Boolean(p.apiKey.trim()), apiKeyVista: enmascararClave(p.apiKey),
        })),
        fuente: activo ? `proveedor personalizado «${activo.nombre}»` : fuenteIA(),
        modeloEntorno: (process.env.ZAI_MODELO ?? '').trim(),
      },
      credenciales: {
        usuario: cfg.credenciales?.usuario ?? (process.env.CAR_USUARIO || 'car'),
        contrasenaPersonalizada: Boolean(cfg.credenciales?.contrasenaHash),
      },
      actualizado: cfg.actualizado ?? null,
    })
  } catch (e) {
    return respuestaErrorDB(e)
  }
}

function hashHex(texto: string): string {
  return crypto.createHash('sha256').update(texto).digest('hex')
}

export async function PUT(req: NextRequest) {
  if (!esAdmin(req)) return NextResponse.json({ error: 'Solo el administrador puede modificar la configuración' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'Cuerpo de la petición no válido' }, { status: 400 })
  try {
    const actual = await leerConfigApp()

    // ---- proveedores de IA ----
    if (Array.isArray(b.iaProveedores)) {
      const entradas = b.iaProveedores as Record<string, unknown>[]
      if (entradas.length > 10) return NextResponse.json({ error: 'Máximo 10 proveedores' }, { status: 400 })
      const lista: ProveedorIA[] = []
      for (const e of entradas) {
        const nombre = String(e.nombre ?? '').trim()
        const baseUrl = String(e.baseUrl ?? '').trim().replace(/\/+$/, '')
        const modelo = String(e.modelo ?? '').trim()
        const apiKey = String(e.apiKey ?? '')
        if (!nombre) return NextResponse.json({ error: 'Cada proveedor necesita un nombre' }, { status: 400 })
        if (!/^https?:\/\//i.test(baseUrl)) return NextResponse.json({ error: `URL base no válida para «${nombre}» (debe empezar por http/https)` }, { status: 400 })
        if (!modelo) return NextResponse.json({ error: `Falta el modelo para «${nombre}»` }, { status: 400 })
        // cadena vacía → conservar la clave ya guardada de ese proveedor
        let claveFinal = apiKey.trim()
        if (!claveFinal) {
          const previo = actual.iaProveedores.find((p) => p.id === String(e.id ?? ''))
          claveFinal = previo?.apiKey ?? ''
        }
        lista.push({
          id: String(e.id ?? '') || `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          nombre: nombre.slice(0, 60), baseUrl, apiKey: claveFinal, modelo: modelo.slice(0, 120),
          activo: e.activo === true,
        })
      }
      // solo un proveedor activo a la vez
      const primeroActivo = lista.find((p) => p.activo)
      if (primeroActivo) for (const p of lista) p.activo = p.id === primeroActivo.id
      await guardarConfigApp({ iaProveedores: lista })
    }

    // ---- credenciales de acceso ----
    if (b.credenciales && typeof b.credenciales === 'object') {
      const c = b.credenciales as Record<string, unknown>
      const usuario = String(c.usuario ?? '').trim()
      const contrasena = String(c.contrasena ?? '')
      if (usuario && usuario.length < 3) return NextResponse.json({ error: 'El usuario debe tener al menos 3 caracteres' }, { status: 400 })
      if (contrasena && contrasena.length < 8) return NextResponse.json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' }, { status: 400 })
      const previo = actual.credenciales ?? {}
      const restaurar = (c as Record<string, unknown>).restaurar === true
      await guardarConfigApp({
        credenciales: restaurar
          ? // volver a las credenciales de las variables de entorno
            { usuario: usuario || previo.usuario || '' }
          : {
              usuario: usuario || previo.usuario || '',
              contrasenaHash: contrasena ? hashHex(contrasena) : (previo.contrasenaHash ?? ''),
            },
      })
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    return respuestaErrorDB(e)
  }
}
