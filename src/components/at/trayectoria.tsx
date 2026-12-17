'use client'

// TRAYECTORIA COMPLETA DEL DEPORTISTA — análisis individual integral:
// TODAS sus pruebas y TODA su trayectoria deportiva, con filtros por año y por prueba
// (el filtro se aplica desde los selectores del encabezado del modo ANÁLISIS INDIVIDUAL).
// Los gráficos dinámicos muestran en el tooltip la marca (tiempo/distancia), el puesto,
// el nombre de la competencia y el lugar (sede) de cada punto.
import { useMemo, useState } from 'react'
import {
  LineChart, Line, XAxis, YAxis, ResponsiveContainer, CartesianGrid, ReferenceLine,
} from 'recharts'
import { TooltipMarca, LeyendaLineas, type PuntoMarca } from './charts'
import { Kpi, TituloSeccion, PALETA } from './ui-at'
import { MESES_ES, fmtFecha } from '@/lib/periodos'
import type { TrayectoriaDeportiva } from '@/lib/rendimiento'

// colores fijos de medallas para la tabla y las barras
const ORO = '#f59e0b', PLATA = '#94a3b8', BRONCE = '#ea580c', OTRAS = '#cbd5e1'

// «2025-03-14T…» → «mar 25» (etiqueta corta del eje X)
const etiquetaFecha = (iso: string) => `${MESES_ES[Number(iso.slice(5, 7)) - 1].slice(0, 3)} ${iso.slice(2, 4)}`

type DetallePunto = PuntoMarca & { valor: number }

