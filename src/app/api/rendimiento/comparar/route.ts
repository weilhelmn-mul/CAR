import { NextRequest, NextResponse } from 'next/server'
import { compararDeportistas } from '@/lib/rendimiento'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'

// GET /api/rendimiento/comparar?ids=1,2,3&prueba=5000%20m&anio=TODOS|2025
// Compara 2 a 12 deportistas en una misma prueba: en un mismo año o en todas
// las temporadas (anio=TODOS). Devuelve por atleta: PB histórica, mejor marca
// del periodo, serie cronológica y mejor marca por año (para gráficos e indicadores).
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const ids = (searchParams.get('ids') ?? '')
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isInteger(x) && x > 0)
  const prueba = (searchParams.get('prueba') ?? '').trim()
  if (ids.length < 2 || ids.length > 12) {
    return NextResponse.json({ error: 'Selecciona entre 2 y 12 deportistas para comparar' }, { status: 400 })
  }
  if (!prueba) return NextResponse.json({ error: 'Falta la prueba a comparar' }, { status: 400 })
  const refAnio = searchParams.get('anio') ?? 'TODOS'
  const anio = refAnio === 'TODOS' ? 0 : Number(refAnio) || 0
  try {
    return NextResponse.json(await compararDeportistas(ids, prueba, anio))
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error de análisis' }, { status: 400 })
  }
}
