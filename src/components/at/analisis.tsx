'use client'

// ANÁLISIS DEPORTIVO — panel de población por periodo + análisis de rendimiento técnico
import { useEffect, useState } from 'react'
import { Loader2, Table2, Medal, Trophy } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Kpi, TituloSeccion, api, cuerpoIA, SelectorMes, BotonesExportar, BotonIA, PALETA, PALETA_SEXO } from './ui-at'
import { GraficoBarras, GraficoDonut } from './charts'
import type { TipoPeriodo } from '@/lib/periodos'
import Rendimiento from './rendimiento'
import AnalisisMarcas from './analisis-marcas'

type Estad = {
  etiqueta: string; activos: number; pad: number; ingresos: number; resultados: number
  stale?: boolean
  medallas: { oro: number; plata: number; bronce: number; total: number }
  medallasPorDeportista?: MedallasDep[]
  porCategoria: { clave: string; total: number }[]
  porSexo: { clave: string; total: number }[]
  porDeporte: { clave: string; total: number }[]
  porModalidad: { clave: string; total: number }[]
  porEspecialidad: { clave: string; total: number }[]
  resultadosPorMes: { mes: string; total: number }[]
  mejores: { deportistaId: number; nombre: string; categoria: string; sexo: string; prueba: string; marca: string; fecha: string; competencia: string; mejora: number | null }[]
  detalle: { fecha: string; nombre: string; categoria: string; prueba: string; marca: string; puesto: number | null; competencia: string; nivel: string | null }[]
}

// desglose de medallas por deportista dentro del periodo (servidor)
type MedallasDep = {
  id: number; nombre: string; categoria: string; activo: boolean; retirado: boolean
  oro: number; plata: number; bronce: number; total: number
}

// colores fijos de medallas (mismos que la trayectoria)
const ORO = '#f59e0b', PLATA = '#94a3b8', BRONCE = '#ea580c'

