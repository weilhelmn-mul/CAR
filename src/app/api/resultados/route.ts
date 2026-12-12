import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { esErrorCuota, respuestaErrorDB } from '@/lib/errores-db'
import { marcaTexto, parseMarca } from '@/lib/periodos'
import { normalizarPrueba } from '@/lib/pruebas'

// Validación compartida de POST y PUT.
// La marca puede llegar como número en segundos/metros (marcaValor), como texto libre
// (marca: "1:23:45.67", "23:45.67", "11,25", "7.12 m"…) o de ambas formas.
// La prueba se normaliza al catálogo estandarizado (pruebas.ts) usando como
// contexto la prueba principal del deportista ("5 k" en un marchador → "Marcha 5000 m").
type DatosResultado = {
  fecha: Date; competencia: string; prueba: string; marca: string
  marcaValor: number; unidad: string; puesto: number | null; sede: string | null; nivel: string
}

async function datosValidados(b: Record<string, unknown>, pruebaPrincipal?: string | null): Promise<{ ok: true; datos: DatosResultado } | { ok: false; error: string }> {
  if (!b.fecha || !b.prueba) return { ok: false, error: 'Faltan datos: fecha, prueba y marca' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha)) || isNaN(new Date(`${b.fecha}T00:00:00Z`).getTime())) {
    return { ok: false, error: 'La fecha no es válida' }
  }
  const unidad = b.unidad === 'm' ? 'm' : 'seg'
  let valor = Number(b.marcaValor)
  if (!Number.isFinite(valor) || valor <= 0) {
    const p = parseMarca(String(b.marca ?? ''), unidad)
    if (!p.ok) return { ok: false, error: p.error ?? 'La marca no es válida (ej. 11.25, 23:45.67, 1:23:45.67 s o 7.12 m)' }
    valor = p.valor
  }
  const puesto = b.puesto ? Number(b.puesto) : null
  if (puesto !== null && (!Number.isInteger(puesto) || puesto < 1 || puesto > 999)) {
    return { ok: false, error: 'El puesto debe ser un número entero entre 1 y 999' }
  }
    return {
    ok: true,
    datos: {
      fecha: new Date(`${b.fecha}T00:00:00Z`),
      competencia: String(b.competencia ?? 'CONTROL TÉCNICO INTERNO').toUpperCase(),
      prueba: normalizarPrueba(String(b.prueba), pruebaPrincipal), marca: marcaTexto(valor, unidad),
      marcaValor: valor, unidad,
      puesto,
      sede: b.sede ? String(b.sede).toUpperCase() : null,
      nivel: b.nivel ? String(b.nivel).toUpperCase() : 'CONTROL INTERNO',
    },
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json()
    if (!b.deportistaId) return NextResponse.json({ error: 'Falta el deportista' }, { status: 400 })
    const dep = await db.deportista.findUnique({ where: { id: Number(b.deportistaId) }, select: { id: true, prueba: true } })
    if (!dep) return NextResponse.json({ error: 'El deportista indicado no existe' }, { status: 404 })
    const v = await datosValidados(b, dep.prueba)
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 })
    const creado = await db.resultado.create({ data: { ...v.datos, deportistaId: Number(b.deportistaId) } })
    return NextResponse.json(creado)
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: 'No se pudo registrar el resultado' }, { status: 400 })
  }
}

// Edición de resultados anteriores: mismos campos que POST, sin cambiar de deportista.
export async function PUT(req: NextRequest) {
  try {
    const b = await req.json()
    const id = Number(b.id)
    if (!id) return NextResponse.json({ error: 'Falta el identificador del resultado' }, { status: 400 })
    const existente = await db.resultado.findUnique({ where: { id } })
    if (!existente) return NextResponse.json({ error: 'Resultado no encontrado' }, { status: 404 })
    const v = await datosValidados(b)
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 })
    const actualizado = await db.resultado.update({ where: { id }, data: v.datos })
    return NextResponse.json(actualizado)
  } catch (e) {
    if (esErrorCuota(e)) return respuestaErrorDB(e)
    return NextResponse.json({ error: 'No se pudo actualizar el resultado' }, { status: 400 })
  }
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = Number(searchParams.get('id'))
  if (!id) return NextResponse.json({ error: 'Falta id' }, { status: 400 })
  try {
    await db.resultado.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Resultado no encontrado' }, { status: 404 })
  }
}
