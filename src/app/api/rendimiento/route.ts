import { NextRequest, NextResponse } from 'next/server'
import { analisisRendimiento, resumenRendimiento, trayectoriaDeportista } from '@/lib/rendimiento'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'

// GET /api/rendimiento?depId=X                                        → pruebas y años disponibles
// GET /api/rendimiento?depId=X&prueba=Y&anio=Z                        → análisis técnico completo (una prueba)
// GET /api/rendimiento?depId=X&prueba=Y&anio=TODOS                    → análisis integral (toda la trayectoria de la prueba)
// GET /api/rendimiento?depId=X&prueba=TODAS&anio=Z|TODOS              → trayectoria completa (todas las pruebas del atleta)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const depId = Number(searchParams.get('depId'))
  if (!depId) return NextResponse.json({ error: 'Falta depId' }, { status: 400 })
  const prueba = searchParams.get('prueba') ?? ''
  const refAnio = searchParams.get('anio') ?? ''
  const anio = refAnio === 'TODOS' ? 0 : Number(refAnio) || new Date().getUTCFullYear()
  try {
    if (!prueba) return NextResponse.json(await resumenRendimiento(depId))
    if (prueba === 'TODAS') return NextResponse.json(await trayectoriaDeportista(depId, anio, ''))
    return NextResponse.json(await analisisRendimiento(depId, prueba, anio))
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error de análisis' }, { status: 400 })
  }
}
