'use client'

// COMPARADOR DE DEPORTISTAS — dashboard de análisis comparativo del módulo de Rendimiento:
//   · Barra de filtros: prueba con autocompletado (catálogo) y temporada (todas / año)
//   · Zona de selección dinámica con arrastrar y soltar (transfer box) con buscador,
//     «Seleccionar todos», reordenar dentro de la zona y quitar (arrastre o botón X)
//   · Radar poligonal dinámico SVG: métricas seleccionables (mejor marca, consistencia,
//     progresión, regularidad, experiencia, mejor puesto) normalizadas 0–100 en el grupo
//   · Evolución cronológica (líneas) y barras de mejor marca por año (pestañas)
//   · Tabla comparativa con ranking automático (mejor valor en verde, rezagado en rojo),
//     Δ% frente al líder y paginación
//   · Informe técnico con IA en panel lateral: enfoque Rendimiento o Continuidad/Retiro,
//     resumen ejecutivo con efecto «máquina de escribir», recomendaciones y proyección
//     de carrera en semáforo (verde/ámbar/rojo) + acciones copiar / PDF / correo
// Solo se listan y comparan deportistas en ESTADO ACTIVO (exclusión automática de inactivos).

import { useEffect, useMemo, useRef, useState } from 'react'
import { BarChart, Bar, CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { ChevronLeft, ChevronRight, Copy, FileDown, GripVertical, Inbox, Loader2, Mail, Plus, RefreshCw, Search, Sparkles, TrendingDown, TrendingUp, X } from 'lucide-react'
import { api, cuerpoIA, TituloSeccion } from './ui-at'
import { TooltipEst, LeyendaLineas } from './charts'
import { MESES_ES } from '@/lib/periodos'
import { CATALOGO } from '@/lib/pruebas'

type Disp = {
  id: number; nombre: string; categoria: string; sexo: string; edad: number | null
  pruebaPrincipal: string | null; n: number; mejorMarca: string | null; mejorValor: number | null; anios: number[]
}
type DispRes = { prueba: string; anios: number[]; atletas: Disp[] }

type Atleta = {
  id: number; nombre: string; categoria: string; sexo: string; edad: number | null; pruebaPrincipal: string | null
  unidad: 'seg' | 'm'
  pb: { marca: string; valor: number; fecha: string } | null
  mejorPeriodo: { marca: string; valor: number; fecha: string; competencia: string } | null
  n: number; progreso: number | null; cv: number | null; mejorPuesto: number | null; aniosActivos: number
  porAnio: { anio: number; mejorValor: number | null; mejorMarca: string | null; n: number }[]
  registros: { fecha: string; valor: number; marca: string; competencia: string; anio: number }[]
}
type Comparacion = { prueba: string; unidad: 'seg' | 'm'; anio: number; esTodos: boolean; anios: number[]; atletas: Atleta[] }

type RecomIA = { nombre: string; texto: string }
type NivelSem = 'VERDE' | 'AMARILLO' | 'ROJO'
type SemIA = { nombre: string; nivel: NivelSem; titulo: string; razon: string }
type InformeIA = { resumen: string; recomendaciones: RecomIA[]; semaforo: SemIA[] }

const MAX_SEL = 8 // tope duro (el backend admite 12); recomendado: 6 para legibilidad
const PALETA = ['#b91c1c', '#0284c7', '#ca8a04', '#166534', '#7331DF', '#0f766e', '#be185d', '#c2410c']
const VIOLETA = '#5B00C5'
const POR_PAGINA = 5

const METRICAS_RADAR = [
  { key: 'marca', label: 'Mejor marca' },
  { key: 'consistencia', label: 'Consistencia' },
  { key: 'progresion', label: 'Progresión' },
  { key: 'regularidad', label: 'Regularidad' },
  { key: 'experiencia', label: 'Experiencia' },
  { key: 'puesto', label: 'Mejor puesto' },
] as const
type MetricaKey = (typeof METRICAS_RADAR)[number]['key']
const FORMA_POLIGONO: Record<number, string> = { 3: 'Triángulo', 4: 'Cuadrilátero', 5: 'Pentágono', 6: 'Hexágono' }

// «2025-03-14T…» → «mar 25»
const etiquetaFecha = (iso: string) => `${MESES_ES[Number(iso.slice(5, 7)) - 1].slice(0, 3)} ${iso.slice(2, 4)}`
const nombreCorto = (nombre: string) => nombre.split(' ').slice(0, 2).join(' ')
const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const normalizarNivel = (v: unknown): NivelSem => {
  const s = String(v ?? '').toUpperCase()
  if (s.includes('VERDE') || s.includes('GREEN')) return 'VERDE'
  if (s.includes('ROJO') || s.includes('RED')) return 'ROJO'
  return 'AMARILLO' // ÁMBAR/AMARILLO/amarillo o valor no reconocido → precaución
}

/** Min-max → 0..100 dentro del grupo. Sin dato → 0. Todos iguales → 70. menorMejor invierte la escala. */
function puntuar(valores: (number | null)[], menorMejor = false): number[] {
  const validos = valores.filter((v): v is number => v != null && Number.isFinite(v))
  if (!validos.length) return valores.map(() => 0)
  const min = Math.min(...validos), max = Math.max(...validos)
  if (max === min) return valores.map((v) => (v == null ? 0 : 70))
  return valores.map((v) => {
    if (v == null) return 0
    let s = ((v - min) / (max - min)) * 100
    if (menorMejor) s = 100 - s
    return Math.round(s)
  })
}

/** Valor crudo de cada atleta para una métrica del radar (null = sin dato). */
const valoresMetrica = (atletas: Atleta[], key: MetricaKey, unidad: string): (number | null)[] =>
  atletas.map((a) => {
    switch (key) {
      case 'marca': return a.mejorPeriodo?.valor ?? null
      case 'consistencia': return a.cv != null ? -a.cv : null // CV menor = mejor → se compara negado
      case 'progresion': return a.progreso ?? null
      case 'regularidad': return a.n || null
      case 'experiencia': return a.aniosActivos || null
      case 'puesto': return a.mejorPuesto ?? null
    }
  })

// ---------- radar poligonal dinámico (SVG propio, sin dependencias) ----------
function Radar({ atletas, metricas, unidad }: { atletas: Atleta[]; metricas: MetricaKey[]; unidad: string }) {
  const cx = 210, cy = 150, r = 104
  const defs = metricas
    .map((k) => METRICAS_RADAR.find((m) => m.key === k))
    .filter((m): m is (typeof METRICAS_RADAR)[number] => !!m)
  const n = defs.length
  const ang = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2
  const punto = (i: number, v: number) => `${(cx + r * v * Math.cos(ang(i))).toFixed(1)},${(cy + r * v * Math.sin(ang(i))).toFixed(1)}`
  const anillos = [0.25, 0.5, 0.75, 1].map((s) => defs.map((_, i) => punto(i, s)).join(' '))
  const series = atletas.map((a, idx) => {
    const puntos = defs.map((m, i) => {
      const crudos = valoresMetrica(atletas, m.key, unidad)
      const scores = puntuar(crudos, m.key === 'consistencia' || m.key === 'puesto' || (m.key === 'marca' && unidad === 'seg'))
      return punto(i, Math.max(0.04, scores[idx] / 100))
    }).join(' ')
    return { nombre: a.nombre, color: PALETA[idx % PALETA.length], puntos }
  })
  return (
    <svg viewBox="0 0 420 306" className="mx-auto h-auto w-full max-w-[420px]" role="img" aria-label="Radar poligonal comparativo normalizado">
      {anillos.map((pts, i) => <polygon key={i} points={pts} fill="none" stroke="#d5dce6" strokeWidth={1} />)}
      {defs.map((m, i) => {
        const cos = Math.cos(ang(i)), sin = Math.sin(ang(i))
        const lx = cx + (r + 24) * cos, ly = cy + (r + 14) * sin
        return (
          <g key={m.key}>
            <line x1={cx} y1={cy} x2={cx + r * cos} y2={cy + r * sin} stroke="#d5dce6" strokeWidth={1} />
            <text x={lx} y={ly + 4} textAnchor={Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end'} fill="#42474e" fontSize={11} fontWeight={700}>{m.label}</text>
          </g>
        )
      })}
      {series.map((s, idx) => (
        <g key={idx}>
          <polygon points={s.puntos} fill={s.color} fillOpacity={0.14} stroke={s.color} strokeWidth={2} />
          {defs.map((m, i) => {
            const crudos = valoresMetrica(atletas, m.key, unidad)
            const scores = puntuar(crudos, m.key === 'consistencia' || m.key === 'puesto' || (m.key === 'marca' && unidad === 'seg'))
            const v = Math.max(0.04, scores[idx] / 100)
            return <circle key={m.key} cx={cx + r * v * Math.cos(ang(i))} cy={cy + r * v * Math.sin(ang(i))} r={3} fill={s.color} />
          })}
        </g>
      ))}
    </svg>
  )
}

// ---------- efecto «máquina de escribir» para el resumen del informe IA ----------
function useMaquinaEscribir(texto: string) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    if (!texto) return
    let i = 0
    const id = setInterval(() => {
      i += 2
      setN(i)
      if (i >= texto.length) clearInterval(id)
    }, 18)
    return () => clearInterval(id)
  }, [texto])
  return texto.slice(0, n)
}

