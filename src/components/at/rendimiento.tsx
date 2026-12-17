'use client'

// ANÁLISIS DE RENDIMIENTO — dos modos:
//   1. INDIVIDUAL: serie mensual por año, análisis integral («TODA LA TRAYECTORIA»),
//      comparación interanual, evolución por años, tendencia, consistencia y exportación.
//   2. COMPARAR: dashboard dedicado (comparador.tsx) — transfer box con arrastrar y soltar,
//      radar poligonal dinámico, evolución/barras, tabla con ranking e informe con IA.
import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Loader2 } from 'lucide-react'
import { Kpi, TituloSeccion, api, useDeportistas, BotonesExportar } from './ui-at'
import { TooltipEst, TooltipMarca, LeyendaLineas, GraficoBarras } from './charts'
import { MESES_ES, fmtFecha } from '@/lib/periodos'
import Comparador from './comparador'
import Trayectoria from './trayectoria'
import type { TrayectoriaDeportiva } from '@/lib/rendimiento'

type Resumen = { pruebas: string[]; anios: number[] }

type Analisis = {
  depId: number; nombre: string; categoria: string; sexo: string; prueba: string; unidad: string; anio: number; esTodos?: boolean
  nAnio: number; nHistorico: number
  pb: { marca: string; fecha: string; competencia: string; valor: number } | null
  mejorAnio: { marca: string; fecha: string; competencia: string; valor: number } | null
  progreso: number | null; pendiente: number | null; tendencia: string; cv: number | null; consistencia: string
  mejorPuestoAnio: number | null
  meses: { mes: number; mesNombre: string; n: number; mejorValor: number | null; mejorMarca: string | null; promedio: number | null; mejorPuesto: number | null; mejorCompetencia: string | null; mejorSede: string | null; mejorFecha: string | null }[]
  porAnio: { anio: number; valores: (number | null)[]; mejorMarca: string | null; mejorValor: number | null; n: number; detalle: ({ competencia: string; sede: string | null; marca: string; puesto: number | null } | null)[] }[]
  registros: { id: number; fecha: string; competencia: string; sede: string | null; nivel: string | null; marca: string; puesto: number | null; deltaPb: number | null }[]
  historico?: { id: number; fecha: string; competencia: string; sede: string | null; nivel: string | null; marca: string; puesto: number | null; deltaPb: number | null }[]
  serieHistorica?: { fecha: string; valor: number; marca: string; competencia: string; sede: string | null; puesto: number | null }[]
  analisis: string
}

// Variables que el usuario puede elegir para comparar en los gráficos
const VARIABLES = [
  { key: 'mejorValor', etiqueta: 'MEJOR MARCA' },
  { key: 'promedio', etiqueta: 'PROMEDIO' },
  { key: 'n', etiqueta: 'N° DE REGISTROS' },
  { key: 'mejorPuesto', etiqueta: 'MEJOR PUESTO' },
] as const
type VariableKey = (typeof VARIABLES)[number]['key']

