'use client'

// FORMATO AT-F3 — informe técnico mensual por deportista (con IA) + generación en lote (ZIP)
import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Save, FolderDown, Loader2 } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { api, cuerpoIA, useDeportistas, SelectorMes, BotonesExportar, AreaIA, descargar, etiquetaMes, nombreCompletoUI, TituloSeccion } from './ui-at'
import { DIAS_SEM, HORARIO_DEFAULT } from '@/lib/periodos'

type DatosF3 = {
  objetivos: string; horario: { manana: string[]; tarde: string[]; noche: string[] }
  asistencia: number | null; cumplimiento: number | null; testControles: string
  detallePreparacion: string; competencias: string; cumplimientoObjetivos: string
  evaluacionGeneral: string; observaciones: string
}

const vacio: DatosF3 = { objetivos: '', horario: HORARIO_DEFAULT, asistencia: null, cumplimiento: null, testControles: '', detallePreparacion: '', competencias: '', cumplimientoObjetivos: '', evaluacionGeneral: '', observaciones: '' }

type CampoIA = 'f3_objetivos' | 'f3_testControles' | 'f3_detallePreparacion' | 'f3_competencias' | 'f3_cumplimientoObjetivos' | 'f3_evaluacionGeneral'

export default function FormatoF3() {
  const { lista } = useDeportistas()
  const [depId, setDepId] = useState<number | null>(null)
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7))
  const [datos, setDatos] = useState<DatosF3>(vacio)
  const [cargando, setCargando] = useState(false)
  const [iaCargando, setIaCargando] = useState<string | null>(null)
  // generación en lote: deportistas elegidos para el ZIP de Excel
  const [lote, setLote] = useState<Set<number>>(new Set())
  const [loteCargando, setLoteCargando] = useState(false)
  const activos = lista.filter((d) => d.activo && !d.retirado)

  useEffect(() => {
    // al cargar el padrón, preselecciona a los deportistas activos
    if (!lista.length) return
    setLote((prev) => (prev.size ? prev : new Set(activos.map((d) => d.id))))
  }, [lista])

  useEffect(() => {
    if (!depId) return
    setCargando(true)
    api<DatosF3>(`/api/formatos/f3?deportistaId=${depId}&periodo=${mes}`)
      .then((d) => setDatos({ ...vacio, ...d, horario: d.horario ?? HORARIO_DEFAULT }))
      .catch((e) => toast({ title: 'Error', description: e.message, variant: 'destructive' }))
      .finally(() => setCargando(false))
  }, [depId, mes])

  const guardar = async () => {
    if (!depId) return
    try {
      await api('/api/formatos/f3', { method: 'POST', body: JSON.stringify({ deportistaId: depId, periodo: mes, ...datos }) })
      toast({ title: 'Informe AT-F3 guardado' })
    } catch (e) { toast({ title: 'Error', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
  }

  // ZIP con el AT-F3 (Excel oficial) de cada deportista seleccionado
  const generarLote = async () => {
    if (!lote.size) return
    setLoteCargando(true)
    try {
      const qs = new URLSearchParams({ tipo: 'f3-lote', periodo: mes, formato: 'xlsx', depIds: Array.from(lote).join(',') })
      await descargar(`/api/export?${qs}`, `AT-F3 LOTE - ${etiquetaMes(mes)} (${lote.size} deportistas).zip`)
      toast({ title: `ZIP generado`, description: `${lote.size} informes AT-F3 de ${etiquetaMes(mes)} en un solo archivo` })
    } catch (e) {
      toast({ title: 'Error al generar el lote', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' })
    } finally {
      setLoteCargando(false)
    }
  }

  const alternarLote = (id: number, marca: boolean) => {
    setLote((prev) => {
      const s = new Set(prev)
      if (marca) s.add(id); else s.delete(id)
      return s
    })
  }

  const generar = async (campo: CampoIA) => {
    if (!depId) { toast({ title: 'Seleccione un deportista primero' }); return }
    setIaCargando(campo)
    try {
      // se envía TODO el contenido actual del formato (cajas de texto en pantalla)
      // para que la IA redacte en coherencia con lo ya escrito y con los datos del sistema
      const contenidoFormulario = {
        objetivos: datos.objetivos, horario: datos.horario, asistencia: datos.asistencia,
        cumplimiento: datos.cumplimiento, testControles: datos.testControles,
        detallePreparacion: datos.detallePreparacion, competencias: datos.competencias,
        cumplimientoObjetivos: datos.cumplimientoObjetivos, evaluacionGeneral: datos.evaluacionGeneral,
        observaciones: datos.observaciones,
      }
      const r = await api<{ texto: string }>('/api/ia', { method: 'POST', body: cuerpoIA({ tipo: campo, depId, periodo: mes, contenidoFormulario }) })
      setDatos((d) => ({ ...d, [campo.replace('f3_', '')]: r.texto }))
    } catch (e) { toast({ title: 'IA no disponible', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setIaCargando(null) }
  }

  const set = (k: keyof DatosF3, v: unknown) => setDatos((d) => ({ ...d, [k]: v }))
  const dep = lista.find((x) => x.id === depId)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm" value={depId ?? ''} onChange={(e) => setDepId(Number(e.target.value) || null)}>
          <option value="">— Seleccione deportista —</option>
          {lista.map((d) => <option key={d.id} value={d.id}>{nombreCompletoUI(d)} ({d.categoria})</option>)}
        </select>
        <SelectorMes valor={mes} onChange={setMes} />
        {dep && <span className="text-sm text-slate-500">{dep.deporte} · {dep.prueba ?? 's/prueba'} · {dep.entrenador ?? 's/entrenador'}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button size="sm" className="bg-red-800 hover:bg-red-900" disabled={!depId} onClick={guardar}><Save className="h-4 w-4" /> Guardar</Button>
          <BotonesExportar params={{ tipo: 'f3', depId: String(depId ?? ''), periodo: mes }} nombreBase={`FORMATO AT-F3 - ${dep ? nombreCompletoUI(dep) : ''} - ${etiquetaMes(mes)}`} />
        </div>
      </div>

      {/* Generación en lote: ZIP de Excel con un AT-F3 por deportista */}
      <details className="rounded-xl border bg-white shadow-sm" open>
        <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-red-900">
          Generación en lote — Excel AT-F3 de todos o de varios deportistas (ZIP)
        </summary>
        <div className="space-y-3 border-t px-4 py-3">
          <p className="text-xs text-slate-500">
            Genera un archivo Excel oficial por cada deportista elegido del mes <b>{etiquetaMes(mes)}</b> y los descarga juntos en un ZIP.
            Quienes aún no tienen informe guardado salen con el encabezado lleno (nombre, deporte, mes) y las secciones en blanco, listas para llenar a mano.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="border-red-800 text-red-900 hover:bg-red-50" onClick={() => setLote(new Set(lista.map((d) => d.id)))}>Todos ({lista.length})</Button>
            <Button size="sm" variant="outline" className="border-red-800 text-red-900 hover:bg-red-50" onClick={() => setLote(new Set(activos.map((d) => d.id)))}>Solo activos ({activos.length})</Button>
            <Button size="sm" variant="outline" className="border-red-800 text-red-900 hover:bg-red-50" onClick={() => setLote(new Set())}>Ninguno</Button>
            <Button size="sm" className="ml-auto bg-red-800 hover:bg-red-900" disabled={!lote.size || loteCargando || cargando} onClick={generarLote}>
              {loteCargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderDown className="h-4 w-4" />}
              Descargar ZIP ({lote.size} {lote.size === 1 ? 'deportista' : 'deportistas'})
            </Button>
          </div>
          {lista.length ? (
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {lista.map((d) => (
                <label key={d.id} className="flex min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 text-xs hover:bg-red-50" title={`${nombreCompletoUI(d)} · ${d.deporte}`}>
                  <input type="checkbox" className="h-3.5 w-3.5 shrink-0 accent-red-800" checked={lote.has(d.id)} onChange={(e) => alternarLote(d.id, e.target.checked)} />
                  <span className="truncate">
                    {nombreCompletoUI(d)}
                    <span className="text-slate-400"> · {d.categoria}{!d.activo ? ' · inactivo' : ''}{d.retirado ? ' · retirado' : ''}</span>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">Cargando padrón de deportistas…</p>
          )}
        </div>
      </details>

      {!depId ? (
        <div className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-slate-500">
          Seleccione un deportista para redactar su informe técnico mensual (FORMATO AT-F3).
        </div>
      ) : cargando ? (
        <div className="rounded-xl border bg-white p-10 text-center text-sm text-slate-500">Cargando informe…</div>
      ) : (
        <div className="space-y-4">
          <AreaIA etiqueta="1. Objetivos y metas de la preparación" valor={datos.objetivos} onChange={(v) => set('objetivos', v)} onGenerar={() => generar('f3_objetivos')} cargando={iaCargando === 'f3_objetivos'} />

          <div className="rounded-xl border bg-white p-3 shadow-sm">
            <TituloSeccion>2. Horario de entrenamiento (semana tipo)</TituloSeccion>
            <div className="overflow-x-auto">
              <table className="w-full min-w-160 text-center text-xs">
                <thead><tr className="bg-red-50">
                  <th className="border p-1 text-red-900">SESIÓN</th>{DIAS_SEM.map((d) => <th key={d} className="border p-1 text-red-900">{d}</th>)}
                </tr></thead>
                <tbody>
                  {(['manana', 'tarde', 'noche'] as const).map((fila, i) => (
                    <tr key={fila}>
                      <td className="border bg-slate-50 p-1 font-bold">{['MAÑANA', 'TARDE', 'NOCHE'][i]}</td>
                      {DIAS_SEM.map((_, j) => (
                        <td key={j} className="border p-0">
                          <input className="w-full min-w-16 px-1 py-1.5 text-center text-xs focus:bg-amber-50 focus:outline-none" value={datos.horario[fila]?.[j] ?? ''} onChange={(e) => {
                            const copia = { ...datos.horario, [fila]: [...(datos.horario[fila] ?? [])] }
                            copia[fila][j] = e.target.value
                            set('horario', copia)
                          }} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="rounded-xl border bg-white p-3 shadow-sm text-sm">
              <span className="text-xs font-bold uppercase text-red-900">3. % de asistencia a los entrenamientos</span>
              <Input type="number" step="0.1" min="0" max="100" className="mt-2" value={datos.asistencia ?? ''} onChange={(e) => set('asistencia', e.target.value === '' ? null : Number(e.target.value))} />
            </label>
            <label className="rounded-xl border bg-white p-3 shadow-sm text-sm">
              <span className="text-xs font-bold uppercase text-red-900">4. % de cumplimiento del plan de entrenamiento</span>
              <Input type="number" step="0.1" min="0" max="100" className="mt-2" value={datos.cumplimiento ?? ''} onChange={(e) => set('cumplimiento', e.target.value === '' ? null : Number(e.target.value))} />
            </label>
          </div>

          <AreaIA etiqueta="5. Resultados de los test pedagógicos, controles internos y avances" valor={datos.testControles} onChange={(v) => set('testControles', v)} onGenerar={() => generar('f3_testControles')} cargando={iaCargando === 'f3_testControles'} />
          <AreaIA etiqueta="6. Detalle de la preparación en la etapa o periodo actual" valor={datos.detallePreparacion} onChange={(v) => set('detallePreparacion', v)} onGenerar={() => generar('f3_detallePreparacion')} cargando={iaCargando === 'f3_detallePreparacion'} />
          <AreaIA etiqueta="7. Participación en competencias nacionales e internacionales" valor={datos.competencias} onChange={(v) => set('competencias', v)} onGenerar={() => generar('f3_competencias')} cargando={iaCargando === 'f3_competencias'} />
          <AreaIA etiqueta="8. Cumplimiento de los objetivos del entrenamiento y/o competencias" valor={datos.cumplimientoObjetivos} onChange={(v) => set('cumplimientoObjetivos', v)} onGenerar={() => generar('f3_cumplimientoObjetivos')} cargando={iaCargando === 'f3_cumplimientoObjetivos'} />
          <AreaIA etiqueta="9. Evaluación general de la preparación y progresos deportivos" valor={datos.evaluacionGeneral} onChange={(v) => set('evaluacionGeneral', v)} onGenerar={() => generar('f3_evaluacionGeneral')} cargando={iaCargando === 'f3_evaluacionGeneral'} />

          <div className="grid gap-1">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Observaciones (se añaden después de la nota oficial)</label>
            <textarea className="min-h-20 rounded-md border border-slate-300 p-2 text-sm" rows={3} value={datos.observaciones} onChange={(e) => set('observaciones', e.target.value)} />
          </div>
        </div>
      )}
    </div>
  )
}
