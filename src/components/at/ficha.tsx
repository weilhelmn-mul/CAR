'use client'

import { useEffect, useState } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Plus, Trash2, Pencil, X, Copy, Utensils, Trophy, CalendarDays } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { api, cuerpoIA, BotonesExportar, BotonIA, TituloSeccion, BadgeCat, estadoAval } from './ui-at'
import { fmtFecha, marcaTexto, parseMarca } from '@/lib/periodos'
import { ESPECIALIDADES, pruebasDeEspecialidad, especialidadDe, unidadDe, normalizarPrueba, type Especialidad } from '@/lib/pruebas'

type Dep = {
  id: number; apellidoPaterno: string; apellidoMaterno: string; nombres: string; dni: string; sexo: string
  fechaNacimiento: string; fechaIngreso: string | null; deporte: string; nivelTecnico: string; modalidad: string
  telefono: string | null; procedencia: string; categoria: string; pad: boolean; entrenador: string | null
  prueba: string | null; activo: boolean; retirado: boolean
  fechaVencimientoContinuidad: string | null; fechaCaducidadAval: string | null
  resultados: { id: number; fecha: string; competencia: string; prueba: string; marca: string; marcaValor: number; unidad: string; puesto: number | null; sede: string | null; nivel: string | null }[]
  alimentaciones: { id: number; periodo: string; incluido: boolean; observaciones: string | null }[]
}

type Estad = { mejores: { prueba: string; marca: string; fecha: string; competencia: string; mejora: number | null }[] }

const nuevoRes = { fecha: new Date().toISOString().slice(0, 10), competencia: 'CONTROL TÉCNICO INTERNO', prueba: '', marcaValor: '', unidad: 'seg', puesto: '', sede: 'PISTA ATLÉTICA CAR CUSCO', nivel: 'CONTROL INTERNO' }

// Etiquetas y ejemplos de la casilla de marca según la unidad elegida
const ayudaMarca = (unidad: string) => unidad === 'seg'
  ? { etiqueta: 'Marca (tiempo)', ejemplo: '11.25 · 23:45.67 · 1:01:23.45', placeholder: 'ej. 23:45.67' }
  : { etiqueta: 'Marca (distancia)', ejemplo: 'metros, ej. 7.12', placeholder: 'ej. 7.12' }

