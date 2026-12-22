'use client'

// Componentes compartidos del Sistema AT
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { FileSpreadsheet, FileText, Sparkles, Loader2 } from 'lucide-react'
import { MESES_ES } from '@/lib/periodos'
import { MODELOS_IA, MODELO_DEFECTO, idModeloValido } from '@/lib/modelos-ia'

export async function api<T>(url: string, opciones?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...opciones, headers: { 'Content-Type': 'application/json', ...(opciones?.headers ?? {}) } })
  // Acepta respuestas no-JSON (ej. error 500 HTML) sin romper con SyntaxError
  let datos: { error?: string } | null = null
  try { datos = await res.json() } catch { /* cuerpo no JSON */ }
  if (!res.ok) {
    // 504: la función del servidor agotó su tiempo (p. ej. informe largo con IA
    // cuando el proveedor va lento) — mensaje orientado al usuario
    const porEstado = res.status === 504
      ? 'El servidor tardó demasiado en responder (límite de tiempo de la función). Intente de nuevo: los proveedores de IA de la cadena se ajustan automáticamente, y si persiste use un modelo más rápido en Configuración.'
      : undefined
    throw new Error(datos?.error ?? porEstado ?? `Error ${res.status} de comunicación con el servidor`)
  }
  return datos as T
}

export async function descargar(url: string, nombre: string) {
  const res = await fetch(url)
  if (!res.ok) {
    const e = await res.json().catch(() => null)
    throw new Error(e?.error ?? 'Error al generar el archivo')
  }
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

// ---------- Selección del modelo IA (3 modelos disponibles) ----------
const CLAVE_MODELO_IA = 'car_modelo_ia'

/** modelo guardado en este navegador (cadena vacía = el del servidor) */
export function modeloIASeleccionado(): string {
  if (typeof window === 'undefined') return ''
  try { return idModeloValido(window.localStorage.getItem(CLAVE_MODELO_IA)) } catch { return '' }
}

/** cuerpo de una petición a /api/ia: incluye el modelo elegido en la interfaz */
export function cuerpoIA(datos: Record<string, unknown>): string {
  return JSON.stringify({ ...datos, modelo: modeloIASeleccionado() })
}

/** Selector del modelo IA — se muestra una vez en el encabezado y vale para todo el sistema */
export function SelectorModeloIA() {
  const [modelo, setModelo] = useState('')
  useEffect(() => { setModelo(modeloIASeleccionado()) }, []) // hidratar desde localStorage
  const defecto = MODELOS_IA.find((m) => m.id === MODELO_DEFECTO)?.nombre ?? 'servidor'
  return (
    <label className="flex items-center gap-1.5 text-xs font-semibold" title="Modelo de IA usado al redactar informes y respuestas">
      <Sparkles className="h-3.5 w-3.5 text-yellow-300" />
      <span className="hidden text-red-100 md:inline">Modelo IA:</span>
      <select
        className="h-8 rounded-md border border-white/30 bg-white px-2 text-xs text-slate-700"
        value={modelo}
        onChange={(e) => {
          setModelo(e.target.value)
          try { window.localStorage.setItem(CLAVE_MODELO_IA, e.target.value) } catch { /* sin almacenamiento */ }
        }}
      >
        <option value="">Automático ({defecto})</option>
        {MODELOS_IA.map((m) => <option key={m.id} value={m.id} title={m.detalle}>{m.nombre}</option>)}
      </select>
    </label>
  )
}

export function Kpi({ titulo, valor, detalle, icono, compacto }: { titulo: string; valor: string | number; detalle?: string; icono?: React.ReactNode; compacto?: boolean }) {
  // compacto: letra al 60% del tamaño normal (valor 24px→14.4px, título 12px→7.2px) — AT-F1 (50% pedido + 20% más grande)
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className={`${compacto ? 'text-[7.2px]' : 'text-xs'} font-medium uppercase tracking-wide text-slate-500`}>{titulo}</p>
        {icono && <span className="text-red-800">{icono}</span>}
      </div>
      <p className={`mt-1 ${compacto ? 'text-[14.4px]' : 'text-2xl'} font-bold text-slate-900`}>{valor}</p>
      {detalle && <p className={`mt-0.5 ${compacto ? 'text-[7.2px]' : 'text-xs'} text-slate-500`}>{detalle}</p>}
    </div>
  )
}

export function TituloSeccion({ children, accion }: { children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
      <h3 className="text-sm font-bold uppercase tracking-wide text-red-900">{children}</h3>
      {accion}
    </div>
  )
}

