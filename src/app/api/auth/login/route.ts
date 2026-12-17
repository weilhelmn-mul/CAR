import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { crearToken } from '@/proxy'
import { leerConfigApp } from '@/lib/config-app'

const USUARIO = process.env.CAR_USUARIO || 'car'
const CONTRASENA = process.env.CAR_CONTRASENA || 'CAR-Cusco-2026'

function igualSeguro(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest()
  const hb = crypto.createHash('sha256').update(b).digest()
  return crypto.timingSafeEqual(ha, hb)
}

/** Compara un texto contra un hash SHA-256 guardado (en config/app). */
function igualHashTexto(texto: string, hexGuardado: string): boolean {
  if (!hexGuardado || hexGuardado.length !== 64) return false
  const ht = Buffer.from(hashHex(texto), 'hex')
  const hg = Buffer.from(hexGuardado, 'hex')
  return crypto.timingSafeEqual(ht, hg)
}

function hashHex(texto: string): string {
  return crypto.createHash('sha256').update(texto).digest('hex')
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const usuario = String(b.usuario ?? '')
  const contrasena = String(b.contrasena ?? '')

  // Credenciales personalizadas del administrador (pestaña Configuración).
  // Si existen, son las válidas; si no, se usan las de las variables de entorno.
  let usuarioValido = false
  let contrasenaValida = false
  try {
    const cfg = await leerConfigApp({ sinCache: true })
    const cred = cfg.credenciales
    if (cred?.usuario || cred?.contrasenaHash) {
      usuarioValido = cred.usuario ? igualSeguro(usuario, cred.usuario) : usuario === USUARIO
      contrasenaValida = cred.contrasenaHash ? igualHashTexto(contrasena, cred.contrasenaHash) : igualSeguro(contrasena, CONTRASENA)
    }
  } catch {
    // sin configuración personalizada accesible → solo entorno
  }
  if (!usuarioValido && !contrasenaValida) {
    usuarioValido = igualSeguro(usuario, USUARIO)
    contrasenaValida = igualSeguro(contrasena, CONTRASENA)
  }
  if (!usuarioValido || !contrasenaValida) {
    return NextResponse.json({ error: 'Usuario o contraseña incorrectos' }, { status: 401 })
  }

  const token = await crearToken()
  const res = NextResponse.json({ ok: true, rol: 'administrador' })
  res.cookies.set('car_sesion', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 12 * 3600,
    secure: process.env.NODE_ENV === 'production',
  })
  return res
}