export default function Ficha360({ depId, onClose }: { depId: number | null; onClose: () => void }) {
  const [dep, setDep] = useState<Dep | null>(null)
  const [mejores, setMejores] = useState<Record<string, Estad['mejores']>>({})
  const [formRes, setFormRes] = useState({ ...nuevoRes, prueba: '' })
  // especialidad elegida en el selector (catálogo de pruebas); 'OTRA' = texto libre
  const [espRes, setEspRes] = useState('')
  const [idEditando, setIdEditando] = useState<number | null>(null)
  const [guardandoRes, setGuardandoRes] = useState(false)
  const [informe, setInforme] = useState('')
  const [cargandoIA, setCargandoIA] = useState(false)

  // prueba preferente del deportista, ya estandarizada, y la especialidad a la que pertenece
  const pruebaPreferente = dep?.prueba ? normalizarPrueba(dep.prueba) : ''
  const espDePrueba = (p: string) => especialidadDe(p) ?? (p ? 'OTRA' : '')
  const reponerForm = () => { setFormRes({ ...nuevoRes, prueba: pruebaPreferente }); setEspRes(espDePrueba(pruebaPreferente)) }

  useEffect(() => {
    if (!depId) { setDep(null); setMejores({}); setInforme(''); setFormRes({ ...nuevoRes, prueba: '' }); setEspRes(''); setIdEditando(null); return }
    api<Dep>(`/api/deportistas/${depId}`).then((d) => {
      setDep(d)
      const p = d.prueba ? normalizarPrueba(d.prueba) : ''
      setFormRes((f) => ({ ...f, prueba: p }))
      setEspRes(p ? (especialidadDe(p) ?? 'OTRA') : '')
      const ref = new Date().toISOString().slice(0, 7)
      const anio = ref.slice(0, 4)
      const tipos: [string, string][] = [['MENSUAL', ref], ['BIMESTRAL', ref], ['TRIMESTRAL', ref], ['ANUAL', anio]]
      tipos.forEach(([t, r]) => {
        api<Estad>(`/api/estadisticas?tipo=${t}&ref=${r}&deportistaId=${depId}`).then((e) => setMejores((m) => ({ ...m, [t]: e.mejores }))).catch(() => null)
      })
    }).catch((e) => toast({ title: 'Error', description: e.message, variant: 'destructive' }))
  }, [depId])

  if (!depId) return null

  const eliminarRes = async (id: number) => {
    if (!confirm('¿Eliminar este registro de resultado?')) return
    try { await api(`/api/resultados?id=${id}`, { method: 'DELETE' }); toast({ title: 'Resultado eliminado' }); api<Dep>(`/api/deportistas/${depId}`).then(setDep) }
    catch (e) { toast({ title: 'Error', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
  }

  const editarRes = (r: Dep['resultados'][number]) => {
    setIdEditando(r.id)
    const p = normalizarPrueba(r.prueba)
    setFormRes({
      fecha: String(r.fecha).slice(0, 10),
      competencia: r.competencia,
      prueba: p,
      marcaValor: r.unidad === 'm' ? r.marcaValor.toFixed(2) : marcaTexto(r.marcaValor, 'seg'),
      unidad: r.unidad === 'm' ? 'm' : 'seg',
      puesto: r.puesto != null ? String(r.puesto) : '',
      sede: r.sede ?? 'PISTA ATLÉTICA CAR CUSCO',
      nivel: r.nivel ?? 'CONTROL INTERNO',
    })
    setEspRes(p ? (especialidadDe(p) ?? 'OTRA') : '')
  }

  const cancelarEdicion = () => { setIdEditando(null); reponerForm() }

  const guardarRes = async () => {
    const p = parseMarca(formRes.marcaValor, formRes.unidad)
    if (!formRes.prueba || !p.ok) {
      toast({ title: 'Faltan datos', description: p.error ?? 'Indica la prueba y la marca (ej. 11.25, 23:45.67, 1:01:23.45 o 7.12 m).', variant: 'destructive' })
      return
    }
    setGuardandoRes(true)
    try {
      const cuerpo = { ...formRes, deportistaId: depId, marcaValor: p.valor }
      if (idEditando) {
        await api('/api/resultados', { method: 'PUT', body: JSON.stringify({ ...cuerpo, id: idEditando }) })
        toast({ title: 'Resultado actualizado' })
      } else {
        await api('/api/resultados', { method: 'POST', body: JSON.stringify(cuerpo) })
        toast({ title: 'Resultado registrado' })
      }
      setIdEditando(null)
      reponerForm()
      setDep(await api<Dep>(`/api/deportistas/${depId}`))
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' })
    } finally { setGuardandoRes(false) }
  }

  const informeIA = async () => {
    setCargandoIA(true)
    try {
      const r = await api<{ texto: string }>('/api/ia', { method: 'POST', body: cuerpoIA({ tipo: 'ficha_informe', depId, periodo: new Date().toISOString().slice(0, 7) }) })
      setInforme(r.texto)
    } catch (e) {
      toast({ title: 'IA no disponible', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' })
    } finally { setCargandoIA(false) }
  }

  const edad = (() => {
    if (!dep || !dep.fechaNacimiento) return null // fecha NO CONSTA: sin edad calculable
    const h = new Date(), n = new Date(dep.fechaNacimiento)
    let e = h.getUTCFullYear() - n.getUTCFullYear()
    if (h.getUTCMonth() < n.getUTCMonth() || (h.getUTCMonth() === n.getUTCMonth() && h.getUTCDate() < n.getUTCDate())) e--
    return e
  })()

  const datos: [string, string][] = dep ? [
    ['DNI', dep.dni], ['Sexo', dep.sexo], ['Fecha de nacimiento', edad !== null ? `${fmtFecha(dep.fechaNacimiento)} (${edad} años)` : '—'],
    ['Categoría', dep.categoria], ['Deporte', dep.deporte], ['Prueba', dep.prueba ?? '—'],
    ['Nivel técnico', dep.nivelTecnico], ['Modalidad', dep.modalidad], ['Entrenador', dep.entrenador ?? '—'],
    ['Ingreso al CAR', fmtFecha(dep.fechaIngreso)],
    ['Vence continuidad', fmtFecha(dep.fechaVencimientoContinuidad) || '—'],
    ['Aval médico', dep.fechaCaducidadAval ? `${estadoAval(dep.fechaCaducidadAval).texto} · vence ${fmtFecha(dep.fechaCaducidadAval)}` : 'SIN REGISTRO'],
    ['Teléfono', dep.telefono ?? '—'], ['Procedencia', dep.procedencia],
    ['Seguro PAD', dep.pad ? 'SI' : 'NO'], ['Estado', dep.retirado ? 'RETIRADO' : dep.activo ? 'ACTIVO' : 'INACTIVO'],
  ] : []

  return (
    <Sheet open={!!depId} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl" side="right">
        <SheetHeader className="border-b pb-3">
          <SheetTitle className="text-lg text-red-900">{dep ? `${dep.apellidoPaterno} ${dep.apellidoMaterno} ${dep.nombres}` : '…'}</SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            {dep && <><BadgeCat>{dep.categoria}</BadgeCat><BadgeCat>{dep.sexo}</BadgeCat><BadgeCat>{dep.deporte}</BadgeCat></>}
          </SheetDescription>
        </SheetHeader>
        {dep && (
          <div className="space-y-5 p-4">
            <Tabs defaultValue="datos">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="datos">Datos</TabsTrigger>
                <TabsTrigger value="rendimiento">Rendimiento</TabsTrigger>
                <TabsTrigger value="informe">Informe IA</TabsTrigger>
              </TabsList>

              <TabsContent value="datos" className="space-y-4">
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border bg-white p-3 text-sm md:grid-cols-3">
                  {datos.map(([k, v]) => (
                    <div key={k}><p className="text-[11px] uppercase tracking-wide text-slate-400">{k}</p><p className="font-medium text-slate-800">{v}</p></div>
                  ))}
                </div>
                <div>
                  <TituloSeccion><span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" /> Programación de alimentación</span></TituloSeccion>
                  {dep.alimentaciones.length === 0 && <p className="text-sm text-slate-500">Sin registros.</p>}
                  <div className="flex flex-wrap gap-2">
                    {dep.alimentaciones.map((a) => (
                      <span key={a.id} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${a.incluido ? 'bg-green-100 text-green-800' : 'bg-slate-200 text-slate-600'}`}>
                        {a.periodo.replace('-Q', ' · Q')} : {a.incluido ? 'Sí' : 'No'}
                      </span>
                    ))}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="rendimiento" className="space-y-4">
                <div>
                  <TituloSeccion>Mejores marcas por periodo</TituloSeccion>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(['MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'ANUAL'] as const).map((t) => {
                      const m = (mejores[t] ?? [])[0]
                      const etiquetas: Record<string, string> = { MENSUAL: 'Mes', BIMESTRAL: 'Bimestre', TRIMESTRAL: 'Trimestre', ANUAL: 'Año' }
                      return (
                        <div key={t} className="rounded-lg border bg-white p-3">
                          <p className="text-[11px] font-semibold uppercase text-red-900">{etiquetas[t]}</p>
                          {m ? (
                            <p className="mt-0.5 text-sm">
                              <span className="text-lg font-bold text-slate-900">{m.marca}</span>
                              <span className="block text-xs text-slate-500">{m.prueba} · {m.competencia}</span>
                              {m.mejora != null && <span className={`text-xs font-semibold ${m.mejora > 0 ? 'text-green-700' : 'text-slate-500'}`}>{m.mejora > 0 ? `▲ +${m.mejora} % vs periodo anterior` : 'sin mejora vs periodo anterior'}</span>}
                            </p>
                          ) : <p className="text-sm text-slate-500">Sin registros</p>}
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <TituloSeccion>Historial de resultados</TituloSeccion>
                  <div className="mb-3 grid gap-2 rounded-lg border bg-slate-50 p-3 sm:grid-cols-4">
                    <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5">
                      <p className="text-xs font-semibold text-amber-800">{idEditando ? `Editando el resultado N° ${idEditando} — al guardar se reemplazan sus datos` : 'Nuevo registro: la marca acepta horas, minutos, segundos y centésimas'}</p>
                      {idEditando && <Button size="sm" variant="ghost" className="h-7 text-xs text-slate-600" onClick={cancelarEdicion}><X className="h-3.5 w-3.5" /> Cancelar edición</Button>}
                    </div>
                    <label className="text-xs font-medium text-slate-600">Fecha
                      <Input type="date" className="h-8" value={formRes.fecha} onChange={(e) => setFormRes((f) => ({ ...f, fecha: e.target.value }))} /></label>
                    <label className="text-xs font-medium text-slate-600">Competencia
                      <Input className="h-8" value={formRes.competencia} onChange={(e) => setFormRes((f) => ({ ...f, competencia: e.target.value }))} /></label>
                    <label className="text-xs font-medium text-slate-600">Especialidad
                      <select className="h-8 w-full rounded-md border bg-white px-2 text-sm" value={espRes} onChange={(e) => {
                        const v = e.target.value
                        setEspRes(v)
                        // al cambiar de especialidad, limpia la prueba si no pertenece a la nueva
                        if (v && v !== 'OTRA' && especialidadDe(formRes.prueba) !== v) setFormRes((f) => ({ ...f, prueba: '' }))
                      }}>
                        <option value="">— Elegir especialidad —</option>
                        {ESPECIALIDADES.map((e) => <option key={e} value={e}>{e}</option>)}
                        <option value="OTRA">Otra prueba…</option>
                      </select></label>
                    <label className="text-xs font-medium text-slate-600">Prueba
                      {espRes && espRes !== 'OTRA' ? (
                        <select className="h-8 w-full rounded-md border bg-white px-2 text-sm" value={formRes.prueba} onChange={(e) => {
                          const u = unidadDe(e.target.value)
                          setFormRes((f) => ({ ...f, prueba: e.target.value, ...(u ? { unidad: u } : {}) }))
                        }}>
                          <option value="">— Elegir prueba —</option>
                          {pruebasDeEspecialidad(espRes as Especialidad).map((p) => <option key={p.nombre} value={p.nombre}>{p.nombre}</option>)}
                        </select>
                      ) : (
                        <Input className="h-8" placeholder={espRes === 'OTRA' ? 'Escribe la prueba (ej. 5000 m)' : 'Especialidad → prueba, u otro texto'} value={formRes.prueba} onChange={(e) => setFormRes((f) => ({ ...f, prueba: e.target.value }))} />
                      )}</label>
                    <label className="text-xs font-medium text-slate-600">{ayudaMarca(formRes.unidad).etiqueta}
                      <Input className="h-8" value={formRes.marcaValor} placeholder={ayudaMarca(formRes.unidad).placeholder} onChange={(e) => setFormRes((f) => ({ ...f, marcaValor: e.target.value }))} />
                      {(() => {
                        const t = formRes.marcaValor?.trim()
                        if (!t) return <p className="pt-0.5 text-[11px] text-slate-400">Acepta: {ayudaMarca(formRes.unidad).ejemplo}</p>
                        const p = parseMarca(t, formRes.unidad)
                        return p.ok
                          ? <p className="pt-0.5 text-[11px] font-semibold text-green-700">= {marcaTexto(p.valor, formRes.unidad)} {formRes.unidad === 'seg' ? `(≈ ${p.valor} s)` : ''}</p>
                          : <p className="pt-0.5 text-[11px] font-semibold text-red-600">{p.error}</p>
                      })()}
                    </label>
                    <label className="text-xs font-medium text-slate-600">Unidad
                      <select className="h-8 w-full rounded-md border bg-white px-2 text-sm" value={formRes.unidad} onChange={(e) => setFormRes((f) => ({ ...f, unidad: e.target.value }))}>
                        <option value="seg">Tiempo (hh:mm:ss.cc)</option><option value="m">Distancia (metros)</option>
                      </select></label>
                    <label className="text-xs font-medium text-slate-600">Puesto
                      <Input type="number" className="h-8" value={formRes.puesto} onChange={(e) => setFormRes((f) => ({ ...f, puesto: e.target.value }))} /></label>
                    <label className="text-xs font-medium text-slate-600">Nivel
                      <select className="h-8 w-full rounded-md border bg-white px-2 text-sm" value={formRes.nivel} onChange={(e) => setFormRes((f) => ({ ...f, nivel: e.target.value }))}>
                        {['CONTROL INTERNO', 'DEPARTAMENTAL', 'REGIONAL', 'NACIONAL', 'INTERNACIONAL'].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select></label>
                    <label className="text-xs font-medium text-slate-600">Sede
                      <Input className="h-8" value={formRes.sede} onChange={(e) => setFormRes((f) => ({ ...f, sede: e.target.value }))} /></label>
                    <div className="flex items-end gap-1.5">
                      <Button size="sm" className="flex-1 bg-red-800 hover:bg-red-900" disabled={guardandoRes} onClick={guardarRes}>
                        {idEditando ? (<><Pencil className="h-4 w-4" /> Guardar cambios</>) : (<><Plus className="h-4 w-4" /> Agregar</>)}
                      </Button>
                      {idEditando && <Button size="sm" variant="outline" disabled={guardandoRes} onClick={cancelarEdicion}>Cancelar</Button>}
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto rounded-lg border">
                    <Table>
                      <TableHeader><TableRow className="bg-red-50">
                        <TableHead className="text-red-900">Fecha</TableHead>
                        <TableHead className="text-red-900">Competencia</TableHead>
                        <TableHead className="text-red-900">Prueba</TableHead>
                        <TableHead className="text-red-900">Marca</TableHead>
                        <TableHead className="text-red-900">Nivel</TableHead>
                        <TableHead className="w-20">Acciones</TableHead>
                      </TableRow></TableHeader>
                      <TableBody>
                        {dep.resultados.length === 0 && <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-slate-500">Sin resultados registrados</TableCell></TableRow>}
                        {dep.resultados.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="text-sm">{fmtFecha(r.fecha)}</TableCell>
                            <TableCell className="text-sm">{r.competencia}</TableCell>
                            <TableCell className="text-sm">{r.prueba}</TableCell>
                            <TableCell className="text-sm font-bold">{r.marca || '—'}</TableCell>
                            <TableCell className="text-xs">{r.nivel}</TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-600" title="Editar este resultado" onClick={() => editarRes(r)}><Pencil className="h-4 w-4" /></Button>
                                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-600" title="Eliminar este resultado" onClick={() => eliminarRes(r.id)}><Trash2 className="h-4 w-4" /></Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="informe" className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <BotonIA onClick={informeIA} cargando={cargandoIA}><Trophy className="h-4 w-4" /> Generar informe integral</BotonIA>
                  <BotonesExportar params={{ tipo: 'ficha', depId: String(depId), periodo: new Date().toISOString().slice(0, 7) }} nombreBase={`FICHA 360 - ${dep.apellidoPaterno} ${dep.nombres}`} />
                </div>
                {informe && (
                  <div className="rounded-lg border bg-amber-50 p-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {informe}
                    <Button size="sm" variant="ghost" className="mt-2" onClick={() => { navigator.clipboard.writeText(informe); toast({ title: 'Informe copiado' }) }}>
                      <Copy className="h-4 w-4" /> Copiar
                    </Button>
                  </div>
                )}
                {!informe && <p className="text-sm text-slate-500"><Utensils className="mr-1 inline h-4 w-4" />El asistente IA analizará el perfil, resultados y mejores marcas para redactar un informe técnico integral del deportista.</p>}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
