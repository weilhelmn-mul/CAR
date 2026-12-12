'use client'

// FORMATO AT-F1 — informe mensual consolidado del CAR (con IA para secciones narrativas)
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Save, Table2, RefreshCw } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { api, cuerpoIA, SelectorMes, BotonesExportar, BotonIA, etiquetaMes, TituloSeccion, Kpi } from './ui-at'

type Matricula = { cat: string; retiros: number; ingresos: number; damas: number; varones: number; total: number; sesiones: number; manana: string; tarde: string }
type Fila = { deportistaId: number; nombre: string; deporte: string; nivel: string; asistencia: number | null; cumplimiento: number | null; observaciones: string }
type Textos = Record<string, string>
type PctF3 = { deportistaId: number; asistencia: number | null; cumplimiento: number | null }
type RespF1 = { base: { matriculas: Matricula[]; filas: Fila[]; textos: Textos; totalDeportistas: number; f3Registrados: number; f3Porcentajes: PctF3[] } }

export default function FormatoF1() {
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7))
  const [matriculas, setMatriculas] = useState<Matricula[]>([])
  const [filas, setFilas] = useState<Fila[]>([])
  const [textos, setTextos] = useState<Textos>({})
  const [cargando, setCargando] = useState(false)
  const [iaCargando, setIaCargando] = useState(false)
  const [obsCargando, setObsCargando] = useState(false)
  const [secCargando, setSecCargando] = useState('')
  const [sincCargando, setSincCargando] = useState(false)
  const [f3Info, setF3Info] = useState({ registrados: 0, total: 0 })

  const cargar = async () => {
    setCargando(true)
    try {
      // el servidor entrega el informe ya mezclado: % del AT-F3 frescos + ajustes guardados
      const r = await api<RespF1>(`/api/formatos?f=f1&periodo=${mes}`)
      setMatriculas(r.base.matriculas)
      setFilas(r.base.filas)
      setTextos(r.base.textos)
      setF3Info({ registrados: r.base.f3Registrados, total: r.base.totalDeportistas })
    } catch (e) { toast({ title: 'Error', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setCargando(false) }
  }
  useEffect(() => { cargar() }, [mes])

  // rellena TODOS los % de la tabla II.I con los del AT-F3 del mes (fuente de verdad)
  const tomarPorcentajesF3 = async () => {
    setSincCargando(true)
    try {
      const r = await api<RespF1>(`/api/formatos?f=f1&periodo=${mes}`)
      const mapa = new Map(r.base.f3Porcentajes.map((x) => [x.deportistaId, x]))
      let conDatos = 0
      setFilas((fs) => fs.map((f) => {
        const p = mapa.get(f.deportistaId)
        if (!p || (p.asistencia == null && p.cumplimiento == null)) return f
        conDatos++
        return { ...f, asistencia: p.asistencia, cumplimiento: p.cumplimiento }
      }))
      setF3Info({ registrados: r.base.f3Registrados, total: r.base.totalDeportistas })
      toast({
        title: conDatos ? `Porcentajes tomados del AT-F3 (${conDatos} de ${r.base.totalDeportistas})` : 'Sin AT-F3 con porcentajes este mes',
        description: conDatos ? undefined : `No hay informes AT-F3 de ${etiquetaMes(mes)} con % registrados: llénelos en el módulo AT-F3 o escriba los % aquí.`,
        variant: conDatos ? 'default' : 'destructive',
      })
    } catch (e) { toast({ title: 'Error', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setSincCargando(false) }
  }

  const guardar = async () => {
    try {
      await api('/api/formatos', { method: 'POST', body: JSON.stringify({ f: 'f1', periodo: mes, matriculas, filas, textos }) })
      toast({ title: 'Informe AT-F1 guardado' })
    } catch (e) { toast({ title: 'Error', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
  }

  const generarTextos = async () => {
    setIaCargando(true)
    try {
      const r = await api<{ json: Record<string, string> }>('/api/ia', {
        method: 'POST',
        body: cuerpoIA({
          tipo: 'f1_textos', periodo: mes,
          deportistas: filas.length,
          asistenciaPromedio: prom(filas.map((f) => f.asistencia)),
          cumplimientoPromedio: prom(filas.map((f) => f.cumplimiento)),
          // contenido actual del formato: matrículas editadas, filas por deportista
          // (con observaciones escritas) y secciones ya redactadas
          contenidoFormulario: { matriculas, filas, textos },
        }),
      })
      setTextos((t) => ({ ...t, ...r.json }))
      toast({ title: 'Secciones redactadas con IA' })
    } catch (e) { toast({ title: 'IA no disponible', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setIaCargando(false) }
  }

  const SECCIONES: [string, string][] = [
    ['valoracionTecnica', 'II-II Valoración de la participación en test/controles/topes/competencias'],
    ['dificultades', 'II-III Principales dificultades en el cumplimiento de los planes'],
    ['valoracionMedica', 'III Valoración médica'],
    ['profilactico', 'III-I Cumplimiento del plan profiláctico / tratamientos'],
    ['balanceNutricional', 'III-II Comportamiento del balance nutricional en K/calorías'],
    ['funcionamientoCar', 'IV Valoración del funcionamiento del CAR'],
    ['aspectosCar', 'IV-I Aspectos negativos y principales logros del CAR'],
    ['otrosAspectos', 'IV-II Otros aspectos de interés'],
  ]

  // redacta con IA las observaciones técnicas de la sección II.I (una por deportista)
  const generarObservaciones = async () => {
    setObsCargando(true)
    try {
      const r = await api<{ json: { observaciones?: { id: number | string; texto: string }[] } }>('/api/ia', {
        method: 'POST',
        body: cuerpoIA({ tipo: 'f1_observaciones', periodo: mes, contenidoFormulario: { filas } }),
      })
      const mapa = new Map<number, string>((r.json.observaciones ?? []).map((o) => [Number(o.id), String(o.texto ?? '')]))
      setFilas((fs) => fs.map((f) => (mapa.get(f.deportistaId) ? { ...f, observaciones: mapa.get(f.deportistaId) ?? f.observaciones } : f)))
      toast({ title: 'Observaciones de la sección II.I redactadas con IA' })
    } catch (e) { toast({ title: 'IA no disponible', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setObsCargando(false) }
  }

  // redacta con IA una sección narrativa concreta del informe
  const generarSeccion = async (k: string) => {
    setSecCargando(k)
    try {
      const r = await api<{ texto: string }>('/api/ia', {
        method: 'POST',
        body: cuerpoIA({ tipo: 'f1_seccion', seccion: k, periodo: mes, contenidoFormulario: { matriculas, filas, textos } }),
      })
      setTextos((t) => ({ ...t, [k]: r.texto }))
      toast({ title: 'Sección redactada con IA' })
    } catch (e) { toast({ title: 'IA no disponible', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setSecCargando('') }
  }

  const setMat = (i: number, k: keyof Matricula, v: string) => setMatriculas((ms) => ms.map((m, j) => j === i ? { ...m, [k]: k === 'cat' ? v : (k === 'manana' || k === 'tarde' ? v : Number(v) || 0), total: k === 'damas' || k === 'varones' ? (k === 'damas' ? Number(v) || 0 : m.varones) + (k === 'varones' ? Number(v) || 0 : m.damas) : m.total } : m))

  const prom = (arr: (number | null)[]) => {
    const xs = arr.filter((x): x is number => x != null)
    return xs.length ? Math.round((xs.reduce((a, x) => a + x, 0) / xs.length) * 10) / 10 : null
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SelectorMes valor={mes} onChange={setMes} />
        <span className="text-sm font-medium text-slate-600">CAR CUSCO · {etiquetaMes(mes)}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <BotonIA onClick={generarTextos} cargando={iaCargando}><Table2 className="h-4 w-4" /> Redactar secciones con IA</BotonIA>
          <Button size="sm" className="bg-red-800 hover:bg-red-900" onClick={guardar}><Save className="h-4 w-4" /> Guardar</Button>
          <BotonesExportar params={{ tipo: 'f1', periodo: mes }} nombreBase={`FORMATO AT-F1 CAR - ${etiquetaMes(mes)}`} />
        </div>
      </div>

      {cargando ? <div className="rounded-xl border bg-white p-10 text-center text-sm text-slate-500">Cargando…</div> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi compacto titulo="Deportistas" valor={filas.length} />
            <Kpi compacto titulo="Asistencia promedio" valor={`${prom(filas.map((f) => f.asistencia)) ?? '—'} %`} />
            <Kpi compacto titulo="Cumplimiento promedio" valor={`${prom(filas.map((f) => f.cumplimiento)) ?? '—'} %`} />
          </div>

          <div className="rounded-xl border bg-white p-3 shadow-sm">
            <TituloSeccion>I. Comportamiento de las matrículas (editable)</TituloSeccion>
            <div className="overflow-x-auto">
              <table className="w-full min-w-160 text-center text-xs">
                <thead><tr className="bg-red-50">
                  {['CATEGORÍA', 'RETIROS', 'INGRESOS', 'DAMAS', 'VARONES', 'TOTAL', 'N° SESIONES', 'MAÑANA', 'TARDE'].map((h) => <th key={h} className="border p-1 text-red-900">{h}</th>)}
                </tr></thead>
                <tbody>
                  {matriculas.map((m, i) => (
                    <tr key={m.cat}>
                      <td className="border bg-slate-50 p-1 font-bold">{m.cat}</td>
                      {(['retiros', 'ingresos', 'damas', 'varones', 'total', 'sesiones'] as const).map((k) => (
                        <td key={k} className="border p-0">
                          <input type="number" className={`w-full px-1 py-1.5 text-center text-xs focus:bg-amber-50 focus:outline-none ${k === 'total' ? 'bg-slate-100 font-bold' : ''}`} readOnly={k === 'total'} value={m[k]} onChange={(e) => setMat(i, k, e.target.value)} />
                        </td>
                      ))}
                      {(['manana', 'tarde'] as const).map((k) => (
                        <td key={k} className="border p-0"><input className="w-full px-1 py-1.5 text-center text-xs focus:bg-amber-50 focus:outline-none" value={m[k]} onChange={(e) => setMat(i, k, e.target.value)} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border bg-white p-3 shadow-sm">
            <TituloSeccion accion={
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="border-red-800 text-red-900 hover:bg-red-50" disabled={sincCargando || cargando} onClick={tomarPorcentajesF3}>
                  <RefreshCw className={`h-4 w-4 ${sincCargando ? 'animate-spin' : ''}`} /> Tomar % del AT-F3
                </Button>
                <BotonIA onClick={generarObservaciones} cargando={obsCargando}>Redactar observaciones (IA)</BotonIA>
              </div>
            }>II.I Cumplimiento de los planes de entrenamiento (por deportista)</TituloSeccion>
            <p className="mb-1 text-xs text-slate-500">
              Los porcentajes se toman del AT-F3 de cada deportista; puede ajustarlos y redactar las observaciones aquí (o generarlas todas con el botón IA).
              {' '}<span className={f3Info.registrados === 0 ? 'font-semibold text-red-700' : 'font-semibold text-slate-700'}>AT-F3 del mes: {f3Info.registrados} de {f3Info.total}.</span>
            </p>
            {f3Info.registrados < f3Info.total && (
              <p className="mb-2 text-xs font-medium text-amber-700">
                {f3Info.registrados === 0
                  ? `No hay informes AT-F3 de ${etiquetaMes(mes)} con % registrados: los % llegan vacíos. Llene los AT-F3 del mes o escriba los % aquí.`
                  : `Faltan ${f3Info.total - f3Info.registrados} deportistas por registrar su AT-F3 este mes.`}
              </p>
            )}
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead><tr className="bg-red-50">
                  {['N°', 'NOMBRES Y APELLIDOS', 'DEPORTE', 'PRUEBA/MOD.', '% ASIST.', '% CUMPL.', 'RESULTADOS Y OBSERVACIONES TÉCNICAS'].map((h) => <th key={h} className="border p-1 text-red-900">{h}</th>)}
                </tr></thead>
                <tbody>
                  {filas.map((f, i) => (
                    <tr key={f.deportistaId}>
                      <td className="border p-1 text-center">{i + 1}</td>
                      <td className="border p-1 font-medium">{f.nombre}</td>
                      <td className="border p-1 text-center">{f.deporte}</td>
                      <td className="border p-1 text-center">{f.nivel}</td>
                      <td className="border p-0"><input type="number" step="0.1" className="w-16 px-1 py-1 text-center focus:bg-amber-50 focus:outline-none" value={f.asistencia ?? ''} onChange={(e) => setFilas((fs) => fs.map((x, j) => j === i ? { ...x, asistencia: e.target.value === '' ? null : Number(e.target.value) } : x))} /></td>
                      <td className="border p-0"><input type="number" step="0.1" className="w-16 px-1 py-1 text-center focus:bg-amber-50 focus:outline-none" value={f.cumplimiento ?? ''} onChange={(e) => setFilas((fs) => fs.map((x, j) => j === i ? { ...x, cumplimiento: e.target.value === '' ? null : Number(e.target.value) } : x))} /></td>
                      <td className="border p-0"><input className="w-full px-1 py-1 focus:bg-amber-50 focus:outline-none" value={f.observaciones} onChange={(e) => setFilas((fs) => fs.map((x, j) => j === i ? { ...x, observaciones: e.target.value } : x))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {SECCIONES.map(([k, lbl]) => (
              <div key={k} className="rounded-xl border bg-white p-3 shadow-sm">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase text-red-900">{lbl}</p>
                  <BotonIA cargando={secCargando === k} onClick={() => generarSeccion(k)} />
                </div>
                <textarea className="min-h-20 w-full rounded-md border border-slate-300 p-2 text-sm" rows={4} value={textos[k] ?? ''} onChange={(e) => setTextos((t) => ({ ...t, [k]: e.target.value }))} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
