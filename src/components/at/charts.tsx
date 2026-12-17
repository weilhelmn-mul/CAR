'use client'

// GRÁFICOS COMPARTIDOS DEL SISTEMA AT — estilo unificado, legible en PC y celular.
// Principios de diseño aplicados a todos los gráficos:
//  · Ejes limpios (sin líneas de tick), cuadrícula solo horizontal y muy tenue
//  · Valores visibles sobre las barras (útil en táctil, donde el tooltip es incómodo)
//  · Tooltip estilizado compacto (borde, sombra, tipografía 12 px)
//  · Leyendas propias tipo "chips" (nunca la leyenda nativa de recharts, que se desborda)
//  · Estados vacíos explícitos en lugar de ejes vacíos

import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie,
  CartesianGrid, LabelList, type TooltipProps,
} from 'recharts'
import { Chips } from './ui-at'
import { fmtFecha } from '@/lib/periodos'

const GRIS_TEXTO = '#64748b'   // slate-500
const GRIS_GRID = '#eef2f7'    // casi slate-100

// ===== Tooltip estilizado (compacto, con borde y sombra) =====
const estiloTooltip = {
  contentStyle: {
    borderRadius: 10, border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(15,23,42,.10)',
    fontSize: 12, padding: '6px 10px', background: '#ffffff',
  },
  labelStyle: { fontWeight: 700, color: '#0f172a', marginBottom: 2 },
  itemStyle: { color: '#334155', fontSize: 12 },
} as const

export function TooltipEst(props: Omit<TooltipProps<number, string>, 'cursor'> & { cursor?: object | boolean }) {
  const { cursor, ...resto } = props
  return <Tooltip cursor={cursor ?? { fill: 'rgba(148,163,184,0.12)' }} {...estiloTooltip} {...resto} />
}

// ===== Eje Y compartido (enteros, sin línea) =====
const EjeY = ({ ancho = 26 }: { ancho?: number }) => (
  <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={ancho} tick={{ fontSize: 11, fill: GRIS_TEXTO }} />
)