export function BotonesExportar({ params, nombreBase }: { params: Record<string, string>; nombreBase: string }) {
  const [cargando, setCargando] = useState<'xlsx' | 'pdf' | null>(null)
  const [error, setError] = useState('')
  const descargar1 = async (formato: 'xlsx' | 'pdf') => {
    setCargando(formato)
    setError('')
    try {
      const qs = new URLSearchParams({ ...params, formato }).toString()
      await descargar(`/api/export?${qs}`, nombreBase + (formato === 'pdf' ? '.pdf' : '.xlsx'))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el archivo')
    } finally {
      setCargando(null)
    }
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="border-red-800 text-red-900 hover:bg-red-50" disabled={!!cargando} onClick={() => descargar1('xlsx')}>
          {cargando === 'xlsx' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel
        </Button>
        <Button size="sm" variant="outline" className="border-red-800 text-red-900 hover:bg-red-50" disabled={!!cargando} onClick={() => descargar1('pdf')}>
          {cargando === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} PDF
        </Button>
      </div>
      {error && <p className="max-w-xs text-right text-xs text-red-700">{error}</p>}
    </div>
  )
}

export function BotonIA({ onClick, children, cargando }: { onClick: () => void; children?: React.ReactNode; cargando: boolean }) {
  return (
    <Button size="sm" className="bg-red-800 text-white hover:bg-red-900" disabled={cargando} onClick={onClick}>
      {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      {children || 'Redactar con IA'}
    </Button>
  )
}

export function AreaIA({ etiqueta, valor, onChange, onGenerar, cargando, filas = 4 }: {
  etiqueta: string; valor: string; onChange: (v: string) => void; onGenerar: () => void; cargando: boolean; filas?: number
}) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">{etiqueta}</label>
        <BotonIA onClick={onGenerar} cargando={cargando} />
      </div>
      <textarea
        className="min-h-24 w-full rounded-md border border-slate-300 bg-white p-2 text-sm focus:border-red-700 focus:outline-none"
        rows={filas} value={valor} onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

export function SelectorMes({ valor, onChange, incluirAnio }: { valor: string; onChange: (v: string) => void; incluirAnio?: boolean }) {
  if (incluirAnio) {
    const hoy = new Date().getUTCFullYear()
    const anios: number[] = []
    for (let y = hoy + 1; y >= hoy - 5; y--) anios.push(y) // año siguiente hacia 5 años atrás (dinámico)
    return (
      <select
        className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
        value={valor.slice(0, 4)}
        onChange={(e) => onChange(`${e.target.value}-01`)}
      >
        {anios.map((y) => <option key={y} value={y}>{`AÑO ${y}`}</option>)}
      </select>
    )
  }
  return <input type="month" className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm" value={valor} onChange={(e) => onChange(e.target.value)} />
}

export const etiquetaMes = (ref: string) => {
  const [y, m] = ref.split('-').map(Number)
  return `${MESES_ES[m - 1]} ${y}`
}

export type Deportista = {
  id: number; orden: number; apellidoPaterno: string; apellidoMaterno: string; nombres: string; dni: string
  sexo: string; fechaIngreso: string | null; deporte: string; fechaNacimiento: string; nivelTecnico: string
  modalidad: string; telefono: string | null; procedencia: string; categoria: string; pad: boolean
  entrenador: string | null; prueba: string | null; activo: boolean; retirado: boolean
  fechaVencimientoContinuidad: string | null; fechaCaducidadAval: string | null
}

// Estado del aval médico según fecha de caducidad: VIGENTE / POR VENCER (≤30 días) / EXPIRADO
export function estadoAval(fechaCaducidad: string | null | undefined): { texto: string; clase: string } {
  if (!fechaCaducidad) return { texto: 'SIN REGISTRO', clase: 'bg-slate-100 text-slate-500' }
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  const f = new Date(fechaCaducidad); f.setHours(0, 0, 0, 0)
  const dias = Math.round((f.getTime() - hoy.getTime()) / 86400000)
  if (dias < 0) return { texto: 'EXPIRADO', clase: 'bg-red-100 text-red-800' }
  if (dias <= 30) return { texto: 'POR VENCER', clase: 'bg-amber-100 text-amber-800' }
  return { texto: 'VIGENTE', clase: 'bg-green-100 text-green-800' }
}

// Edad calculada a partir de la fecha de nacimiento (años cumplidos)
export function calcularEdad(fechaNacimiento: string | Date | null | undefined): number | null {
  if (!fechaNacimiento) return null
  const n = new Date(fechaNacimiento)
  if (isNaN(n.getTime())) return null
  const hoy = new Date()
  let e = hoy.getFullYear() - n.getFullYear()
  const m = hoy.getMonth() - n.getMonth()
  if (m < 0 || (m === 0 && hoy.getDate() < n.getDate())) e--
  return e
}

export function useDeportistas() {
  const [lista, setLista] = useState<Deportista[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const recargar = async () => {
    setCargando(true)
    try {
      setLista(await api<Deportista[]>('/api/deportistas'))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar los deportistas')
    } finally {
      setCargando(false)
    }
  }
  useEffect(() => { recargar() }, [])
  return { lista, cargando, error, recargar, setLista }
}

export const nombreCompletoUI = (d: Pick<Deportista, 'apellidoPaterno' | 'apellidoMaterno' | 'nombres'>) =>
  `${d.apellidoPaterno} ${d.apellidoMaterno} ${d.nombres}`.replace(/\s+/g, ' ').trim()

export const BadgeCat = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">{children}</span>
)

export const PALETA = ['#b91c1c', '#ea580c', '#ca8a04', '#166534', '#57534e', '#7c2d12']
export const PALETA_SEXO: Record<string, string> = { MASCULINO: '#1e40af', FEMENINO: '#be185d' }

// ===== Utilidades de gráficos compartidas (recharts) =====

// Leyenda propia (chips con punto de color): reemplaza la leyenda de recharts para que no se superponga en pantallas pequeñas
export const Chips = ({ items }: { items: { clave: string; total: number; color: string }[] }) => (
  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
    {items.map((x) => (
      <span key={x.clave} className="inline-flex max-w-full items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.color }} /><span className="truncate">{x.clave}: {x.total}</span>
      </span>
    ))}
  </div>
)

// Detecta pantallas pequeñas (para reordenar/redibujar los gráficos)
export function useEsMovil(): boolean {
  const [movil, setMovil] = useState(false)
  useEffect(() => {
    const f = () => setMovil(window.innerWidth < 640)
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return movil
}
