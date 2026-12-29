import { NextRequest, NextResponse } from 'next/server'
import { disponiblesPrueba } from '@/lib/rendimiento'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'

// GET /api/rendimiento/disponibles?prueba=5000%20m
// Panel «Disponibles» del comparador: deportistas en ESTADO ACTIVO (excluye
// automáticamente inactivos y retirados) que tienen registros en la prueba.
// Devuelve por atleta: nombre, categoría, sexo, edad, mejor marca, n° de
// registros y temporadas; además la unión de años con registros en la prueba
// (para el selector de temporada).
export async function GET(req: NextRequest) {
  const prueba = (new URL(req.url).searchParams.get('prueba') ?? '').trim()
  try {
    return NextResponse.json(await disponiblesPrueba(prueba))
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error al listar los deportistas disponibles' }, { status: 400 })
  }
}