const colorTend = (t: string) => (t === 'MEJORA' ? 'bg-green-100 text-green-800' : t === 'RETROCESO' ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-600')

// regresión lineal simple (y = a + b·x) sobre los puntos no nulos
function regresion(puntos: { x: number; y: number }[]): (x: number) => number | null {
  if (puntos.length < 2) return () => null
  const n = puntos.length
  const sx = puntos.reduce((a, p) => a + p.x, 0), sy = puntos.reduce((a, p) => a + p.y, 0)
  const sxy = puntos.reduce((a, p) => a + p.x * p.y, 0), sxx = puntos.reduce((a, p) => a + p.x * p.x, 0)
  const den = n * sxx - sx * sx
  if (den === 0) return () => null
  const b = (n * sxy - sx * sy) / den, a = (sy - b * sx) / n
  return (x: number) => Math.round((a + b * x) * 1000) / 1000
}

// «2025-03-14T…» → «mar 25»
const etiquetaFecha = (iso: string) => `${MESES_ES[Number(iso.slice(5, 7)) - 1].slice(0, 3)} ${iso.slice(2, 4)}`

// Δ% entre la mejor marca de dos años (positivo = mejora, en tiempo o en distancia)
const deltaAnio = (prev: number | null, cur: number | null, unidad: string): number | null => {
  if (prev == null || cur == null || prev === 0) return null
  return Math.round((unidad === 'seg' ? ((prev - cur) / prev) * 100 : ((cur - prev) / prev) * 100) * 10) / 10
}

export default function Rendimiento() {
  const { lista } = useDeportistas()
  const [modo, setModo] = useState<'individual' | 'comparar'>('individual')

  // ===== modo individual =====
  const [depId, setDepId] = useState('')
  const [prueba, setPrueba] = useState('')
  const [anio, setAnio] = useState(String(new Date().getUTCFullYear()))
  const [variable, setVariable] = useState<VariableKey>('mejorValor')
  const [resumen, setResumen] = useState<Resumen | null>(null)
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const [trayectoria, setTrayectoria] = useState<TrayectoriaDeportiva | null>(null)
  const [cargando, setCargando] = useState(false)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  useEffect(() => {
    if (!depId) { setResumen(null); setPrueba(''); setAnalisis(null); setTrayectoria(null); return }
    api<Resumen>(`/api/rendimiento?depId=${depId}`).then((r) => {
      setResumen(r)
      // por defecto se abre la vista integral: TODAS LAS PRUEBAS de la trayectoria del atleta
      setPrueba((p) => (r.pruebas.includes(p) && p !== '' ? p : 'TODAS'))
    }).catch(() => setResumen(null))
  }, [depId])

  useEffect(() => {
    if (!depId || !prueba) { setAnalisis(null); setTrayectoria(null); setErrorCarga(null); return }
    let vive = true
    setCargando(true)
    setErrorCarga(null)
    api<Analisis | TrayectoriaDeportiva>(`/api/rendimiento?depId=${depId}&prueba=${encodeURIComponent(prueba)}&anio=${anio}`)
      .then((a) => {
        if (!vive) return
        if (prueba === 'TODAS') { setTrayectoria(a as TrayectoriaDeportiva); setAnalisis(null) }
        else { setAnalisis(a as Analisis); setTrayectoria(null) }
      })
      .catch((e) => { if (vive) { setAnalisis(null); setTrayectoria(null); setErrorCarga(e instanceof Error ? e.message : 'Error de conexión con el servidor') } })
      .finally(() => { if (vive) setCargando(false) })
    return () => { vive = false }
  }, [depId, prueba, anio])

  const esTodos = anio === 'TODOS'

  // serie mensual del año para la variable elegida + línea de tendencia
  // (cada punto lleva la marca, puesto, competencia y lugar de la mejor marca del mes para el tooltip)
  const serieMes = (analisis?.meses ?? []).filter((m) => m.n > 0).map((m) => ({
    mes: m.mesNombre.slice(0, 3),
    valor: m[variable] as number | null,
    promedio: m.promedio,
    marca: m.mejorMarca,
    puesto: m.mejorPuesto,
    competencia: m.mejorCompetencia,
    sede: m.mejorSede,
    fecha: m.mejorFecha,
  }))
  const regresionSerie = regresion(serieMes.map((m, i) => ({ x: i, y: m.valor ?? 0 })).filter((p) => !isNaN(p.y)))
  const serieConTend = serieMes.map((m, i) => ({ ...m, tendencia: regresionSerie(i) }))

  // evolución histórica (modo integral): todas las marcas en orden cronológico + tendencia
  // (cada punto lleva puesto, competencia y sede para el tooltip rico)
  const serieHist = (analisis?.serieHistorica ?? []).map((p) => ({
    f: etiquetaFecha(p.fecha), fecha: p.fecha, valor: p.valor, marca: p.marca,
    competencia: p.competencia, sede: p.sede, puesto: p.puesto,
  }))
  const regresionHist = regresion(serieHist.map((_, i) => ({ x: i, y: serieHist[i].valor })))
  const histConTend = serieHist.map((p, i) => ({ ...p, tendencia: regresionHist(i) }))

  // comparación interanual (una línea por año)
  const filasAnios = MESES_ES.map((_, i) => {
    const fila: Record<string, string | number | null> = { mes: MESES_ES[i].slice(0, 3) }
    analisis?.porAnio.forEach((a) => { fila[String(a.anio)] = a.valores[i] })
    return fila
  })
  const aniosOrden = (analisis?.porAnio ?? []).map((a) => String(a.anio))

  const invertirEje = variable === 'mejorPuesto' // puesto 1 es mejor

  // tooltip de la comparación interanual: para cada año activo en el mes, la competencia,
  // sede, marca y puesto de su mejor marca de ese mes
  const TooltipInteranual = (props: { active?: boolean; payload?: { dataKey?: string | number; value?: number | string }[]; label?: string | number }) => {
    const { active, payload, label } = props
    if (!active || !payload?.length) return null
    const mesIdx = MESES_ES.findIndex((m) => m.slice(0, 3) === String(label))
    const items = payload.filter((it) => it.value != null)
    if (mesIdx < 0 || !items.length) return <TooltipEst />
    return (
      <div className="min-w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
        <p className="mb-1 font-bold uppercase tracking-wide text-red-900">{MESES_ES[mesIdx]}</p>
        <div className="space-y-1.5">
          {items.map((it) => {
            const serieAnio = analisis?.porAnio.find((a) => String(a.anio) === String(it.dataKey))
            const d = serieAnio?.detalle?.[mesIdx]
            if (!d) return null
            return (
              <div key={String(it.dataKey)} className="border-t border-slate-100 pt-1 first:border-none first:pt-0">
                <p className="font-bold text-red-900">AÑO {String(it.dataKey)}</p>
                <p className="text-base font-black leading-tight text-slate-900">{d.marca}</p>
                <div className="text-slate-600">
                  {d.puesto != null && <p><span className="font-semibold text-slate-400">Puesto: </span><b className="text-slate-800">{d.puesto}°</b></p>}
                  <p><span className="font-semibold text-slate-400">Competencia: </span><span className="font-medium text-slate-800">{d.competencia}</span></p>
                  {d.sede && <p><span className="font-semibold text-slate-400">Lugar: </span><span className="font-medium text-slate-800">{d.sede}</span></p>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // estilo compartido de ejes para los gráficos de líneas (limpio y legible en PC y celular)
  const ejeX = <XAxis dataKey="mes" axisLine={{ stroke: '#e2e8f0' }} tickLine={false} interval="preserveStartEnd" tick={{ fontSize: 11, fill: '#64748b' }} />
  const ejeY = (invertir: boolean) => <YAxis reversed={invertir} axisLine={false} tickLine={false} width={34} domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748b' }} />
  const grid = <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />

  const estiloModo = (m: 'individual' | 'comparar') => `px-3 py-2 text-xs font-bold ${modo === m ? 'bg-red-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`

  return (
    <div className="space-y-4">
      {/* ===== Modo + selectores ===== */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border">
          <button className={estiloModo('individual')} onClick={() => setModo('individual')}>ANÁLISIS INDIVIDUAL</button>
          <button className={estiloModo('comparar')} onClick={() => setModo('comparar')}>COMPARAR DEPORTISTAS</button>
        </div>
        {modo === 'individual' && (
          <>
            <select className="h-9 min-w-44 rounded-md border border-slate-300 bg-white px-3 text-sm" value={depId} onChange={(e) => setDepId(e.target.value)}>
              <option value="">— Deportista —</option>
              {lista.map((d) => <option key={d.id} value={d.id}>{d.apellidoPaterno} {d.apellidoMaterno} {d.nombres}</option>)}
            </select>
            <select className="h-9 min-w-36 rounded-md border border-slate-300 bg-white px-3 text-sm" value={prueba} onChange={(e) => setPrueba(e.target.value)} disabled={!resumen}>
              <option value="TODAS">TODAS LAS PRUEBAS (trayectoria)</option>
              {(resumen?.pruebas ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className="h-9 w-44 rounded-md border border-slate-300 bg-white px-3 text-sm" value={anio} onChange={(e) => setAnio(e.target.value)} disabled={!resumen}>
              <option value="TODOS">TODA LA TRAYECTORIA</option>
              {(resumen?.anios.length ? resumen.anios : [new Date().getUTCFullYear()]).map((a) => <option key={a} value={a}>AÑO {a}</option>)}
            </select>
            {(analisis || trayectoria) && (
              <span className="text-sm font-medium text-slate-600">
                {trayectoria ? `${trayectoria.nombre} · ${trayectoria.categoria} · ${trayectoria.esTodasPruebas ? 'TODAS LAS PRUEBAS' : trayectoria.pruebaFiltro}` : `${analisis?.nombre} · ${analisis?.categoria} · ${analisis?.prueba}`}
              </span>
            )}
            <div className="ml-auto">
              {(analisis || trayectoria) && (
                <BotonesExportar
                  params={{ tipo: 'rendimiento', depId: String(depId), prueba, anio }}
                  nombreBase={prueba === 'TODAS'
                    ? `TRAYECTORIA COMPLETA - ${trayectoria?.nombre ?? ''} - ${esTodos ? 'TODA LA TRAYECTORIA' : anio}`
                    : `ANALISIS DE RENDIMIENTO - ${analisis?.nombre ?? ''} - ${prueba} - ${esTodos ? 'TODA LA TRAYECTORIA' : anio}`}
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* ================= MODO INDIVIDUAL ================= */}
      {modo === 'individual' && (
        <>
          {!depId && <p className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500 shadow-sm">Selecciona un deportista para ver su análisis individual: por defecto se abre la TRAYECTORIA COMPLETA (todas sus pruebas y toda su trayectoria deportiva, con filtros por año y por prueba); también puedes estudiar una prueba concreta por mes y año.</p>}

          {depId && cargando && <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-red-800" /></div>}

          {depId && !cargando && errorCarga && !analisis && !trayectoria && <p className="rounded-xl border border-red-200 bg-red-50 p-8 text-center text-sm text-red-900 shadow-sm">{errorCarga}</p>}
          {depId && !cargando && !analisis && !trayectoria && !errorCarga && <p className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500 shadow-sm">El deportista no tiene registros suficientes para este análisis.</p>}

          {/* ===== VISTA INTEGRAL: TRAYECTORIA COMPLETA (todas las pruebas, filtros por año y prueba) ===== */}
          {trayectoria && !cargando && <Trayectoria datos={trayectoria} />}

          {analisis && !cargando && prueba !== 'TODAS' && (
            <>
              {/* ===== KPIs técnicos ===== */}
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
                <Kpi titulo="PB histórica" valor={analisis.pb?.marca ?? '—'} detalle={analisis.pb ? analisis.pb.fecha.slice(0, 10) : ''} />
                <Kpi titulo={esTodos ? 'Mejor histórica' : 'Mejor del año'} valor={analisis.mejorAnio?.marca ?? '—'} detalle={analisis.mejorAnio ? `${analisis.mejorAnio.competencia.slice(0, 24)}` : ''} />
                <Kpi titulo={esTodos ? 'Progreso histórico' : 'Progreso'} valor={analisis.progreso != null ? `${analisis.progreso > 0 ? '+' : ''}${analisis.progreso} %` : '—'} detalle="vs 1ª marca del periodo" />
                <Kpi titulo="Tendencia" valor={analisis.tendencia} detalle={analisis.pendiente != null ? `${analisis.pendiente > 0 ? '+' : ''}${analisis.pendiente} ${analisis.unidad === 'seg' ? 's' : 'm'}/mes` : ''} />
                <Kpi titulo="Consistencia" valor={analisis.consistencia} detalle={analisis.cv != null ? `CV ${analisis.cv} %` : ''} />
                <Kpi titulo="Participaciones" valor={analisis.nAnio} detalle={esTodos ? 'toda la trayectoria' : `${analisis.nHistorico} históricas`} />
                <Kpi titulo="Mejor puesto" valor={analisis.mejorPuestoAnio ?? '—'} detalle={esTodos ? 'toda la trayectoria' : `año ${analisis.anio}`} />
              </div>

              {/* ===== Análisis técnico (texto) ===== */}
              <div className="rounded-xl border border-l-4 border-l-red-800 bg-white p-4 text-sm leading-relaxed text-slate-700 shadow-sm">
                <TituloSeccion>{esTodos ? 'Análisis técnico integral (toda la trayectoria)' : 'Análisis técnico de rendimiento'}</TituloSeccion>
                {analisis.analisis}
                <p className="pt-1 text-[11px] text-slate-400">
                  {analisis.unidad === 'seg' ? 'En pruebas de tiempo (seg), una marca menor indica mejora.' : 'En pruebas de distancia (m), una marca mayor indica mejora.'}
                </p>
              </div>

              {/* ===== Selector de variable + gráfico mensual (solo modo año) ===== */}
              {!esTodos && (
                <div className="rounded-xl border bg-white p-4 shadow-sm">
                  <TituloSeccion accion={
                    <div className="flex overflow-hidden rounded-md border">
                      {VARIABLES.map((v) => (
                        <button key={v.key} className={`px-2.5 py-1.5 text-[11px] font-bold ${variable === v.key ? 'bg-red-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`} onClick={() => setVariable(v.key)}>
                          {v.etiqueta}
                        </button>
                      ))}
                    </div>
                  }>
                    Serie mensual {anio} — {VARIABLES.find((v) => v.key === variable)?.etiqueta.toLowerCase()} por mes
                  </TituloSeccion>
                  <div className="h-56 sm:h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={serieConTend} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
                        {grid}
                        {ejeX}
                        {ejeY(invertirEje)}
                        <TooltipMarca />
                        <Line type="monotone" dataKey="valor" name={VARIABLES.find((v) => v.key === variable)?.etiqueta} stroke="#b91c1c" strokeWidth={3} dot={{ r: 4, strokeWidth: 0, fill: '#b91c1c' }} connectNulls activeDot={{ r: 5 }} />
                        {variable === 'mejorValor' && <Line type="monotone" dataKey="promedio" name="Promedio del mes" stroke="#7c2d12" strokeWidth={2} strokeDasharray="6 3" dot={false} connectNulls />}
                        <Line type="monotone" dataKey="tendencia" name="Tendencia (regresión)" stroke="#0284c7" strokeWidth={2} dot={false} connectNulls strokeDasharray="2 4" />
                      </LineChart>
                    </ResponsiveContainer>
                    <LeyendaLineas items={[
                      { clave: VARIABLES.find((v) => v.key === variable)?.etiqueta ?? '', color: '#b91c1c' },
                      ...(variable === 'mejorValor' ? [{ clave: 'Promedio del mes', color: '#7c2d12' }] : []),
                      { clave: 'Tendencia (regresión)', color: '#0284c7' },
                    ]} />
                    <p className="pt-1 text-[11px] text-slate-400">Pasa el cursor por cada mes para ver la mejor marca lograda, el puesto, la competencia y su lugar (sede).</p>
                  </div>
                </div>
              )}

              {/* ===== Análisis integral: evolución histórica (todas las marcas) ===== */}
              {esTodos && (
                <div className="rounded-xl border bg-white p-4 shadow-sm">
                  <TituloSeccion>Evolución histórica — todas las marcas de {analisis.prueba} en orden cronológico</TituloSeccion>
                  <div className="h-56 sm:h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={histConTend} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
                        {grid}
                        <XAxis dataKey="f" axisLine={{ stroke: '#e2e8f0' }} tickLine={false} interval="preserveStartEnd" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis axisLine={false} tickLine={false} width={40} domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748b' }} />
                        <TooltipMarca />
                        <Line type="monotone" dataKey="valor" name="Marca" stroke="#b91c1c" strokeWidth={2.5} dot={{ r: 4, strokeWidth: 0, fill: '#b91c1c' }} connectNulls activeDot={{ r: 5 }} />
                        <Line type="monotone" dataKey="tendencia" name="Tendencia (regresión)" stroke="#0284c7" strokeWidth={2} dot={false} connectNulls strokeDasharray="2 4" />
                      </LineChart>
                    </ResponsiveContainer>
                    <LeyendaLineas items={[{ clave: 'Marca', color: '#b91c1c' }, { clave: 'Tendencia (regresión)', color: '#0284c7' }]} />
                  </div>
                  <p className="pt-1 text-[11px] text-slate-400">Cada punto es una marca registrada; pasa el cursor para ver la marca exacta, el puesto, la competencia y su lugar. Analiza la trayectoria completa sin importar el año.</p>
                </div>
              )}

              {/* ===== Comparación interanual ===== */}
              <div className="rounded-xl border bg-white p-4 shadow-sm">
                <TituloSeccion>Comparación interanual — mejor marca de cada mes por año</TituloSeccion>
                <div className="h-56 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={filasAnios} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
                      {grid}
                      {ejeX}
                      {ejeY(false)}
                      <TooltipInteranual />
                      {aniosOrden.map((a, i) => (
                        <Line key={a} type="monotone" dataKey={a} name={`AÑO ${a}`} stroke={['#b91c1c', '#ea580c', '#ca8a04', '#166534', '#57534e', '#0284c7'][i % 6]} strokeWidth={2.5} connectNulls dot={{ r: 3 }} activeDot={{ r: 5 }} />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                  <LeyendaLineas items={aniosOrden.map((a, i) => ({ clave: `AÑO ${a}`, color: ['#b91c1c', '#ea580c', '#ca8a04', '#166534', '#57534e', '#0284c7'][i % 6] }))} />
                  <p className="pt-1 text-[11px] text-slate-400">Pasa el cursor por cada mes para ver, por año, la mejor marca lograda con su competencia, lugar y puesto.</p>
                </div>
              </div>

              {/* ===== Evolución por años (tabla comparativa) ===== */}
              {analisis.porAnio.length > 0 && (
                <div className="rounded-xl border bg-white p-4 shadow-sm">
                  <TituloSeccion>Evolución por años — mejor marca, participaciones y variación respecto al año anterior</TituloSeccion>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-xs">
                      <thead>
                        <tr className="bg-red-50 text-left text-red-900">
                          {['AÑO', 'REGISTROS', 'MEJOR MARCA', 'Δ% vs AÑO ANTERIOR'].map((h) => <th key={h} className="border px-2 py-1.5 font-bold">{h}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {analisis.porAnio.map((a, i) => {
                          const prev = i > 0 ? analisis.porAnio[i - 1].mejorValor : null
                          const d = deltaAnio(prev, a.mejorValor, analisis.unidad)
                          return (
                            <tr key={a.anio} className={i % 2 ? 'bg-slate-50' : ''}>
                              <td className="border px-2 py-1.5 font-bold">{a.anio}</td>
                              <td className="border px-2 py-1.5 text-center">{a.n}</td>
                              <td className="border px-2 py-1.5 text-center font-bold text-red-900">{a.mejorMarca ?? '—'}</td>
                              <td className={`border px-2 py-1.5 text-center font-semibold ${d == null ? 'text-slate-400' : d > 0 ? 'text-green-700' : d === 0 ? 'text-slate-600' : 'text-red-700'}`}>
                                {d == null ? '—' : `${d > 0 ? '+' : ''}${d} %`}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="pt-1 text-[11px] text-slate-400">{analisis.unidad === 'seg' ? 'Δ% positivo = marca menor (mejora).' : 'Δ% positivo = marca mayor (mejora).'}</p>
                </div>
              )}

              {/* ===== Participaciones por mes ===== */}
              <div className="rounded-xl border bg-white p-4 shadow-sm">
                <TituloSeccion>Carga de competencias — registros por mes{esTodos ? ' (agregado de todas las temporadas)' : ` (${anio})`}</TituloSeccion>
                <GraficoBarras data={analisis.meses.map((m) => ({ clave: m.mesNombre.slice(0, 3), total: m.n }))} color="#b91c1c" alto="h-40 sm:h-44" ocultarCeros />
              </div>

              {/* ===== Tabla de registros (del año o histórica) ===== */}
              <div className="rounded-xl border bg-white p-4 shadow-sm">
                <TituloSeccion accion={<span className="text-[11px] font-semibold text-slate-500">{esTodos ? `${analisis.historico?.length ?? 0} registros históricos` : `${analisis.registros.length} registros en ${anio}`}</span>}>
                  {esTodos ? `Registros históricos — ${analisis.prueba} (Δ% respecto a la PB)` : `Registros del año — ${analisis.prueba} (Δ% respecto a la PB)`}
                </TituloSeccion>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-xs">
                    <thead>
                      <tr className="bg-red-50 text-left text-red-900">
                        {['N°', 'FECHA', 'COMPETENCIA', 'SEDE', 'NIVEL', 'MARCA', 'PUESTO', 'Δ vs PB'].map((h) => <th key={h} className="border px-2 py-1.5 font-bold">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {(esTodos ? (analisis.historico ?? []) : analisis.registros).length === 0 && <tr><td colSpan={8} className="py-6 text-center text-slate-500">{esTodos ? 'Sin registros históricos' : `Sin registros en el año ${anio}`}</td></tr>}
                      {(esTodos ? (analisis.historico ?? []) : analisis.registros).map((r, i) => (
                        <tr key={r.id} className={i % 2 ? 'bg-slate-50' : ''}>
                          <td className="border px-2 py-1.5 text-center">{i + 1}</td>
                          <td className="border px-2 py-1.5">{r.fecha.slice(0, 10)}</td>
                          <td className="border px-2 py-1.5">{r.competencia}</td>
                          <td className="border px-2 py-1.5 text-slate-600">{r.sede ?? '—'}</td>
                          <td className="border px-2 py-1.5 text-slate-600">{r.nivel ?? '—'}</td>
                          <td className="border px-2 py-1.5 text-center font-bold text-red-900">{r.marca}</td>
                          <td className="border px-2 py-1.5 text-center">{r.puesto ?? '—'}</td>
                          <td className={`border px-2 py-1.5 text-center font-semibold ${r.deltaPb != null && r.deltaPb > 0 ? 'text-slate-500' : r.deltaPb === 0 ? 'text-green-700' : 'text-green-700'}`}>
                            {r.deltaPb == null ? '—' : r.deltaPb === 0 ? 'PB' : `${r.deltaPb > 0 ? '+' : ''}${r.deltaPb} %`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ================= MODO COMPARAR (dashboard dedicado) ================= */}
      {modo === 'comparar' && <Comparador />}
    </div>
  )
}