// mover `desdeId` a la posición de `haciaId` (reordenar por arrastre dentro de la zona)
const moverAntesDe = <T,>(lista: T[], desde: T, hacia: T): T[] => {
  if (desde === hacia) return lista
  const sin = lista.filter((x) => x !== desde)
  const pos = sin.indexOf(hacia)
  if (pos < 0) return lista
  sin.splice(pos, 0, desde)
  return sin
}

export default function Comparador() {
  // ===== filtros de contexto =====
  const [prueba, setPrueba] = useState('')
  const [anio, setAnio] = useState('TODOS')
  // ===== transfer box =====
  const [disp, setDisp] = useState<DispRes | null>(null)
  const [cargandoDisp, setCargandoDisp] = useState(false)
  const [errorDisp, setErrorDisp] = useState<string | null>(null)
  const [busq, setBusq] = useState('')
  const [sel, setSel] = useState<number[]>([])
  // ===== comparación =====
  const [comp, setComp] = useState<Comparacion | null>(null)
  const [cargandoComp, setCargandoComp] = useState(false)
  const [errorComp, setErrorComp] = useState<string | null>(null)
  const [grafico, setGrafico] = useState<'linea' | 'barras'>('linea')
  const [pagina, setPagina] = useState(1)
  // ===== radar =====
  const [metricas, setMetricas] = useState<MetricaKey[]>(['marca', 'consistencia', 'progresion', 'regularidad'])
  // ===== arrastre =====
  const [arrastreId, setArrastreId] = useState<number | null>(null)
  const [zonaActiva, setZonaActiva] = useState<'sel' | 'disp' | null>(null)
  // ===== informe IA =====
  const [iaAbierta, setIaAbierta] = useState(false)
  const [enfoque, setEnfoque] = useState<'rendimiento' | 'continuidad'>('rendimiento')
  const [informe, setInforme] = useState<InformeIA | null>(null)
  const [cargandoIA, setCargandoIA] = useState(false)
  const [errorIA, setErrorIA] = useState<string | null>(null)
  const [toastIA, setToastIA] = useState('')
  const temporizadorToast = useRef<ReturnType<typeof setTimeout> | null>(null)

  // prueba → deportistas ACTIVOS disponibles (con debounce)
  useEffect(() => {
    const q = prueba.trim()
    if (q.length < 2) { setDisp(null); setErrorDisp(null); setCargandoDisp(false); return }
    let vive = true
    const id = setTimeout(() => {
      setCargandoDisp(true)
      api<DispRes>(`/api/rendimiento/disponibles?prueba=${encodeURIComponent(q)}`)
        .then((r) => { if (vive) { setDisp(r); setErrorDisp(null) } })
        .catch((e) => { if (vive) { setDisp(null); setErrorDisp(e instanceof Error ? e.message : 'Error al consultar la base de datos') } })
        .finally(() => { if (vive) setCargandoDisp(false) })
    }, 350)
    return () => { vive = false; clearTimeout(id) }
  }, [prueba])

  // selección + prueba + temporada → comparación (actualización en tiempo real)
  useEffect(() => {
    if (sel.length < 2 || !prueba.trim()) { setComp(null); setErrorComp(null); return }
    let vive = true
    setCargandoComp(true)
    setErrorComp(null)
    api<Comparacion>(`/api/rendimiento/comparar?ids=${sel.join(',')}&prueba=${encodeURIComponent(prueba.trim())}&anio=${anio}`)
      .then((c) => { if (vive) { setComp(c); setPagina(1) } })
      .catch((e) => { if (vive) { setComp(null); setErrorComp(e instanceof Error ? e.message : 'Error de conexión con el servidor') } })
      .finally(() => { if (vive) setCargandoComp(false) })
    return () => { vive = false }
  }, [sel, prueba, anio])

  // informe IA: se genera automáticamente al abrir el panel, al cambiar el enfoque
  // o cuando cambian los datos comparados (la vista limpia el informe en ese caso)
  const generarInforme = async (enfoqueSel: 'rendimiento' | 'continuidad') => {
    if (!comp?.atletas.length) return
    setCargandoIA(true)
    setErrorIA(null)
    setToastIA('')
    try {
      const cuerpo = {
        tipo: 'comparativa',
        enfoque: enfoqueSel,
        comparacion: {
          prueba: comp.prueba,
          unidad: comp.unidad,
          periodo: comp.esTodos ? 'TODAS LAS TEMPORADAS' : `AÑO ${comp.anio}`,
          atletas: comp.atletas.map((a) => ({
            nombre: a.nombre, categoria: a.categoria, sexo: a.sexo, edad: a.edad,
            pbHistorica: a.pb?.marca ?? null,
            mejorMarcaPeriodo: a.mejorPeriodo?.marca ?? null,
            registros: a.n,
            progresoPct: a.progreso,
            consistenciaCvPct: a.cv,
            mejorPuesto: a.mejorPuesto,
            temporadasActivas: a.aniosActivos,
            evolucionPorAnio: a.porAnio.map((p) => ({ anio: p.anio, mejor: p.mejorMarca, registros: p.n })),
          })),
        },
      }
      const r = await api<{ json: Partial<InformeIA> }>('/api/ia', { method: 'POST', body: cuerpoIA(cuerpo) })
      const j = r.json ?? {}
      setInforme({
        resumen: String(j.resumen ?? ''),
        recomendaciones: (Array.isArray(j.recomendaciones) ? j.recomendaciones : []).map((x) => {
          if (typeof x === 'string') return { nombre: '', texto: x }
          const o = (x ?? {}) as Partial<RecomIA>
          return { nombre: String(o.nombre ?? ''), texto: String(o.texto ?? '') }
        }).filter((x) => x.texto),
        semaforo: (Array.isArray(j.semaforo) ? j.semaforo : []).map((x) => {
          const o = (x ?? {}) as Partial<SemIA>
          return { nombre: String(o.nombre ?? ''), nivel: normalizarNivel(o.nivel), titulo: String(o.titulo ?? ''), razon: String(o.razon ?? '') }
        }).filter((x) => x.nombre),
      })
    } catch (e) {
      setErrorIA(e instanceof Error ? e.message : 'No se pudo generar el informe con IA')
    } finally {
      setCargandoIA(false)
    }
  }

  useEffect(() => {
    if (!iaAbierta || cargandoIA || errorIA || informe || !comp?.atletas.length) return
    generarInforme(enfoque)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iaAbierta, enfoque, informe, cargandoIA, errorIA, comp])

  const mostrarToast = (texto: string) => {
    setToastIA(texto)
    if (temporizadorToast.current) clearTimeout(temporizadorToast.current)
    temporizadorToast.current = setTimeout(() => setToastIA(''), 2600)
  }

  // ===== gestión de la selección =====
  const limpiarInforme = () => { setInforme(null); setErrorIA(null) }
  const agregar = (id: number) => {
    if (sel.includes(id) || sel.length >= MAX_SEL) return
    limpiarInforme()
    setSel((s) => [...s, id])
  }
  const quitar = (id: number) => {
    if (!sel.includes(id)) return
    limpiarInforme()
    setSel((s) => s.filter((x) => x !== id))
  }
  const seleccionarTodos = () => {
    if (!disp?.atletas.length) return
    limpiarInforme()
    setSel(disp.atletas.slice(0, MAX_SEL).map((a) => a.id))
  }
  const limpiarSeleccion = () => { limpiarInforme(); setSel([]) }
  const reordenar = (desdeId: number, haciaId: number) => {
    limpiarInforme()
    setSel((s) => moverAntesDe(s, desdeId, haciaId))
    setComp((c) => {
      if (!c) return c
      const desde = c.atletas.find((x) => x.id === desdeId)
      const hacia = c.atletas.find((x) => x.id === haciaId)
      if (!desde || !hacia) return c
      return { ...c, atletas: moverAntesDe(c.atletas, desde, hacia) }
    })
  }

  // soltar en una zona (transfer box)
  const soltarEn = (e: React.DragEvent, destino: 'sel' | 'disp') => {
    e.preventDefault()
    setZonaActiva(null)
    if (arrastreId == null) return
    if (destino === 'sel' && !sel.includes(arrastreId)) agregar(arrastreId)
    else if (destino === 'disp' && sel.includes(arrastreId)) quitar(arrastreId)
    setArrastreId(null)
  }
  const iniciarArrastre = (e: React.DragEvent, id: number) => {
    setArrastreId(id)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(id))
  }

  const alternarMetrica = (k: MetricaKey) =>
    setMetricas((ms) => (ms.includes(k) ? (ms.length <= 3 ? ms : ms.filter((x) => x !== k)) : [...ms, k]))

  // ===== panel disponibles (buscador) =====
  const disponibles = useMemo(() => {
    const lista = (disp?.atletas ?? []).filter((a) => !sel.includes(a.id))
    const q = busq.toLowerCase().trim()
    if (!q) return lista
    return lista.filter((a) => `${a.nombre} ${a.categoria} ${a.pruebaPrincipal ?? ''}`.toLowerCase().includes(q))
  }, [disp, sel, busq])

  const seleccionados = useMemo(() => sel.map((id) => {
    const enComp = comp?.atletas.find((x) => x.id === id)
    if (enComp) return { id, nombre: enComp.nombre, detalle: `${enComp.edad ?? '—'} años · ${enComp.categoria}`, marca: enComp.mejorPeriodo?.marca ?? null }
    const d = disp?.atletas.find((x) => x.id === id)
    return { id, nombre: d?.nombre ?? `Deportista ${id}`, detalle: d ? `${d.edad ?? '—'} años · ${d.categoria}` : '', marca: d?.mejorMarca ?? null }
  }), [sel, comp, disp])

  // ===== ranking de la tabla comparativa =====
  const ranking = useMemo(() => {
    if (!comp) return []
    return [...comp.atletas].sort((a, b) => {
      const va = a.mejorPeriodo?.valor, vb = b.mejorPeriodo?.valor
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      return comp.unidad === 'seg' ? va - vb : vb - va
    })
  }, [comp])
  const lider = ranking[0] ?? null
  const deltaLider = (a: Atleta): number | null => {
    const v = a.mejorPeriodo?.valor, vl = lider?.mejorPeriodo?.valor
    if (v == null || vl == null || !lider || v === vl) return null
    return Math.round((comp!.unidad === 'seg' ? ((v - vl) / vl) * 100 : ((vl - v) / vl) * 100) * 10) / 10
  }
  const totalPaginas = Math.max(1, Math.ceil(ranking.length / POR_PAGINA))
  const paginaOk = Math.min(pagina, totalPaginas)
  const visibles = ranking.slice((paginaOk - 1) * POR_PAGINA, paginaOk * POR_PAGINA)

  // resaltes mejor/rezagado por columna (verde/rojo)
  const mejoresProgresiones = useMemo(() => {
    const ps = ranking.map((a) => a.progreso).filter((p): p is number => p != null)
    return { max: ps.length ? Math.max(...ps) : null, min: ps.length ? Math.min(...ps) : null }
  }, [ranking])
  const mejoresCv = useMemo(() => {
    const cvs = ranking.map((a) => a.cv).filter((c): c is number => c != null)
    return { min: cvs.length ? Math.min(...cvs) : null, max: cvs.length ? Math.max(...cvs) : null }
  }, [ranking])

  // ===== datos de los gráficos =====
  const atletasComp = comp?.atletas ?? []
  const filasCrono = useMemo(() => {
    const fechas = [...new Set(atletasComp.flatMap((a) => a.registros.map((r) => r.fecha)))].sort()
    return fechas.map((f) => {
      const fila: Record<string, string | number | null> = { f: etiquetaFecha(f) }
      atletasComp.forEach((a) => {
        const r = a.registros.find((x) => x.fecha === f)
        if (r) fila[`a${a.id}`] = r.valor
      })
      return fila
    })
  }, [atletasComp])
  const filasAnio = useMemo(() => (comp?.anios ?? []).map((y) => {
    const fila: Record<string, string | number | null> = { anio: String(y) }
    atletasComp.forEach((a) => {
      const p = a.porAnio.find((x) => x.anio === y)
      if (p && p.mejorValor != null) fila[`a${a.id}`] = p.mejorValor
    })
    return fila
  }), [comp, atletasComp])

  const tendenciaGrupo = useMemo(() => {
    const ps = atletasComp.map((a) => a.progreso).filter((p): p is number => p != null)
    if (!ps.length) return null
    return Math.round((ps.reduce((x, y) => x + y, 0) / ps.length) * 10) / 10
  }, [atletasComp])

  // ===== informe IA: estado del semáforo por nombre =====
  const nivelDe = (nombre: string): SemIA | null =>
    informe?.semaforo.find((s) => s.nombre === nombre) ?? informe?.semaforo.find((s) => nombre.includes(s.nombre) || s.nombre.includes(nombre)) ?? null

  // ===== acciones del informe =====
  const textoPlanoInforme = () => {
    if (!informe || !comp) return ''
    const periodo = comp.esTodos ? 'todas las temporadas' : `año ${comp.anio}`
    const lineas = [
      `INFORME TÉCNICO COMPARATIVO — ${comp.prueba} (${periodo})`,
      `Sistema de Gestión de Formatos AT · IPD-DINADAF · CAR Cusco — generado con IA`,
      '',
      'RESUMEN EJECUTIVO',
      informe.resumen,
      '',
      'RECOMENDACIONES DE RENDIMIENTO',
      ...informe.recomendaciones.map((r) => `- ${r.nombre ? `${r.nombre}: ` : ''}${r.texto}`),
      '',
      'PROYECCIÓN DE CARRERA (SEMÁFORO)',
      ...informe.semaforo.map((s) => `- [${s.nivel}] ${s.nombre}: ${s.titulo}. ${s.razon}`),
    ]
    return lineas.join('\n')
  }
  const copiarInforme = async () => {
    try {
      await navigator.clipboard.writeText(textoPlanoInforme())
      mostrarToast('Informe copiado al portapapeles.')
    } catch {
      mostrarToast('El navegador bloqueó el portapapeles.')
    }
  }
  const descargarPdf = () => {
    if (!informe || !comp) return
    const w = window.open('', '_blank', 'width=820,height=920')
    if (!w) { mostrarToast('Permite las ventanas emergentes para descargar el PDF.'); return }
    const periodo = comp.esTodos ? 'todas las temporadas' : `año ${comp.anio}`
    const colorSem = (n: NivelSem) => n === 'VERDE' ? '#166534' : n === 'ROJO' ? '#b91c1c' : '#92400e'
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe comparativo — ${escapar(comp.prueba)}</title>
<style>body{font-family:Arial,Helvetica,sans-serif;margin:42px;color:#1f2937}h1{color:${VIOLETA};font-size:19px;margin:0 0 4px}h2{font-size:13px;margin:20px 0 6px;color:#111827;border-bottom:1px solid #e5e7eb;padding-bottom:3px}p,li{font-size:12px;line-height:1.65;text-align:justify}ul{padding-left:18px}.meta{font-size:11px;color:#6b7280;margin-bottom:14px}.nivel{font-weight:bold}</style></head><body>
<h1>Informe técnico comparativo — ${escapar(comp.prueba)}</h1>
<p class="meta">Periodo: ${escapar(periodo)} · Atletas: ${escapar(atletasComp.map((a) => nombreCorto(a.nombre)).join(', '))} · Generado con IA · ${new Date().toLocaleString('es-PE')} · Sistema de Gestión de Formatos AT · IPD-DINADAF · CAR Cusco</p>
<h2>Resumen ejecutivo</h2><p>${escapar(informe.resumen)}</p>
<h2>Recomendaciones de rendimiento</h2><ul>${informe.recomendaciones.map((r) => `<li><b>${escapar(r.nombre)}</b> — ${escapar(r.texto)}</li>`).join('')}</ul>
<h2>Proyección de carrera (semáforo)</h2><ul>${informe.semaforo.map((s) => `<li><span class="nivel" style="color:${colorSem(s.nivel)}">[${escapar(s.nivel)}]</span> <b>${escapar(s.nombre)}</b>: ${escapar(s.titulo)}. ${escapar(s.razon)}</li>`).join('')}</ul>
</body></html>`)
    w.document.close()
    w.focus()
    w.print()
  }
  const enviarCorreo = () => {
    if (!informe || !comp) return
    const periodo = comp.esTodos ? 'todas las temporadas' : `año ${comp.anio}`
    const asunto = `Informe comparativo — ${comp.prueba} (${periodo})`
    window.location.href = `mailto:?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(textoPlanoInforme())}`
  }

  const resumenMaquina = useMaquinaEscribir(informe?.resumen ?? '')
  const iconoTendencia = (p: number | null) =>
    p == null ? null : p > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : p < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : null

  return (
    <div className="space-y-4">
      {/* ===== Barra superior de filtros (contexto) ===== */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <TituloSeccion accion={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
            <span className="h-2 w-2 rounded-full bg-red-800" />
            {prueba.trim() || 'Sin prueba'} · {anio === 'TODOS' ? 'Todas las temporadas' : `Año ${anio}`} · {sel.length} en comparación
          </span>
        }>
          Comparar deportistas — prueba y temporada
        </TituloSeccion>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Prueba atlética</label>
            <input
              list="catalogo-pruebas-comp"
              className="h-9 w-64 rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-red-700 focus:outline-none focus:ring-1 focus:ring-red-700"
              placeholder="Buscar prueba (ej. 5000 m, Jabalina)…"
              value={prueba}
              onChange={(e) => { setPrueba(e.target.value); limpiarSeleccion() }}
            />
            <datalist id="catalogo-pruebas-comp">
              {CATALOGO.map((p) => <option key={p.nombre} value={p.nombre} />)}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Temporada</label>
            <select
              className="h-9 w-48 rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={anio}
              onChange={(e) => { setAnio(e.target.value); limpiarInforme() }}
              disabled={!disp?.anios.length}
            >
              <option value="TODOS">Todas las temporadas</option>
              {(disp?.anios ?? []).map((a) => <option key={a} value={a}>Año {a}</option>)}
            </select>
          </div>
          <p className="pb-1 text-xs text-slate-500">El autocompletado usa el catálogo estandarizado: «5k», «5KM» o «5000 metros» se resuelven a «5000 m».</p>
        </div>
        {cargandoDisp && <p className="pt-2 text-xs text-slate-500">Buscando deportistas activos con registros en esta prueba…</p>}
        {errorDisp && <p className="pt-2 text-xs text-red-700">{errorDisp}</p>}
        {disp && !cargandoDisp && !disp.atletas.length && <p className="pt-2 text-xs text-amber-700">No hay deportistas activos con registros en «{disp.prueba}». Verifica el nombre de la prueba.</p>}
      </div>

      {/* ===== Zona de selección dinámica (transfer box con arrastrar y soltar) ===== */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wide text-red-900">Selección dinámica de deportistas</h3>
            <p className="text-xs text-slate-500">Arrastra del panel izquierdo a la zona de comparación; reordena arrastrando arriba/abajo; solo deportistas en estado activo.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={limpiarSeleccion} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">Limpiar</button>
            <button type="button" onClick={seleccionarTodos} disabled={!disponibles.length} className="rounded-md bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-40">Seleccionar todos</button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Disponibles */}
          <div className="flex flex-col rounded-xl border bg-white p-3 lg:col-span-5">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-800">Disponibles</p>
                <p className="text-[11px] text-slate-500">Activos con registros en la prueba</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-600">{disponibles.length}</span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                placeholder="Buscar deportista o categoría…"
                value={busq}
                onChange={(e) => setBusq(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-2 text-sm focus:border-red-700 focus:outline-none"
              />
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); setZonaActiva('disp') }}
              onDragLeave={() => setZonaActiva(null)}
              onDrop={(e) => soltarEn(e, 'disp')}
              className={`mt-2 flex max-h-72 min-h-[220px] flex-1 flex-col gap-1.5 overflow-y-auto rounded-lg border border-transparent p-1 transition-colors ${zonaActiva === 'disp' ? 'border-red-800 bg-red-50' : ''}`}
            >
              {!prueba.trim() && <p className="m-auto px-4 text-center text-xs text-slate-500">Escribe o elige una prueba para ver los deportistas disponibles.</p>}
              {prueba.trim() && !errorDisp && !cargandoDisp && !disponibles.length && (
                <p className="m-auto px-4 text-center text-xs text-slate-500">{sel.length ? 'Todos los deportistas filtrados están en la zona de comparación.' : 'Sin deportistas activos para esta prueba.'}</p>
              )}
              {disponibles.map((d) => (
                <div
                  key={d.id}
                  draggable
                  onDragStart={(e) => iniciarArrastre(e, d.id)}
                  onDragEnd={() => { setArrastreId(null); setZonaActiva(null) }}
                  className={`flex cursor-grab items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 hover:border-red-800 ${arrastreId === d.id ? 'opacity-45' : ''}`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <GripVertical className="h-4 w-4 shrink-0 text-slate-400" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-slate-800">{d.nombre}</p>
                      <p className="truncate text-[11px] text-slate-500">{d.categoria}{d.pruebaPrincipal ? ` · ${d.pruebaPrincipal}` : ''} · {d.n} registro{d.n === 1 ? '' : 's'}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums text-slate-600">{d.mejorMarca ?? '—'}</span>
                    <button type="button" onClick={() => agregar(d.id)} aria-label={`Añadir ${d.nombre}`} className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white hover:border-red-800 hover:text-red-800 disabled:opacity-40" disabled={sel.length >= MAX_SEL}>
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Zona de comparación */}
          <div className="flex flex-col rounded-xl border bg-white p-3 lg:col-span-7">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-800">Zona de comparación</p>
                <p className="text-[11px] text-slate-500">Arrastra arriba o abajo para reordenar · máximo recomendado: 6 para claridad visual</p>
              </div>
              <span className="rounded-full bg-red-100 px-3 py-0.5 text-xs font-bold tabular-nums text-red-900">{sel.length} activo{sel.length === 1 ? '' : 's'}</span>
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); setZonaActiva('sel') }}
              onDragLeave={() => setZonaActiva(null)}
              onDrop={(e) => soltarEn(e, 'sel')}
              className={`flex max-h-80 min-h-[220px] flex-1 flex-col gap-1.5 overflow-y-auto rounded-xl border-2 border-dashed p-2.5 transition-colors ${zonaActiva === 'sel' ? 'border-red-800 bg-red-50' : 'border-slate-300 bg-slate-50'}`}
            >
              {!sel.length && (
                <div className="m-auto flex flex-col items-center gap-1.5 py-6 text-center">
                  <Inbox className="h-7 w-7 text-slate-400" />
                  <p className="text-sm font-bold text-slate-700">Arrastra deportistas aquí para comparar</p>
                  <p className="text-xs text-slate-500">También puedes pulsar + en cualquier atleta o usar «Seleccionar todos».</p>
                </div>
              )}
              {seleccionados.map((a, idx) => (
                <div
                  key={a.id}
                  draggable
                  onDragStart={(e) => iniciarArrastre(e, a.id)}
                  onDragEnd={() => { setArrastreId(null); setZonaActiva(null) }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (arrastreId != null && arrastreId !== a.id) { reordenar(arrastreId, a.id); setArrastreId(null) } setZonaActiva(null) }}
                  className={`flex cursor-grab items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 hover:border-red-800 ${arrastreId === a.id ? 'opacity-45' : ''}`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <GripVertical className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: PALETA[idx % PALETA.length] }} />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-slate-800">{a.nombre}</p>
                      <p className="truncate text-[11px] text-slate-500">{a.detalle}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums text-slate-700">{a.marca ?? '—'}</span>
                    <button type="button" onClick={() => quitar(a.id)} aria-label={`Quitar ${a.nombre}`} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-800">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              {sel.length > 0 && <p className="pt-1 text-center text-[11px] text-slate-400">Suelta aquí para añadir o reordenar</p>}
            </div>
            {sel.length === 1 && <p className="pt-2 text-xs text-amber-700">Añade al menos un deportista más para generar la comparación.</p>}
            {sel.length > 6 && <p className="pt-2 text-xs text-amber-700">Con más de 6 atletas los gráficos pierden legibilidad; el comparador admite hasta {MAX_SEL}.</p>}
          </div>
        </div>
      </div>

      {cargandoComp && <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-red-800" /></div>}
      {errorComp && !cargandoComp && <p className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-900 shadow-sm">{errorComp}</p>}

      {/* ===== Dashboard de resultados ===== */}
      {comp && !cargandoComp && atletasComp.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wide text-red-900">Dashboard de resultados comparativos</h3>
              <p className="text-xs text-slate-500">Actualización en tiempo real según los deportistas en la zona de comparación · {comp.prueba} · {comp.esTodos ? 'todas las temporadas' : `año ${comp.anio}`}</p>
            </div>
            <button
              type="button"
              onClick={() => setIaAbierta(true)}
              disabled={!comp.atletas.length}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors disabled:opacity-40"
              style={{ background: VIOLETA }}
            >
              <Sparkles className="h-4 w-4" />
              Generar informe con IA
            </button>
          </div>

          {/* Radar + cronológico/barras */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border bg-white p-4 shadow-sm lg:col-span-5">
              <TituloSeccion accion={<span className="text-[11px] font-semibold text-slate-500">{FORMA_POLIGONO[metricas.length] ?? `Polígono (${metricas.length} lados)`} normalizado (0–100)</span>}>
                Radar poligonal dinámico
              </TituloSeccion>
              <div className="flex flex-wrap gap-1.5 pb-2">
                {METRICAS_RADAR.map((m) => {
                  const activa = metricas.includes(m.key)
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => alternarMetrica(m.key)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${activa ? 'border-sky-700 bg-sky-50 text-sky-800' : 'border-slate-300 bg-slate-50 text-slate-500 hover:text-slate-700'}`}
                    >
                      {activa ? '✓' : '+'} {m.label}
                    </button>
                  )
                })}
              </div>
              <Radar atletas={atletasComp} metricas={metricas} unidad={comp.unidad} />
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-2">
                {atletasComp.map((a, i) => (
                  <span key={a.id} className="inline-flex max-w-full items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETA[i % PALETA.length] }} />
                    <span className="truncate">{nombreCorto(a.nombre)}</span>
                  </span>
                ))}
              </div>
              <p className="pt-1 text-[11px] text-slate-400">Cada eje se normaliza dentro del grupo (0–100): «consistencia» y «mejor puesto» premian el mejor valor; en pruebas de tiempo la «mejor marca» premia el menor. Los atletas sin dato en un eje se marcan al mínimo.</p>
            </div>

            <div className="rounded-xl border bg-white p-4 shadow-sm lg:col-span-7">
              <TituloSeccion accion={
                <div className="flex overflow-hidden rounded-md border">
                  <button type="button" onClick={() => setGrafico('linea')} className={`px-2.5 py-1.5 text-[11px] font-bold ${grafico === 'linea' ? 'bg-red-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>Evolución</button>
                  <button type="button" onClick={() => setGrafico('barras')} className={`px-2.5 py-1.5 text-[11px] font-bold ${grafico === 'barras' ? 'bg-red-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>Barras por año</button>
                </div>
              }>
                {grafico === 'linea' ? 'Evolución cronológica de las marcas' : 'Mejor marca por año'}
              </TituloSeccion>
              <div className="h-60 sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  {grafico === 'linea' ? (
                    <LineChart data={filasCrono} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                      <XAxis dataKey="f" axisLine={{ stroke: '#e2e8f0' }} tickLine={false} interval="preserveStartEnd" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis axisLine={false} tickLine={false} width={40} domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <TooltipEst />
                      {atletasComp.map((a, i) => (
                        <Line
                          key={a.id} type="monotone" dataKey={`a${a.id}`}
                          name={`${nombreCorto(a.nombre)} (${a.categoria})`}
                          stroke={PALETA[i % PALETA.length]} strokeWidth={2.5} connectNulls
                          dot={{ r: 3, strokeWidth: 0, fill: PALETA[i % PALETA.length] }} activeDot={{ r: 5 }}
                        />
                      ))}
                    </LineChart>
                  ) : (
                    <BarChart data={filasAnio} margin={{ top: 14, right: 10, bottom: 0, left: -10 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                      <XAxis dataKey="anio" interval={0} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={40} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <TooltipEst />
                      {atletasComp.map((a, i) => (
                        <Bar key={a.id} dataKey={`a${a.id}`} name={nombreCorto(a.nombre)} fill={PALETA[i % PALETA.length]} radius={[4, 4, 0, 0]} maxBarSize={40} />
                      ))}
                    </BarChart>
                  )}
                </ResponsiveContainer>
                <LeyendaLineas items={atletasComp.map((a, i) => ({ clave: a.nombre, color: PALETA[i % PALETA.length] }))} />
              </div>
              <div className={`mt-2 flex items-center justify-between gap-2 rounded-lg px-3 py-2 ${tendenciaGrupo != null && tendenciaGrupo < 0 ? 'bg-amber-50 text-amber-900' : 'bg-sky-50 text-sky-900'}`}>
                <span className="flex items-center gap-1.5 text-xs">
                  {iconoTendencia(tendenciaGrupo)}
                  {tendenciaGrupo == null
                    ? 'Sin datos de tendencia para el periodo comparado.'
                    : `Tendencia del grupo: ${tendenciaGrupo > 0 ? 'mejora' : tendenciaGrupo < 0 ? 'retroceso' : 'estabilidad'} promedio de ${Math.abs(tendenciaGrupo)} % respecto a la primera marca del periodo.`}
                </span>
                <span className="text-xs font-semibold tabular-nums">{comp.esTodos ? (comp.anios.length ? `${comp.anios[0]}–${comp.anios[comp.anios.length - 1]}` : '') : `Año ${comp.anio}`}</span>
              </div>
              {comp.unidad === 'seg' && <p className="pt-1 text-[11px] text-slate-400">En pruebas de tiempo, bajar = mejorar.</p>}
            </div>
          </div>

          {/* Tabla comparativa con ranking automático */}
          <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-sm font-bold uppercase tracking-wide text-red-900">Tabla comparativa y ranking automático</p>
                <p className="text-xs text-slate-500">Mejores marcas resaltadas en verde; valores rezagados o caídas en rojo.</p>
              </div>
              <div className="flex gap-2">
                <span className="rounded-full bg-green-100 px-2.5 py-1 text-[11px] font-bold text-green-800">Mejor valor</span>
                <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-800">Menor desempeño</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    {['Rank', 'Deportista', 'Edad', 'Mejor marca', 'Δ vs líder', 'Consistencia', 'Progresión Δ%', 'Registros', 'Estado IA'].map((h) => (
                      <th key={h} className="border-b border-slate-200 px-3 py-2.5 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibles.map((a, i) => {
                    const posGlobal = (paginaOk - 1) * POR_PAGINA + i + 1
                    const esLider = lider?.id === a.id
                    const peorMarca = ranking[ranking.length - 1]?.id === a.id && ranking.length > 1
                    const dLid = deltaLider(a)
                    const mejorProg = a.progreso != null && a.progreso === mejoresProgresiones.max && ranking.length > 1
                    const peorProg = a.progreso != null && a.progreso === mejoresProgresiones.min && ranking.length > 1 && mejoresProgresiones.max !== mejoresProgresiones.min
                    const mejorCv = a.cv != null && a.cv === mejoresCv.min && ranking.length > 1
                    const sem = nivelDe(a.nombre)
                    return (
                      <tr key={a.id} className={i % 2 ? 'bg-slate-50/60' : ''}>
                        <td className="px-3 py-2.5 font-bold text-slate-700">{posGlobal}</td>
                        <td className="px-3 py-2.5">
                          <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: PALETA[atletasComp.findIndex((x) => x.id === a.id) % PALETA.length] }} />
                          <span className="font-semibold text-slate-800">{a.nombre}</span>
                          <span className="ml-1 text-slate-400">({a.categoria})</span>
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums">{a.edad ?? '—'}</td>
                        <td className={`px-3 py-2.5 text-center font-bold tabular-nums ${esLider ? 'bg-green-50 text-green-800' : peorMarca ? 'bg-red-50 text-red-800' : 'text-slate-800'}`}>
                          {a.mejorPeriodo?.marca ?? '—'}
                          {a.mejorPeriodo && <span className="block text-[10px] font-normal text-slate-400">{a.mejorPeriodo.fecha.slice(0, 10)}</span>}
                        </td>
                        <td className={`px-3 py-2.5 text-center font-semibold tabular-nums ${dLid == null ? 'text-slate-400' : 'text-slate-700'}`}>
                          {dLid == null ? (esLider ? 'líder' : '—') : `+${dLid} %`}
                        </td>
                        <td className={`px-3 py-2.5 text-center font-semibold tabular-nums ${mejorCv ? 'bg-green-50 text-green-800' : 'text-slate-700'}`}>
                          {a.cv != null ? `${a.cv} %` : '—'}
                        </td>
                        <td className={`px-3 py-2.5 text-center font-semibold tabular-nums ${mejorProg ? 'bg-green-50 text-green-800' : peorProg ? 'bg-red-50 text-red-800' : 'text-slate-700'}`}>
                          {a.progreso == null ? '—' : `${a.progreso > 0 ? '+' : ''}${a.progreso} %`}
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums">{a.n}</td>
                        <td className="px-3 py-2.5">
                          {sem ? (
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${sem.nivel === 'VERDE' ? 'bg-green-100 text-green-800' : sem.nivel === 'AMARILLO' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: sem.nivel === 'VERDE' ? '#16a34a' : sem.nivel === 'AMARILLO' ? '#d97706' : '#dc2626' }} />
                              {sem.nivel === 'VERDE' ? 'Continuidad' : sem.nivel === 'AMARILLO' ? 'Reevaluar' : 'Transición'}
                            </span>
                          ) : <span className="text-slate-300">—</span>}
                        </td>
                      </tr>
                    )
                  })}
                  {!visibles.length && <tr><td colSpan={9} className="py-6 text-center text-slate-500">Sin deportistas comparables en este periodo.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2">
              <span className="text-xs text-slate-500">Mostrando {(paginaOk - 1) * POR_PAGINA + 1}–{Math.min(paginaOk * POR_PAGINA, ranking.length)} de {ranking.length} deportistas</span>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={paginaOk <= 1} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                  <ChevronLeft className="h-3.5 w-3.5" /> Anterior
                </button>
                <button type="button" onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))} disabled={paginaOk >= totalPaginas} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                  Siguiente <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {comp.unidad === 'seg'
              ? <p className="px-4 py-2 text-[11px] text-slate-400">Δ vs líder positivo = detrás del líder (marca mayor). Δ% de progresión positivo = bajó su tiempo.</p>
              : <p className="px-4 py-2 text-[11px] text-slate-400">Δ vs líder positivo = detrás del líder (marca menor). Δ% de progresión positivo = lanzó/saltó más lejos.</p>}
          </div>
        </div>
      )}

      {/* ===== Panel lateral deslizable: Informe técnico con IA ===== */}
      {iaAbierta && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setIaAbierta(false)} />
          <aside className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl sm:max-w-md" role="dialog" aria-label="Informe técnico con IA">
            <header className="flex items-center justify-between gap-2 border-b border-[#D3BBFF] bg-[#F7EDFF] px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white" style={{ background: VIOLETA }}>
                  <Sparkles className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-[#3F008D]">Informe técnico con IA</p>
                  <p className="text-[11px] text-[#3F008D]">Motor generativo · análisis comparativo</p>
                </div>
              </div>
              <button type="button" onClick={() => setIaAbierta(false)} aria-label="Cerrar panel de IA" className="flex h-8 w-8 items-center justify-center rounded-md text-[#3F008D] hover:bg-[#D3BBFF]">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Enfoque del informe</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => { setEnfoque('rendimiento'); limpiarInforme() }}
                  className={`rounded-md px-2 py-2 text-xs font-bold transition-colors ${enfoque === 'rendimiento' ? 'text-white' : 'text-slate-600 hover:text-slate-800'}`}
                  style={enfoque === 'rendimiento' ? { background: VIOLETA } : undefined}
                >
                  Rendimiento
                </button>
                <button
                  type="button"
                  onClick={() => { setEnfoque('continuidad'); limpiarInforme() }}
                  className={`rounded-md px-2 py-2 text-xs font-bold transition-colors ${enfoque === 'continuidad' ? 'text-white' : 'text-slate-600 hover:text-slate-800'}`}
                  style={enfoque === 'continuidad' ? { background: VIOLETA } : undefined}
                >
                  Continuidad / Retiro
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
              {cargandoIA && (
                <div className="flex items-center gap-2.5 rounded-lg border border-[#D3BBFF] bg-[#F7EDFF] px-3 py-3 text-sm text-[#3F008D]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analizando KPIs y redactando el informe…
                </div>
              )}
              {errorIA && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                  <p className="font-semibold">No se pudo generar el informe</p>
                  <p className="pb-2 text-xs">{errorIA}</p>
                  <button type="button" onClick={() => { setErrorIA(null); setInforme(null) }} className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-bold text-white" style={{ background: VIOLETA }}>
                    <RefreshCw className="h-3.5 w-3.5" /> Reintentar
                  </button>
                </div>
              )}
              {!cargandoIA && !errorIA && !comp?.atletas.length && (
                <p className="rounded-lg border bg-slate-50 p-3 text-sm text-slate-500">Selecciona al menos dos deportistas con registros para habilitar el informe IA.</p>
              )}
              {!cargandoIA && !errorIA && comp?.atletas.length && !informe && (
                <p className="rounded-lg border bg-slate-50 p-3 text-sm text-slate-500">Preparando el informe para {comp.atletas.length} atleta{comp.atletas.length === 1 ? '' : 's'}…</p>
              )}

              {informe && (
                <>
                  <section>
                    <div className="mb-1.5 flex items-center justify-between">
                      <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                        <Sparkles className="h-4 w-4" style={{ color: VIOLETA }} /> Resumen ejecutivo
                      </h4>
                      <button type="button" onClick={() => { setInforme(null); setErrorIA(null) }} className="inline-flex items-center gap-1 text-[11px] font-bold hover:underline" style={{ color: VIOLETA }}>
                        <RefreshCw className="h-3.5 w-3.5" /> Regenerar
                      </button>
                    </div>
                    <div className="rounded-lg border border-[#D3BBFF] bg-[#F7EDFF] p-3">
                      <p className="text-justify text-[13px] leading-relaxed text-[#3F008D]">
                        {resumenMaquina}
                        {resumenMaquina.length < informe.resumen.length && <span className="animate-pulse">▍</span>}
                      </p>
                    </div>
                  </section>

                  {informe.recomendaciones.length > 0 && (
                    <section>
                      <h4 className="mb-1.5 text-sm font-bold text-slate-800">Recomendaciones de rendimiento</h4>
                      <div className="space-y-2">
                        {informe.recomendaciones.map((r, i) => (
                          <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                            {r.nombre && <p className="pb-0.5 text-xs font-bold" style={{ color: VIOLETA }}>{r.nombre}</p>}
                            <p className="text-[13px] leading-relaxed text-slate-700">{r.texto}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {informe.semaforo.length > 0 && (
                    <section>
                      <h4 className="mb-1.5 text-sm font-bold text-slate-800">Proyección de carrera (semáforo)</h4>
                      <div className="space-y-2">
                        {informe.semaforo.map((s, i) => (
                          <div key={i} className={`rounded-lg border p-2.5 ${s.nivel === 'VERDE' ? 'border-green-200 bg-green-50' : s.nivel === 'AMARILLO' ? 'border-amber-200 bg-amber-50' : 'border-red-200 bg-red-50'}`}>
                            <p className="flex items-center gap-1.5 pb-0.5 text-xs font-bold">
                              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${s.nivel === 'VERDE' ? 'bg-green-100 text-green-800' : s.nivel === 'AMARILLO' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.nivel === 'VERDE' ? '#16a34a' : s.nivel === 'AMARILLO' ? '#d97706' : '#dc2626' }} />
                                {s.nivel}
                              </span>
                              <span className="text-slate-800">{s.nombre}</span>
                            </p>
                            <p className="text-xs font-semibold text-slate-700">{s.titulo}</p>
                            <p className="text-[13px] leading-relaxed text-slate-600">{s.razon}</p>
                          </div>
                        ))}
                      </div>
                      <p className="pt-1.5 text-[11px] text-slate-400">Semáforo orientativo generado con IA a partir de la edad, la evolución por temporadas y la consistencia; la decisión final corresponde al cuerpo técnico.</p>
                    </section>
                  )}
                </>
              )}
            </div>

            <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
              {toastIA && <p className="w-full rounded-md bg-green-100 px-3 py-1.5 text-center text-xs font-bold text-green-800">{toastIA}</p>}
              <button type="button" onClick={copiarInforme} disabled={!informe} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40">
                <Copy className="h-4 w-4" /> Copiar
              </button>
              <button type="button" onClick={descargarPdf} disabled={!informe} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40">
                <FileDown className="h-4 w-4" /> Descargar PDF
              </button>
              <button type="button" onClick={enviarCorreo} disabled={!informe} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-bold text-white disabled:opacity-40" style={{ background: VIOLETA }}>
                <Mail className="h-4 w-4" /> Enviar
              </button>
            </footer>
          </aside>
        </div>
      )}
    </div>
  )
}