export default function Analisis() {
  const [tipo, setTipo] = useState<TipoPeriodo>('MENSUAL')
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7))
  const ref = tipo === 'ANUAL' ? mes.slice(0, 4) : mes
  const [est, setEst] = useState<Estad | null>(null)
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [informe, setInforme] = useState('')
  const [iaCargando, setIaCargando] = useState(false)
  // deportistas que el administrador CONSIDERA para las medallas del periodo:
  // por defecto solo los activos; puede incluir o excluir cualquiera de la lista
  const [idsMedallas, setIdsMedallas] = useState<number[]>([])

  const activosConMedalla = (e: Estad) => (e.medallasPorDeportista ?? []).filter((x) => x.activo && !x.retirado).map((x) => x.id)

  useEffect(() => {
    setCargando(true)
    setErrorCarga(null)
    api<Estad>(`/api/estadisticas?tipo=${tipo}&ref=${ref}`)
      .then(setEst)
      .catch((e) => { setEst(null); setErrorCarga(e instanceof Error ? e.message : 'Error de conexión con el servidor') })
      .finally(() => setCargando(false))
    setInforme('')
  }, [tipo, ref])

  // al cargar/cambiar de periodo la selección vuelve a su valor por defecto: solo activos
  useEffect(() => {
    if (est) setIdsMedallas(activosConMedalla(est))
  }, [est])

  const generarInforme = async () => {
    setIaCargando(true)
    try {
      // el informe refleja exactamente los deportistas que la pantalla considera:
      // sin selección del servidor se usa el mismo conjunto de la vista
      const cuerpo: Record<string, unknown> = { tipo: 'informe_analisis', tipoPeriodo: tipo, ref }
      if (est?.medallasPorDeportista) cuerpo.idsMedallas = idsMedallas
      const r = await api<{ texto: string }>('/api/ia', { method: 'POST', body: cuerpoIA(cuerpo) })
      setInforme(r.texto)
    } catch (e) {
      setInforme(`No se pudo generar el informe IA: ${e instanceof Error ? e.message : 'error'}`)
    } finally { setIaCargando(false) }
  }

  // medallas que la pantalla muestra: suma de los deportistas considerados
  const considerar = new Set(idsMedallas)
  const medVista = (() => {
    const base = { oro: 0, plata: 0, bronce: 0 }
    if (!est?.medallasPorDeportista) return est ? est.medallas : { ...base, total: 0 }
    est.medallasPorDeportista.forEach((x) => {
      if (!considerar.has(x.id)) return
      base.oro += x.oro; base.plata += x.plata; base.bronce += x.bronce
    })
    return { ...base, total: base.oro + base.plata + base.bronce }
  })()

  const params = { tipo: 'analisis', tipoPeriodo: tipo, periodo: ref, ...(est?.medallasPorDeportista ? { idsMedallas: idsMedallas.join(',') } : {}) }
  // etiquetas cortas de mes para el eje X cuando hay varios meses ("NOVIEMBRE 2026" → "NOV")
  const cortoMes = (v: string) => v.split(' ')[0].slice(0, 3)

  return (
    <Tabs defaultValue="poblacion">
      <TabsList className="mb-4 flex h-auto flex-wrap gap-1 bg-white p-1 shadow-sm">
        <TabsTrigger value="poblacion" className="data-[state=active]:bg-red-800 data-[state=active]:text-white">Población y periodo</TabsTrigger>
        <TabsTrigger value="rendimiento" className="data-[state=active]:bg-red-800 data-[state=active]:text-white">Rendimiento por deportista</TabsTrigger>
        <TabsTrigger value="marcas" className="data-[state=active]:bg-red-800 data-[state=active]:text-white">Análisis por marcas</TabsTrigger>
      </TabsList>

      <TabsContent value="rendimiento"><Rendimiento /></TabsContent>
      <TabsContent value="marcas"><AnalisisMarcas /></TabsContent>

      <TabsContent value="poblacion">
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border">
          {(['MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'ANUAL'] as const).map((t) => (
            <button key={t} className={`px-3 py-2 text-xs font-bold ${tipo === t ? 'bg-red-800 text-white' : 'bg-white text-slate-600'}`} onClick={() => setTipo(t)}>
              {t === 'MENSUAL' ? 'MES' : t === 'BIMESTRAL' ? 'BIMESTRE' : t === 'TRIMESTRAL' ? 'TRIMESTRE' : 'AÑO'}
            </button>
          ))}
        </div>
        {tipo === 'ANUAL' ? <SelectorMes valor={mes} onChange={setMes} incluirAnio /> : <SelectorMes valor={mes} onChange={setMes} />}
        {est && <span className="text-sm font-medium text-slate-600">{est.etiqueta}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <BotonIA onClick={generarInforme} cargando={iaCargando}><Table2 className="h-4 w-4" /> Informe técnico IA</BotonIA>
          <BotonesExportar params={params} nombreBase={`ANALISIS DEPORTIVO - ${est?.etiqueta ?? ref}`} />
        </div>
      </div>

      {cargando ? (
        <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-red-800" /></div>
      ) : !est ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 shadow-sm">
          <p className="font-bold">No se pudo calcular el análisis.</p>
          {errorCarga && <p className="mt-2 leading-relaxed">{errorCarga}</p>}
          <p className="mt-2 text-xs text-red-700">Intente de nuevo en unos minutos; si el mensaje persiste, revise la conexión con la base de datos.</p>
        </div>
      ) : (
        <>
          {est.stale && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <b>Cuota diaria de Firestore agotada:</b> se muestran los últimos datos guardados en caché.
              El análisis se volverá a calcular automáticamente cuando Google restablezca la cuota (3:00 a. m., hora de Lima).
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi titulo="Deportistas activos" valor={est.activos} />
            <Kpi titulo="Con seguro PAD" valor={est.pad} detalle={`${est.activos ? Math.round((est.pad / est.activos) * 100) : 0} %`} />
            <Kpi titulo="Ingresos del periodo" valor={est.ingresos} />
            <Kpi titulo="Resultados registrados" valor={est.resultados} />
          </div>

          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <TituloSeccion>Medallas del periodo</TituloSeccion>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([
                { k: 'oro', n: 'ORO', v: medVista.oro, chip: 'bg-amber-50 text-amber-800 border-amber-300', ic: 'text-amber-500' },
                { k: 'plata', n: 'PLATA', v: medVista.plata, chip: 'bg-slate-100 text-slate-700 border-slate-300', ic: 'text-slate-400' },
                { k: 'bronce', n: 'BRONCE', v: medVista.bronce, chip: 'bg-orange-50 text-orange-800 border-orange-300', ic: 'text-orange-600' },
                { k: 'total', n: 'TOTALES', v: medVista.total, chip: 'bg-red-50 text-red-900 border-red-300', ic: 'text-red-800' },
              ] as const).map((m) => (
                <div key={m.k} className={`flex items-center gap-3 rounded-lg border p-3 ${m.chip}`}>
                  {m.k === 'total' ? <Trophy className={`h-8 w-8 shrink-0 ${m.ic}`} /> : <Medal className={`h-8 w-8 shrink-0 ${m.ic}`} />}
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide">{m.n}</p>
                    <p className="text-2xl font-bold leading-tight">{m.v}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Se cuentan los resultados del periodo con puesto registrado: 1° = oro, 2° = plata, 3° = bronce.
              Por defecto <b>solo suman los deportistas activos</b>; el administrador puede considerar otros deportistas en la lista siguiente.
            </p>

            {est.medallasPorDeportista && est.medallasPorDeportista.length > 0 && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Deportistas que suman medallas ({idsMedallas.length} de {est.medallasPorDeportista.length} considerados)</p>
                  <div className="ml-auto flex gap-1">
                    {([
                      { n: 'Solo activos', a: () => setIdsMedallas(activosConMedalla(est)) },
                      { n: 'Todos', a: () => setIdsMedallas(est.medallasPorDeportista!.map((x) => x.id)) },
                      { n: 'Ninguno', a: () => setIdsMedallas([]) },
                    ] as const).map((b) => (
                      <button key={b.n} onClick={b.a} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:border-red-300 hover:text-red-900">{b.n}</button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-1 sm:grid-cols-2">
                  {est.medallasPorDeportista.map((x) => (
                    <label key={x.id} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={considerar.has(x.id)}
                        onChange={(e) => setIdsMedallas((v) => e.target.checked ? [...v, x.id] : v.filter((i) => i !== x.id))}
                        className="h-3.5 w-3.5 shrink-0 accent-red-800"
                      />
                      <span className="font-medium text-slate-800">{x.nombre}</span>
                      <span className="text-slate-400">{x.categoria}</span>
                      {(!x.activo || x.retirado) && (
                        <span className="rounded bg-red-100 px-1 py-0.5 text-[10px] font-bold text-red-800">{x.retirado ? 'RETIRADO' : 'INACTIVO'}</span>
                      )}
                      <span className="ml-auto flex shrink-0 gap-1">
                        {x.oro > 0 && <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: ORO }}>{x.oro} ORO</span>}
                        {x.plata > 0 && <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: PLATA }}>{x.plata} PLATA</span>}
                        {x.bronce > 0 && <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: BRONCE }}>{x.bronce} BRONCE</span>}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  La selección aplica a las tarjetas de arriba, al informe técnico IA y a la exportación XLSX/PDF del análisis.
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <TituloSeccion>Deportistas por categoría</TituloSeccion>
              <GraficoBarras data={est.porCategoria} colores={PALETA} alto="h-52 sm:h-56" />
            </div>
            {/* Dos donas independientes (sexo y deporte): cada dimensión conserva su propia escala 100 % */}
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <TituloSeccion>Distribución por sexo y deporte</TituloSeccion>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <GraficoDonut data={est.porSexo.map((x) => ({ clave: x.clave, total: x.total, color: PALETA_SEXO[x.clave] ?? PALETA[0] }))} alto="h-36 sm:h-44" etiquetaCentro="deportistas" />
                  <p className="pt-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400">Sexo</p>
                </div>
                <div>
                  <GraficoDonut data={est.porDeporte.map((x, i) => ({ clave: x.clave, total: x.total, color: PALETA[i % PALETA.length] }))} alto="h-36 sm:h-44" etiquetaCentro="deportistas" />
                  <p className="pt-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400">Deporte</p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <TituloSeccion>Resultados registrados por mes</TituloSeccion>
            <GraficoBarras data={est.resultadosPorMes.map((r) => ({ clave: r.mes, total: r.total }))} color="#b91c1c" alto="h-48 sm:h-52" formatoX={cortoMes} ocultarCeros />
          </div>

          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <TituloSeccion>Resultados por especialidad</TituloSeccion>
            <GraficoBarras data={est.porEspecialidad} colores={PALETA} alto="h-44 sm:h-48" />
            <p className="mt-2 text-xs text-slate-500">Cada resultado se clasifica por la especialidad de su prueba estandarizada (velocidad, medio fondo, marcha, lanzamientos…). Las pruebas fuera del catálogo aparecen como OTRAS.</p>
          </div>

          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <TituloSeccion>Cuadro estadístico: mejores marcas del periodo</TituloSeccion>
            <div className="max-h-96 overflow-auto">
              <table className="w-full min-w-[760px] text-xs">
                <thead><tr className="bg-red-50">
                  {['N°', 'APELLIDOS Y NOMBRES', 'CATEG.', 'SEXO', 'PRUEBA', 'MEJOR MARCA', 'FECHA', 'COMPETENCIA', 'MEJORA'].map((h) => <th key={h} className="sticky top-0 border bg-red-50 p-1.5 text-left text-red-900">{h}</th>)}
                </tr></thead>
                <tbody>
                  {est.mejores.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-slate-500">Sin registros en el periodo seleccionado</td></tr>}
                  {est.mejores.map((m, i) => (
                    <tr key={`${m.deportistaId}-${m.prueba}`} className={i % 2 ? 'bg-slate-50' : ''}>
                      <td className="border p-1.5 text-center">{i + 1}</td>
                      <td className="border p-1.5 font-medium">{m.nombre}</td>
                      <td className="border p-1.5 text-center">{m.categoria}</td>
                      <td className="border p-1.5 text-center">{m.sexo === 'FEMENINO' ? 'F' : 'M'}</td>
                      <td className="border p-1.5">{m.prueba}</td>
                      <td className="border p-1.5 text-center font-bold text-red-900">{m.marca}</td>
                      <td className="border p-1.5 text-center">{m.fecha.slice(0, 10)}</td>
                      <td className="border p-1.5">{m.competencia}</td>
                      <td className={`border p-1.5 text-center font-semibold ${m.mejora != null && m.mejora > 0 ? 'text-green-700' : 'text-slate-400'}`}>
                        {m.mejora != null ? `${m.mejora > 0 ? '+' : ''}${m.mejora} %` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {informe && (
            <div className="rounded-xl border bg-amber-50 p-4 text-sm leading-relaxed whitespace-pre-wrap">
              <TituloSeccion>Informe técnico IA — {est.etiqueta}</TituloSeccion>
              {informe}
            </div>
          )}
        </>
      )}
    </div>
      </TabsContent>
    </Tabs>
  )
}