// Tooltip del gráfico multi-prueba: muestra TODAS las series activas en la fecha del cursor,
// cada una con su marca real, puesto, competencia y sede.
function TooltipMultiPrueba(props: { active?: boolean; payload?: { dataKey?: string | number; value?: number | string; payload?: { fecha?: string; datos?: Record<string, DetallePunto> } }[]; modoPuesto?: boolean }) {
  const { active, payload, modoPuesto } = props
  const fila = active ? payload?.[0]?.payload : null
  if (!fila) return null
  const items = (payload ?? []).filter((it) => it.value != null && it.dataKey != null && fila.datos?.[String(it.dataKey)])
  if (!items.length) return null
  return (
    <div className="min-w-56 max-w-80 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-bold uppercase tracking-wide text-red-900">{fila.fecha ? fmtFecha(fila.fecha) : ''}</p>
      <div className="space-y-1.5">
        {items.map((it) => {
          const clave = String(it.dataKey)
          const d = fila.datos?.[clave]
          if (!d) return null
          return (
            <div key={clave} className="border-t border-slate-100 pt-1 first:border-none first:pt-0">
              <p className="font-bold text-red-900">{clave}</p>
              <p className="text-base font-black leading-tight text-slate-900">
                {d.marca ?? '—'}
                {!modoPuesto && <span className="ml-1 text-[11px] font-semibold text-slate-400">índice {Math.round(Number(it.value))}</span>}
              </p>
              <div className="text-slate-600">
                {d.puesto != null && <p><span className="font-semibold text-slate-400">Puesto: </span><b className="text-slate-800">{d.puesto}°</b></p>}
                {d.competencia && <p><span className="font-semibold text-slate-400">Competencia: </span><span className="font-medium text-slate-800">{d.competencia}</span></p>}
                {d.sede && <p><span className="font-semibold text-slate-400">Lugar: </span><span className="font-medium text-slate-800">{d.sede}</span></p>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function Trayectoria({ datos }: { datos: TrayectoriaDeportiva }) {
  const t = datos
  const [pruebaGrafico, setPruebaGrafico] = useState<string>('')

  const seriesConDatos = t.series.filter((s) => s.puntos.length > 0)
  const pbDe = (prueba: string) => t.pruebas.find((p) => p.prueba === prueba)?.pb ?? null
  const serieSel = seriesConDatos.find((s) => s.prueba === pruebaGrafico) ?? seriesConDatos[0]

  // filas combinadas por fecha exacta: cada serie aporta su valor (índice o puesto) y su detalle
  const { filasIndice, filasPuestos, maxPuesto } = useMemo(() => {
    const fechas = [...new Set(seriesConDatos.flatMap((s) => s.puntos.map((p) => p.fecha)))].sort()
    let maxP = 1
    const filasIndice: Record<string, unknown>[] = []
    const filasPuestos: Record<string, unknown>[] = []
    for (const f of fechas) {
      const fi: Record<string, unknown> = { fecha: f, f: etiquetaFecha(f) }
      const fp: Record<string, unknown> = { fecha: f, f: etiquetaFecha(f) }
      const det: Record<string, DetallePunto> = {}
      for (const s of seriesConDatos) {
        const p = s.puntos.find((x) => x.fecha === f)
        if (!p) continue
        const pb = pbDe(s.prueba)
        const idx = pb && pb.valor > 0
          ? Math.round((s.unidad === 'seg' ? (pb.valor / p.valor) * 100 : (p.valor / pb.valor) * 100) * 10) / 10
          : null
        fi[s.prueba] = idx
        fp[s.prueba] = p.puesto
        if (p.puesto && p.puesto > maxP) maxP = p.puesto
        det[s.prueba] = { marca: p.marca, puesto: p.puesto, competencia: p.competencia, sede: p.sede, fecha: p.fecha, valor: p.valor }
      }
      fi.datos = det
      fp.datos = det
      filasIndice.push(fi)
      filasPuestos.push(fp)
    }
    return { filasIndice, filasPuestos, maxPuesto: maxP }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t])

  const hayVariasPruebas = seriesConDatos.length > 1
  const unaSolaPrueba = seriesConDatos.length === 1

  // eje X compartido para los gráficos cronológicos
  const ejeXFechas = (
    <XAxis dataKey="f" axisLine={{ stroke: '#e2e8f0' }} tickLine={false} interval="preserveStartEnd"
      tick={{ fontSize: 10, fill: '#64748b' }} height={26} />
  )
  const grid = <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />

  // puntos del gráfico de marca real de la prueba seleccionada (escala verdadera)
  const puntosMarcaReal = (serieSel?.puntos ?? []).map((p) => ({
    f: etiquetaFecha(p.fecha), fecha: p.fecha, valor: p.valor, marca: p.marca,
    puesto: p.puesto, competencia: p.competencia, sede: p.sede,
  }))

  return (
    <div className="space-y-4">
      {/* ===== Cabecera del deportista ===== */}
      <div className="rounded-xl border border-l-4 border-l-red-800 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-lg font-black tracking-tight text-slate-900">{t.nombre}</h2>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${t.estado === 'ACTIVO' ? 'bg-green-100 text-green-800' : t.estado === 'RETIRADO' ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800'}`}>{t.estado}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-900">{t.categoria}</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5">{t.sexo === 'FEMENINO' ? 'FEMENINO' : 'MASCULINO'}</span>
          {t.edad != null && <span className="rounded-full bg-slate-100 px-2 py-0.5">{t.edad} años</span>}
          {t.pruebaPrincipal && <span className="rounded-full bg-slate-100 px-2 py-0.5">Prueba principal: {t.pruebaPrincipal}</span>}
          <span className="rounded-full bg-slate-100 px-2 py-0.5">{t.deporte} · {t.modalidad}</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5">Procede de {t.procedencia}</span>
          {t.entrenador && <span className="rounded-full bg-slate-100 px-2 py-0.5">Entrenador: {t.entrenador}</span>}
          {t.fechaIngreso && <span className="rounded-full bg-slate-100 px-2 py-0.5">Ingreso al CAR: {fmtFecha(t.fechaIngreso)}</span>}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {t.esTodosAnios ? 'Toda la trayectoria deportiva' : `Temporada ${t.anio}`} · {t.esTodasPruebas ? 'todas las pruebas' : t.pruebaFiltro} ·
          registros entre {t.kpis.primeraFecha ? fmtFecha(t.kpis.primeraFecha) : '—'} y {t.kpis.ultimaFecha ? fmtFecha(t.kpis.ultimaFecha) : '—'}
        </p>
      </div>

      {/* ===== KPIs del periodo ===== */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi titulo="Años en actividad" valor={t.kpis.aniosActivos} detalle="temporadas con registros" />
        <Kpi titulo="Competencias" valor={t.kpis.totalRegistros} detalle={`${t.kpis.competenciasUnicas} competencias únicas`} />
        <Kpi titulo="Pruebas disputadas" valor={t.kpis.pruebasDisputadas} detalle={t.esTodasPruebas ? 'en el periodo filtrado' : t.pruebaFiltro} />
        <Kpi titulo="Marcas registradas" valor={t.kpis.marcasValidas} detalle={`${t.kpis.totalRegistros - t.kpis.marcasValidas} sin marca válida`} />
        <Kpi titulo="PB conseguidas" valor={t.kpis.pbs} detalle="marcas personales en el periodo" />
        <Kpi titulo="Medallas" valor={t.kpis.medallas.total} detalle={`${t.kpis.medallas.oro} oro · ${t.kpis.medallas.plata} plata · ${t.kpis.medallas.bronce} bronce`} />
        <Kpi titulo="Mejor puesto" valor={t.kpis.mejorPuesto ?? '—'} detalle="en el periodo filtrado" />
        <Kpi titulo="Máximo nivel" valor={t.kpis.nivelMaximo ?? '—'} detalle="competencia más importante" />
      </div>

      {/* ===== Análisis técnico integral ===== */}
      <div className="rounded-xl border border-l-4 border-l-red-800 bg-white p-4 text-sm leading-relaxed text-slate-700 shadow-sm">
        <TituloSeccion>{t.esTodosAnios ? 'Análisis integral de la trayectoria' : `Análisis de la temporada ${t.anio}`}</TituloSeccion>
        {t.analisis}
      </div>

      {/* ===== Gráfico 1: índice de rendimiento — todas las pruebas normalizadas ===== */}
      {seriesConDatos.length > 0 && (
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <TituloSeccion>Evolución de todas las pruebas — índice de rendimiento (100 = su marca personal)</TituloSeccion>
          <div className="h-64 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={filasIndice} margin={{ top: 8, right: 14, bottom: 0, left: -14 }}>
                {grid}
                {ejeXFechas}
                <YAxis axisLine={false} tickLine={false} width={40} domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748b' }} />
                <ReferenceLine y={100} stroke="#94a3b8" strokeDasharray="6 4" label={{ value: 'PB', position: 'right', fontSize: 10, fill: '#64748b' }} />
                {(hayVariasPruebas ? (
                  <TooltipMultiPrueba />
                ) : (
                  <TooltipMarca mostrarPrueba />
                ))}
                {seriesConDatos.map((s, i) => (
                  <Line key={s.prueba} type="monotone" dataKey={s.prueba} name={s.prueba}
                    stroke={PALETA[i % PALETA.length]} strokeWidth={2.5}
                    dot={{ r: 4, strokeWidth: 0, fill: PALETA[i % PALETA.length] }} activeDot={{ r: 6 }}
                    connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <LeyendaLineas items={seriesConDatos.map((s, i) => ({ clave: s.prueba, color: PALETA[i % PALETA.length] }))} />
          <p className="pt-1 text-[11px] text-slate-400">
            Cada punto es una marca registrada. El índice compara cada marca con la mejor marca personal (PB) de su prueba:
            100 = igualar la PB, más de 100 = superarla. Pasa el cursor para ver la marca exacta, el puesto, la competencia y el lugar.
          </p>
        </div>
      )}

      {/* ===== Gráfico 2: puestos por competencia (todas las pruebas) ===== */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <TituloSeccion>Puestos por competencia — {t.esTodasPruebas ? 'todas las pruebas' : t.pruebaFiltro} (el 1° aparece arriba)</TituloSeccion>
        <div className="h-64 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={filasPuestos} margin={{ top: 8, right: 14, bottom: 0, left: -14 }}>
              {grid}
              {ejeXFechas}
              <YAxis reversed allowDecimals={false} domain={[maxPuesto + 0.6, 0.6]} axisLine={false} tickLine={false} width={34}
                tick={{ fontSize: 11, fill: '#64748b' }} />
              {hayVariasPruebas ? <TooltipMultiPrueba modoPuesto /> : <TooltipMarca mostrarPrueba />}
              {seriesConDatos.map((s, i) => (
                <Line key={s.prueba} type="stepAfter" dataKey={s.prueba} name={s.prueba}
                  stroke={PALETA[i % PALETA.length]} strokeWidth={2}
                  dot={{ r: 4, strokeWidth: 0, fill: PALETA[i % PALETA.length] }} activeDot={{ r: 6 }}
                  connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <LeyendaLineas items={seriesConDatos.map((s, i) => ({ clave: s.prueba, color: PALETA[i % PALETA.length] }))} />
        <p className="pt-1 text-[11px] text-slate-400">
          Cada punto es una competencia; el eje está invertido para que el mejor puesto quede arriba. El tooltip muestra la marca lograda,
          la competencia y su lugar. Los registros sin puesto informado no se dibujan.
        </p>
      </div>

      {/* ===== Gráfico 3: marcas reales de una prueba (zoom con escala verdadera) ===== */}
      {serieSel && (
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <TituloSeccion accion={
            <div className="flex flex-wrap gap-1">
              {seriesConDatos.map((s) => (
                <button key={s.prueba}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${serieSel.prueba === s.prueba ? 'bg-red-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  onClick={() => setPruebaGrafico(s.prueba)}>
                  {s.prueba}
                </button>
              ))}
            </div>
          }>
            Marcas de {serieSel.prueba} — valores reales ({serieSel.unidad === 'seg' ? 'segundos, menor es mejor' : 'metros, mayor es mejor'})
          </TituloSeccion>
          <div className="h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={puntosMarcaReal} margin={{ top: 8, right: 14, bottom: 0, left: -14 }}>
                {grid}
                {ejeXFechas}
                <YAxis reversed={serieSel.unidad === 'seg'} axisLine={false} tickLine={false} width={44} domain={['auto', 'auto']}
                  tick={{ fontSize: 11, fill: '#64748b' }} />
                <TooltipMarca />
                <Line type="monotone" dataKey="valor" name="Marca" stroke="#b91c1c" strokeWidth={2.5}
                  dot={{ r: 4, strokeWidth: 0, fill: '#b91c1c' }} activeDot={{ r: 6 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="pt-1 text-[11px] text-slate-400">
            Zoom sobre una prueba con su escala real. {unaSolaPrueba ? '' : 'Elige otra prueba con los botones del título.'} El tooltip muestra la marca, el puesto, la competencia y el lugar.
          </p>
        </div>
      )}

      {/* ===== Gráfico 4: carga y medallas por año ===== */}
      {t.porAnio.length > 1 && (
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <TituloSeccion>Temporadas — registros, competencias y medallas por año</TituloSeccion>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <thead><tr className="bg-red-50 text-left text-red-900">
                  {['AÑO', 'REGISTROS', 'COMPETENCIAS', 'MEJOR MARCA', 'ORO', 'PLATA', 'BRONCE'].map((h) => <th key={h} className="border px-2 py-1.5 font-bold">{h}</th>)}
                </tr></thead>
                <tbody>
                  {t.porAnio.map((a, i) => (
                    <tr key={a.anio} className={i % 2 ? 'bg-slate-50' : ''}>
                      <td className="border px-2 py-1.5 font-bold">{a.anio}</td>
                      <td className="border px-2 py-1.5 text-center">{a.registros}</td>
                      <td className="border px-2 py-1.5 text-center">{a.competencias}</td>
                      <td className="border px-2 py-1.5 text-center font-bold text-red-900">{a.mejorMarca ?? '—'}</td>
                      <td className="border px-2 py-1.5 text-center font-semibold" style={{ color: ORO }}>{a.oro || ''}</td>
                      <td className="border px-2 py-1.5 text-center font-semibold" style={{ color: PLATA }}>{a.plata || ''}</td>
                      <td className="border px-2 py-1.5 text-center font-semibold" style={{ color: BRONCE }}>{a.bronce || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={t.porAnio.map((a) => ({ anio: String(a.anio), registros: a.registros, medallas: a.oro + a.plata + a.bronce }))}
                  margin={{ top: 8, right: 14, bottom: 0, left: -18 }}>
                  {grid}
                  <XAxis dataKey="anio" axisLine={{ stroke: '#e2e8f0' }} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} domain={[0, (max: number) => max + 1]} axisLine={false} tickLine={false} width={30} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Line type="monotone" dataKey="registros" name="Registros" stroke="#b91c1c" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="medallas" name="Medallas" stroke={ORO} strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
              <LeyendaLineas items={[{ clave: 'Registros por año', color: '#b91c1c' }, { clave: 'Medallas por año', color: ORO }]} />
            </div>
          </div>
        </div>
      )}

      {/* ===== Tabla: marcas personales por prueba ===== */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <TituloSeccion accion={<span className="text-[11px] font-semibold text-slate-500">la PB se calcula sobre toda la trayectoria del atleta</span>}>
          Marcas personales (PB) por prueba {t.esTodasPruebas ? '' : `— ${t.pruebaFiltro}`}
        </TituloSeccion>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead><tr className="bg-red-50 text-left text-red-900">
              {['PRUEBA', 'UNIDAD', 'PB', 'FECHA PB', 'COMPETENCIA PB', 'LUGAR', 'PUESTO', 'REGISTROS', 'MEDALLAS DEL PERIODO'].map((h) => <th key={h} className="border px-2 py-1.5 font-bold">{h}</th>)}
            </tr></thead>
            <tbody>
              {t.pruebas.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-slate-500">Sin registros con los filtros seleccionados</td></tr>}
              {t.pruebas.map((p, i) => (
                <tr key={p.prueba} className={i % 2 ? 'bg-slate-50' : ''}>
                  <td className="border px-2 py-1.5 font-semibold">{p.prueba}</td>
                  <td className="border px-2 py-1.5 text-center">{p.unidad === 'seg' ? 'TIEMPO' : 'DISTANCIA'}</td>
                  <td className="border px-2 py-1.5 text-center font-bold text-red-900">{p.pb?.marca ?? '—'}</td>
                  <td className="border px-2 py-1.5 text-center">{p.pb ? fmtFecha(p.pb.fecha) : '—'}</td>
                  <td className="border px-2 py-1.5">{p.pb?.competencia ?? '—'}</td>
                  <td className="border px-2 py-1.5 text-slate-600">{p.pb?.sede ?? '—'}</td>
                  <td className="border px-2 py-1.5 text-center">{p.pb?.puesto ?? '—'}</td>
                  <td className="border px-2 py-1.5 text-center">{p.n}</td>
                  <td className="border px-2 py-1.5">
                    <span className="inline-flex gap-1.5 text-[10px] font-bold">
                      {p.medallas.oro > 0 && <span className="rounded-full px-1.5 py-0.5 text-white" style={{ background: ORO }}>{p.medallas.oro} ORO</span>}
                      {p.medallas.plata > 0 && <span className="rounded-full px-1.5 py-0.5 text-white" style={{ background: PLATA }}>{p.medallas.plata} PLATA</span>}
                      {p.medallas.bronce > 0 && <span className="rounded-full px-1.5 py-0.5 text-white" style={{ background: BRONCE }}>{p.medallas.bronce} BRONCE</span>}
                      {p.medallas.oro + p.medallas.plata + p.medallas.bronce === 0 && <span className="text-slate-400">—</span>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===== Tabla: todos los registros del filtro ===== */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <TituloSeccion accion={<span className="text-[11px] font-semibold text-slate-500">{t.registros.length} registros en el periodo</span>}>
          Todos los registros — {t.esTodasPruebas ? 'todas las pruebas' : t.pruebaFiltro} · {t.esTodosAnios ? 'toda la trayectoria' : `año ${t.anio}`} (Δ% respecto a la PB de cada prueba)
        </TituloSeccion>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead><tr className="bg-red-50 text-left text-red-900">
              {['N°', 'FECHA', 'PRUEBA', 'COMPETENCIA', 'LUGAR', 'NIVEL', 'MARCA', 'PUESTO', 'Δ vs PB'].map((h) => <th key={h} className="sticky top-0 border bg-red-50 px-2 py-1.5 font-bold">{h}</th>)}
            </tr></thead>
            <tbody>
              {t.registros.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-slate-500">Sin registros con los filtros seleccionados</td></tr>}
              {[...t.registros].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((r, i) => (
                <tr key={r.id} className={i % 2 ? 'bg-slate-50' : ''}>
                  <td className="border px-2 py-1.5 text-center">{i + 1}</td>
                  <td className="border px-2 py-1.5 whitespace-nowrap">{fmtFecha(r.fecha)}</td>
                  <td className="border px-2 py-1.5 font-medium">{r.prueba}</td>
                  <td className="border px-2 py-1.5">
                    {r.competencia}
                    {r.esPb && <span className="ml-1 rounded bg-red-800 px-1 py-0.5 text-[9px] font-bold text-white">PB</span>}
                  </td>
                  <td className="border px-2 py-1.5 text-slate-600">{r.sede ?? '—'}</td>
                  <td className="border px-2 py-1.5 text-slate-600">{r.nivel ?? '—'}</td>
                  <td className="border px-2 py-1.5 text-center font-bold text-red-900">{r.marca}</td>
                  <td className="border px-2 py-1.5 text-center font-semibold">
                    {r.puesto != null ? (
                      <span className={
                        r.puesto === 1 ? 'rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-800'
                          : r.puesto === 2 ? 'rounded-full bg-slate-200 px-1.5 py-0.5 text-slate-700'
                            : r.puesto === 3 ? 'rounded-full bg-orange-100 px-1.5 py-0.5 text-orange-800'
                              : ''
                      }>{r.puesto}°</span>
                    ) : '—'}
                  </td>
                  <td className={`border px-2 py-1.5 text-center font-semibold ${r.deltaPb == null ? 'text-slate-400' : r.deltaPb === 0 ? 'text-green-700' : r.deltaPb < 0 ? 'text-green-700' : 'text-slate-500'}`}>
                    {r.deltaPb == null ? '—' : r.deltaPb === 0 ? 'PB' : `${r.deltaPb > 0 ? '+' : ''}${r.deltaPb} %`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="pt-1 text-[11px] text-slate-400">Δ% negativo (verde) = por debajo de la PB en pruebas de tiempo o por encima en distancias, es decir, cerca o mejor que su marca personal. Se listan primero los registros más recientes.</p>
      </div>
    </div>
  )
}
