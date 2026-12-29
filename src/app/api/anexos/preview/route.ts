import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { respuestaErrorDB } from '@/lib/errores-db'
import { datosF210, datosAnexo3, datosAnexo4, type DeportistaAnexo, type ResultadoAnexo } from '@/lib/anexos-datos'

// Vista previa de los ANEXOS ESTADÍSTICOS CAR en la APP (antes de generar
// Excel/PDF). Devuelve en JSON las mismas tres hojas que llena exportAnexos,
// con la MISMA lógica de cálculo (src/lib/anexos-datos.ts), así lo que el
// usuario ve en pantalla es exactamente lo que contendrá el archivo.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const anio = Number(searchParams.get('anio')) || new Date().getUTCFullYear()
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
    return Response.json({ error: 'Año no válido' }, { status: 400 })
  }
  // trimestre: ausente, vacío o 0 = año completo; 1..4 = solo ese trimestre
  const trimParam = searchParams.get('trimestre')
  const trimestre = trimParam === null || trimParam.trim() === '' || trimParam === '0' ? 0 : Number(trimParam)
  if (!Number.isInteger(trimestre) || trimestre < 0 || trimestre > 4) {
    return Response.json({ error: 'Trimestre no válido' }, { status: 400 })
  }
  // criterio de medallas del anexo 3: por defecto solo activos;
  // con idsMedallas el administrador decide qué deportistas considerar
  const idsParam = searchParams.get('idsMedallas')
  const idsM = idsParam === null
    ? undefined
    : idsParam.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0).slice(0, 300)

  // misma fuente y el mismo orden que la generación del archivo (api/export)
  const desde = new Date(Date.UTC(anio, trimestre ? 3 * (trimestre - 1) : 0, 1))
  const hasta = new Date(Date.UTC(anio, trimestre ? 3 * trimestre : 12, 1))
  try {
    const [deps, res] = await Promise.all([
      db.deportista.findMany({ orderBy: [{ apellidoPaterno: 'asc' }, { apellidoMaterno: 'asc' }, { nombres: 'asc' }] }),
      db.resultado.findMany({
        where: { fecha: { gte: desde, lt: hasta } },
        include: { deportista: true },
        orderBy: { fecha: 'asc' },
      }),
    ])
    const datosDep = deps as unknown as DeportistaAnexo[]
    const datosRes: ResultadoAnexo[] = res.map((r) => ({
      deportistaId: r.deportistaId, fecha: r.fecha, competencia: r.competencia, prueba: r.prueba,
      sede: r.sede, puesto: r.puesto, nivel: r.nivel, dep: r.deportista as unknown as DeportistaAnexo,
    }))
    return Response.json({
      anio,
      trimestre,
      f210: datosF210(anio, datosDep, trimestre),
      anexo3: datosAnexo3(anio, datosDep, datosRes, idsM, trimestre),
      anexo4: datosAnexo4(anio, datosDep, trimestre),
    })
  } catch (e) {
    return respuestaErrorDB(e)
  }
}
