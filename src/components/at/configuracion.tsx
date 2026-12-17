'use client'

// CONFIGURACIÓN DE LA APP — pestaña exclusiva del administrador.
// · Proveedores de IA compatibles OpenAI (con presets de proveedores gratuitos)
//   + prueba de conexión + selección del proveedor activo.
// · Credenciales de acceso al sistema (usuario y contraseña personalizadas).
// · Estado del sistema (backend de datos, fuente de IA en uso).
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/hooks/use-toast'
import { pistaClaveInvalida } from '@/lib/proveedores-ia'
import { api } from './ui-at'

type ProveedorVista = {
  id: string; nombre: string; baseUrl: string; modelo: string
  activo: boolean; apiKeyEstablecida: boolean; apiKeyVista: string
}
type ConfigVista = {
  backend: string
  ia: { proveedores: ProveedorVista[]; fuente: string; modeloEntorno: string }
  credenciales: { usuario: string; contrasenaPersonalizada: boolean }
  actualizado: string | null
}

// Presets de proveedores compatibles OpenAI — los gratuitos primero.
// Los planes/modelos gratuitos pueden cambiar: verificar en la web de cada uno.
const PRESETS: { nombre: string; baseUrl: string; modelo: string; clave: string; nota: string; gratis?: boolean }[] = [
  { nombre: 'Google Gemini (AI Studio)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', modelo: 'gemini-2.5-flash', clave: 'https://aistudio.google.com/apikey', nota: 'Plan gratuito generoso (límite diario por modelo). Clave en AI Studio.', gratis: true },
  { nombre: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', modelo: 'llama-3.3-70b-versatile', clave: 'https://console.groq.com/keys', nota: 'Muy rápido; plan gratuito con límites diarios.', gratis: true },
  { nombre: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', modelo: 'nvidia/nemotron-3.5-lightning:free', clave: 'https://openrouter.ai/keys', nota: 'Modelos con sufijo «:free» sin costo (50 solicitudes/día sin saldo; el catálogo gratuito rota: ver openrouter.ai/models).', gratis: true },
  { nombre: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', modelo: 'mistral-small-latest', clave: 'https://console.mistral.ai/api-keys', nota: 'Plan gratuito experimental de La Plateforme.', gratis: true },
  { nombre: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', modelo: 'llama-3.3-70b', clave: 'https://cloud.cerebras.ai', nota: 'Plan gratuito con inferencia a alta velocidad.', gratis: true },
  { nombre: 'GitHub Models', baseUrl: 'https://models.github.ai/inference', modelo: 'openai/gpt-4o-mini', clave: 'https://github.com/settings/tokens', nota: 'Gratis con un token personal de GitHub (PAT).', gratis: true },
  { nombre: 'DeepSeek (API oficial, de pago)', baseUrl: 'https://api.deepseek.com/v1', modelo: 'deepseek-chat', clave: 'https://platform.deepseek.com/api_keys', nota: 'API oficial de DeepSeek: sin plan gratuito pero muy económica (un pequeño saldo rinde meses en esta app); requiere saldo previo.' },
  { nombre: 'abliteration.ai (proveedor actual)', baseUrl: 'https://api.abliteration.ai/v1', modelo: 'abliterated-model-large-flash', clave: '', nota: 'El proveedor configurado por variables de entorno (créditos agotados).' },
  { nombre: 'Personalizado…', baseUrl: '', modelo: '', clave: '', nota: 'Cualquier API compatible con OpenAI (chat/completions).' },
]

const VACIO = { nombre: '', baseUrl: '', apiKey: '', modelo: '' }

export default function Configuracion() {
  const [cfg, setCfg] = useState<ConfigVista | null>(null)
  const [cargando, setCargando] = useState(true)
  const [form, setForm] = useState<typeof VACIO & { id?: string; preset: number } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [prueba, setPrueba] = useState<{ id: string; ok: boolean; texto: string; detalle?: string } | null>(null)
  const [cred, setCred] = useState({ usuario: '', contrasena: '', repetir: '' })

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const d = await api<ConfigVista>('/api/config')
      setCfg(d)
      setCred((c) => ({ ...c, usuario: d.credenciales.usuario }))
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error ? e.message : 'No se pudo cargar la configuración', variant: 'destructive' })
    } finally { setCargando(false) }
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const guardarProveedores = async (lista: (ProveedorVista & { apiKey?: string })[]) => {
    setGuardando(true)
    try {
      // la apiKey solo se envía si se escribió; cadena vacía = conservar la guardada
      await api('/api/config', { method: 'PUT', body: JSON.stringify({ iaProveedores: lista.map((p) => ({ ...p, apiKey: p.apiKey ?? '' })) }) })
      await cargar()
      toast({ title: 'Configuración guardada' })
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error ? e.message : 'No se pudo guardar', variant: 'destructive' })
    } finally { setGuardando(false) }
  }

  const guardarFormulario = async () => {
    if (!form) return
    if (!form.nombre.trim()) { toast({ title: 'Falta el nombre del proveedor', variant: 'destructive' }); return }
    if (!form.modelo.trim()) { toast({ title: 'Falta el modelo', variant: 'destructive' }); return }
    const esNuevo = !form.id
    if (esNuevo && !form.apiKey.trim()) { toast({ title: 'Falta la API key', description: 'Péguela tal como la entregó el proveedor', variant: 'destructive' }); return }
    const lista = (cfg?.ia.proveedores ?? []).map((p) => ({ ...p, apiKey: '' }))
    const nuevo = { id: form.id ?? `p_${Date.now()}`, nombre: form.nombre.trim(), baseUrl: form.baseUrl.trim().replace(/\/+$/, ''), modelo: form.modelo.trim(), activo: false, apiKey: form.apiKey }
    const existente = lista.findIndex((p) => p.id === nuevo.id)
    if (existente >= 0) lista[existente] = { ...lista[existente], ...nuevo, apiKeyEstablecida: true }
    else lista.push({ ...nuevo, apiKeyEstablecida: true, apiKeyVista: '' })
    await guardarProveedores(lista)
    setForm(null)
  }

  const activar = async (id: string) => {
    const lista = (cfg?.ia.proveedores ?? []).map((p) => ({ ...p, apiKey: '', activo: p.id === id }))
    await guardarProveedores(lista)
  }

  const eliminar = async (id: string) => {
    const lista = (cfg?.ia.proveedores ?? []).filter((p) => p.id !== id).map((p) => ({ ...p, apiKey: '' }))
    await guardarProveedores(lista)
  }

  const probar = async (p: ProveedorVista, apiKeyFormulario?: string) => {
    setPrueba({ id: p.id, ok: true, texto: 'Probando…' })
    try {
      const d = await api<{ ok: boolean; latenciaMs?: number; modelo?: string; fragmento?: string; error?: string; detalle?: string }>('/api/config/probar-ia', {
        method: 'POST',
        body: JSON.stringify({ id: p.id, nombre: p.nombre, baseUrl: p.baseUrl, modelo: p.modelo, apiKey: apiKeyFormulario ?? '' }),
      })
      setPrueba(d.ok
        ? { id: p.id, ok: true, texto: `Responde en ${d.latenciaMs} ms · modelo ${d.modelo} · «${d.fragmento}»` }
        : { id: p.id, ok: false, texto: d.error ?? 'Sin respuesta', detalle: d.detalle })
    } catch (e) {
      setPrueba({ id: p.id, ok: false, texto: e instanceof Error ? e.message : 'Fallo de conexión' })
    }
  }

  const guardarCredenciales = async (restaurar?: boolean) => {
    if (!restaurar && cred.contrasena && cred.contrasena !== cred.repetir) {
      toast({ title: 'Las contraseñas no coinciden', variant: 'destructive' }); return
    }
    setGuardando(true)
    try {
      await api('/api/config', { method: 'PUT', body: JSON.stringify({ credenciales: restaurar ? { usuario: cred.usuario, restaurar: true } : { usuario: cred.usuario, contrasena: cred.contrasena } }) })
      setCred((c) => ({ ...c, contrasena: '', repetir: '' }))
      await cargar()
      toast(restaurar
        ? { title: 'Se restauró la contraseña del servidor' }
        : { title: 'Credenciales actualizadas', description: 'En el próximo inicio de sesión use los nuevos datos' })
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error ? e.message : 'No se pudo guardar', variant: 'destructive' })
    } finally { setGuardando(false) }
  }

  if (cargando && !cfg) return <p className="py-8 text-center text-sm text-slate-500">Cargando configuración…</p>

  return (
    <div className="space-y-4">
      {/* ---------- estado general ---------- */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="text-sm font-bold uppercase text-red-900">Configuración de la aplicación</h2>
        <p className="mt-1 text-xs text-slate-500">Solo el administrador puede ver y cambiar esta sección.</p>
        {cfg && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">Datos: {cfg.backend === 'firestore' ? 'Firestore (Google)' : 'local'}</span>
            <span className="rounded-full bg-violet-100 px-3 py-1 font-semibold text-violet-800">IA en uso: {cfg.ia.fuente}</span>
            {cfg.actualizado && <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-500">Actualizada: {new Date(cfg.actualizado).toLocaleString('es-PE')}</span>}
          </div>
        )}
      </div>

      {/* ---------- proveedores de IA ---------- */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold text-slate-800">Proveedores de IA</h3>
          <span className="text-xs text-slate-500">— el proveedor activo se usa en todos los módulos con IA</span>
          <Button size="sm" className="ml-auto bg-red-800 hover:bg-red-900" onClick={() => setForm({ ...VACIO, preset: PRESETS.length - 1 })}>+ Añadir proveedor</Button>
        </div>

        <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50 p-3 text-xs text-violet-900">
          <p className="font-bold">Opciones gratuitas sugeridas (API key sin costo):</p>
          <ul className="mt-1 space-y-1">
            {PRESETS.filter((p) => p.gratis).map((p) => (
              <li key={p.nombre}>
                <span className="font-semibold">{p.nombre}</span> — {p.nota}{' '}
                {p.clave && <a className="font-medium underline" href={p.clave} target="_blank" rel="noreferrer">obtener clave</a>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-violet-700">Registre el proveedor abajo (URL base, clave y modelo) y actívelo. Los planes y modelos gratuitos pueden cambiar: verifique en la web de cada proveedor.</p>
        </div>

        {/* lista de proveedores */}
        <div className="mt-3 space-y-2">
          {cfg?.ia.proveedores.length === 0 && <p className="text-sm text-slate-500">Sin proveedores personalizados. La IA usa las variables de entorno del servidor.</p>}
          {cfg?.ia.proveedores.map((p) => (
            <div key={p.id} className={`rounded-lg border p-3 ${p.activo ? 'border-violet-300 bg-violet-50/60' : 'bg-slate-50'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-800">{p.nombre}</span>
                <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-700">{p.modelo}</span>
                {p.activo && <span className="rounded bg-violet-600 px-2 py-0.5 text-[11px] font-bold text-white">ACTIVO</span>}
                <span className="ml-auto text-[11px] text-slate-500">Clave: {p.apiKeyEstablecida ? p.apiKeyVista : 'no establecida'}</span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-slate-500">{p.baseUrl}</p>
              {prueba && prueba.id === p.id && (
                <>
                  <p className={`mt-2 rounded px-2 py-1 text-xs font-medium ${prueba.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{prueba.ok ? 'Conexión OK — ' : 'Fallo — '}{prueba.texto}</p>
                  {prueba.detalle && <p className="mt-1 rounded bg-slate-100 px-2 py-1 font-mono text-[10px] leading-snug text-slate-600">Detalle técnico: {prueba.detalle}</p>}
                </>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Switch checked={p.activo} onCheckedChange={() => activar(p.id)} disabled={guardando} id={`act-${p.id}`} />
                  <Label htmlFor={`act-${p.id}`} className="text-xs text-slate-600">Activo</Label>
                </div>
                <Button size="sm" variant="outline" onClick={() => probar(p)}>Probar conexión</Button>
                <Button size="sm" variant="outline" onClick={() => setForm({ ...VACIO, id: p.id, nombre: p.nombre, baseUrl: p.baseUrl, modelo: p.modelo, preset: PRESETS.length - 1 })}>Editar</Button>
                <Button size="sm" variant="outline" className="text-red-700 hover:bg-red-50" onClick={() => eliminar(p.id)}>Eliminar</Button>
              </div>
            </div>
          ))}
        </div>

        {/* formulario alta/edición */}
        {form && (
          <div className="mt-4 space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-3">
            <p className="text-sm font-bold text-red-900">{form.id ? 'Editar proveedor' : 'Nuevo proveedor de IA'}</p>
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Plantilla</Label>
              <select
                value={form.preset}
                onChange={(e) => {
                  const i = Number(e.target.value)
                  const p = PRESETS[i]
                  setForm((f) => f ? { ...f, preset: i, nombre: p.nombre.startsWith('Personalizado') ? f.nombre : p.nombre, baseUrl: p.baseUrl, modelo: p.modelo } : f)
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {PRESETS.map((p, i) => <option key={p.nombre} value={i}>{p.nombre}</option>)}
              </select>
              <p className="text-[11px] text-slate-500">{PRESETS[form.preset]?.nota}</p>
              {PRESETS[form.preset]?.clave && <a className="text-[11px] font-semibold text-red-700 underline" href={PRESETS[form.preset].clave} target="_blank" rel="noreferrer">Obtener API key gratuita de {PRESETS[form.preset].nombre}</a>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Nombre</Label>
                <Input value={form.nombre} onChange={(e) => setForm((f) => f ? { ...f, nombre: e.target.value } : f)} placeholder="p. ej. Gemini gratuito" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Modelo</Label>
                <Input value={form.modelo} onChange={(e) => setForm((f) => f ? { ...f, modelo: e.target.value } : f)} placeholder="p. ej. gemini-2.5-flash" />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs text-slate-600">URL base (compatible OpenAI)</Label>
                <Input value={form.baseUrl} onChange={(e) => setForm((f) => f ? { ...f, baseUrl: e.target.value } : f)} placeholder="https://…/v1" className="font-mono text-xs" />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs text-slate-600">API key {form.id && <span className="font-normal text-slate-400">(dejar vacía para conservar la guardada)</span>}</Label>
                <Input type="password" value={form.apiKey} onChange={(e) => setForm((f) => f ? { ...f, apiKey: e.target.value } : f)} placeholder="••••••••••••••••" autoComplete="off" />
                {(() => {
                  const pista = form.apiKey.trim() ? pistaClaveInvalida(form.nombre, form.baseUrl, form.apiKey) : ''
                  return pista ? <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-800">Aviso: {pista}</p> : null
                })()}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" className="bg-red-800 hover:bg-red-900" disabled={guardando} onClick={guardarFormulario}>Guardar</Button>
              <Button size="sm" variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
              {form.baseUrl && form.apiKey && !form.id && (
                <Button size="sm" variant="outline" onClick={() => probar({ id: '', nombre: form.nombre || 'Nuevo', baseUrl: form.baseUrl, modelo: form.modelo, activo: false, apiKeyEstablecida: false, apiKeyVista: '' }, form.apiKey)}>Probar antes de guardar</Button>
              )}
            </div>
            {prueba && prueba.id === '' && (
              <>
                <p className={`rounded px-2 py-1 text-xs font-medium ${prueba.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{prueba.ok ? 'Conexión OK — ' : 'Fallo — '}{prueba.texto}</p>
                {prueba.detalle && <p className="rounded bg-slate-100 px-2 py-1 font-mono text-[10px] leading-snug text-slate-600">Detalle técnico: {prueba.detalle}</p>}
              </>
            )}
          </div>
        )}
      </div>

      {/* ---------- credenciales de acceso ---------- */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-800">Acceso al sistema</h3>
        <p className="mt-1 text-xs text-slate-500">
          Usuario y contraseña para iniciar sesión. {cfg?.credenciales.contrasenaPersonalizada ? 'Actualmente hay una contraseña personalizada (las variables de entorno no se usan).' : 'Actualmente se usa la contraseña definida en las variables de entorno.'}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs text-slate-600">Usuario</Label>
            <Input value={cred.usuario} onChange={(e) => setCred((c) => ({ ...c, usuario: e.target.value }))} autoComplete="username" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-600">Nueva contraseña</Label>
            <Input type="password" value={cred.contrasena} onChange={(e) => setCred((c) => ({ ...c, contrasena: e.target.value }))} placeholder="mín. 8 caracteres (vacío = sin cambio)" autoComplete="new-password" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-600">Repetir contraseña</Label>
            <Input type="password" value={cred.repetir} onChange={(e) => setCred((c) => ({ ...c, repetir: e.target.value }))} autoComplete="new-password" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" className="bg-red-800 hover:bg-red-900" disabled={guardando} onClick={() => guardarCredenciales()}>Guardar acceso</Button>
          {cfg?.credenciales.contrasenaPersonalizada && (
            <Button size="sm" variant="outline" disabled={guardando} onClick={() => guardarCredenciales(true)}>Volver a la contraseña del servidor</Button>
          )}
          <p className="text-[11px] text-slate-400">Guarde la contraseña en un lugar seguro. La sesión actual no se cierra; el cambio aplica al próximo ingreso.</p>
        </div>
      </div>
    </div>
  )
}