// ===== Gráfico de barras verticales (1 serie) =====
export function GraficoBarras({
  data, colores, color = '#b91c1c', alto = 'h-44 sm:h-52', mostrarValores = true, formatoX, mensajeVacio = 'Sin datos para mostrar', ocultarCeros = false,
}: {
  data: { clave: string; total: number }[]
  colores?: string[]            // color por barra (paleta categorizada)
  color?: string                // color único para toda la serie
  alto?: string                 // clases tailwind de altura del contenedor
  mostrarValores?: boolean
  formatoX?: (v: string) => string
  mensajeVacio?: string
  ocultarCeros?: boolean        // no dibuja el "0" sobre barras vacías (series largas, ej. 12 meses)
}) {
  if (!data.length) return <div className={`${alto} flex items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-400`}>{mensajeVacio}</div>
  const rotar = data.length > 6 && !!formatoX // con muchas categorías inclina un poco las etiquetas
  const muchas = data.length > 8 // series largas: margen lateral para que la 1ª/última etiqueta no se recorte
  return (
    <div className={alto}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 14, right: muchas ? 10 : 6, bottom: 0, left: muchas ? -4 : -14 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRIS_GRID} />
          <XAxis
            dataKey="clave" interval={0} axisLine={{ stroke: '#e2e8f0' }} tickLine={false}
            tick={{ fontSize: 11, fill: GRIS_TEXTO }} angle={rotar ? -28 : 0} textAnchor={rotar ? 'end' : 'middle'} height={rotar ? 34 : 26}
            tickFormatter={formatoX}
          />
          <EjeY />
          <TooltipEst />
          <Bar dataKey="total" name="Deportistas" radius={[4, 4, 0, 0]} maxBarSize={46}>
            {data.map((_, i) => <Cell key={i} fill={colores ? colores[i % colores.length] : color} />)}
            {mostrarValores && <LabelList dataKey="total" position="top" formatter={(v: number) => (ocultarCeros && v === 0 ? '' : v)} style={{ fontSize: 11, fontWeight: 700, fill: '#475569' }} />}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

// ===== Leyenda simple para series de líneas (sin total) =====
export const LeyendaLineas = ({ items }: { items: { clave: string; color: string }[] }) => (
  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
    {items.map((x) => (
      <span key={x.clave} className="inline-flex max-w-full items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
        <span className="h-1.5 w-3 shrink-0 rounded-full" style={{ background: x.color }} /><span className="truncate">{x.clave}</span>
      </span>
    ))}
  </div>
)

// ===== Tooltip rico para marcas: marca grande + puesto, competencia, lugar y fecha =====
// Se usa como content de <Tooltip content={<TooltipMarca />}>; lee el objeto del punto activo.
export type PuntoMarca = {
  marca?: string | null
  puesto?: number | null
  competencia?: string | null
  sede?: string | null
  fecha?: string | null
  prueba?: string | null
}

const TEXTO_MEDALLA: Record<number, string> = { 1: 'ORO', 2: 'PLATA', 3: 'BRONCE' }

export function TooltipMarca(props: { active?: boolean; payload?: { payload?: PuntoMarca }[]; titulo?: string; mostrarPrueba?: boolean }) {
  const { active, payload, titulo, mostrarPrueba } = props
  const d = active ? payload?.[0]?.payload : null
  if (!d) return null
  const encabezado = titulo ?? (mostrarPrueba ? d.prueba : null)
  return (
    <div className="min-w-44 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      {encabezado && <p className="mb-0.5 font-bold uppercase tracking-wide text-red-900">{encabezado}</p>}
      <p className="text-lg font-black leading-tight text-slate-900">{d.marca ?? '—'}</p>
      <div className="mt-1 space-y-0.5 text-slate-600">
        {d.puesto != null && (
          <p>
            <span className="font-semibold text-slate-400">Puesto: </span>
            <b className="text-slate-800">{d.puesto}°{TEXTO_MEDALLA[d.puesto] ? ` — ${TEXTO_MEDALLA[d.puesto]}` : ''}</b>
          </p>
        )}
        {d.competencia && <p><span className="font-semibold text-slate-400">Competencia: </span><span className="font-medium text-slate-800">{d.competencia}</span></p>}
        {d.sede && <p><span className="font-semibold text-slate-400">Lugar: </span><span className="font-medium text-slate-800">{d.sede}</span></p>}
        {d.fecha && <p><span className="font-semibold text-slate-400">Fecha: </span>{fmtFecha(d.fecha)}</p>}
      </div>
    </div>
  )
}

// ===== Gráfico de dona (1 dimensión) con total al centro y chips de leyenda =====
export function GraficoDonut({
  data, alto = 'h-40 sm:h-48', leyenda = true, etiquetaCentro = 'total',
}: {
  data: { clave: string; total: number; color: string }[]
  alto?: string
  leyenda?: boolean
  etiquetaCentro?: string
}) {
  const total = data.reduce((a, x) => a + x.total, 0)
  if (!data.length || total === 0) {
    return (
      <div>
        <div className={`${alto} flex items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-400`}>Sin datos</div>
        {leyenda && <Chips items={[]} />}
      </div>
    )
  }
  return (
    <div>
      <div className={`relative ${alto}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data} dataKey="total" nameKey="clave" cx="50%" cy="50%"
              innerRadius="60%" outerRadius="88%" paddingAngle={data.length > 1 ? 2 : 0}
              stroke="#ffffff" strokeWidth={2}
            >
              {data.map((x) => <Cell key={x.clave} fill={x.color} />)}
            </Pie>
            <TooltipEst cursor={false} />
          </PieChart>
        </ResponsiveContainer>
        {/* total al centro de la dona */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-black leading-none text-slate-800">{total}</span>
          <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">{etiquetaCentro}</span>
        </div>
      </div>
      {leyenda && <Chips items={data} />}
    </div>
  )
}
