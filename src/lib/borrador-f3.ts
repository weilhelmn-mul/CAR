// Borrador técnico del AT-F3 SIN IA — respaldo cuando ningún proveedor de IA
// está disponible. Los textos se arman SOLO con datos reales del sistema
// (resultados del periodo, porcentajes guardados, horario y ficha del
// deportista): no se inventan marcas, nombres ni cifras.
import { nombreCompleto, fmtFecha } from './periodos'

type ResultadoMin = { fecha: Date; competencia: string; prueba: string; marca: string }

type F3Min = {
  asistencia: number | null; cumplimiento: number | null
  horario: unknown // JsonValue de Prisma: se lee con guarda en tiempo de uso
} | null

export type BorradorF3 = {
  objetivos: string; testControles: string; detallePreparacion: string
  competencias: string; cumplimientoObjetivos: string; evaluacionGeneral: string
}

function nivel(p: number | null): string | null {
  if (p == null) return null
  if (p >= 85) return 'niveles óptimos'
  if (p >= 70) return 'niveles adecuados'
  return 'niveles que requieren reforzamiento'
}

export function borradorF3(dep: { [k: string]: unknown }, f3: F3Min, resultados: ResultadoMin[], etiqueta: string): BorradorF3 {
  const nombre = nombreCompleto(dep as never)
  const deporte = String(dep.deporte ?? 'su disciplina')
  const prueba = String(dep.prueba ?? '').trim() || 'su prueba'
  const categoria = String(dep.categoria ?? '')
  const hor = (f3?.horario ?? null) as { manana?: string[]; tarde?: string[]; noche?: string[] } | null
  const sesiones = (['manana', 'tarde', 'noche'] as const)
    .reduce((a, k) => a + (hor?.[k]?.filter((x) => String(x ?? '').trim()).length ?? 0), 0)
  const turnos = (['manana', 'tarde', 'noche'] as const)
    .filter((k) => (hor?.[k]?.filter((x) => String(x ?? '').trim()).length ?? 0) > 0)
    .map((k) => ({ manana: 'mañana', tarde: 'tarde', noche: 'noche' })[k])

  const objetivos = [
    `1. Consolidar la preparación en ${deporte}${prueba ? `, prueba ${prueba}` : ''}${categoria ? ` (categoría ${categoria})` : ''}, según las cargas programadas para el periodo ${etiqueta}.`,
    `2. Participar en los controles y competencias programados, registrando los avances de marca de ${prueba}.`,
    `3. Mantener una asistencia a los entrenamientos acorde con los porcentajes exigidos por el CAR Cusco.`,
  ].join('\n')

  const testControles = resultados.length
    ? `Durante el periodo se registraron ${resultados.length} ${resultados.length === 1 ? 'resultado' : 'resultados'} en controles y competencias${prueba ? ` de ${prueba}` : ''}. Se recomienda comparar cada marca con los registros previos del deportista para valorar la progresión de la preparación.`
    : `No se registraron test pedagógicos ni controles con marca durante el periodo ${etiqueta}. Se recomienda programar controles de ${prueba} para evaluar objetivamente los avances de la preparación.`

  const detallePreparacion = [
    `${nombre} desarrolla su preparación en ${deporte}${prueba ? `, prueba ${prueba}` : ''}${categoria ? `, categoría ${categoria}` : ''}.`,
    sesiones > 0
      ? `El horario registrado contempla ${sesiones} ${sesiones === 1 ? 'sesión' : 'sesiones'} semanales${turnos.length ? ` en el turno de la ${turnos.join(' y de la ')}` : ''}.`
      : 'El horario semanal de entrenamiento aún no ha sido registrado en el formato.',
    `La orientación de las cargas corresponde a la etapa de preparación definida por el entrenador${dep.entrenador ? ` (${String(dep.entrenador)})` : ''}.`,
  ].join(' ')

  const competencias = resultados.length
    ? `Participación registrada en el periodo: ${resultados.map((r) => `${fmtFecha(r.fecha)} ${r.competencia} (${r.prueba}${r.marca ? `: ${r.marca}` : ''})`).join('; ')}.`
    : `No consta participación en competencias oficiales durante el periodo ${etiqueta}; la actividad se desarrolló en el marco de los entrenamientos y controles internos del centro.`

  const asis = nivel(f3?.asistencia ?? null)
  const cumpl = nivel(f3?.cumplimiento ?? null)
  const cumplimientoObjetivos = asis || cumpl
    ? `Con una asistencia de ${f3?.asistencia != null ? `${f3?.asistencia} %` : 'sin registro'} y un cumplimiento del plan de ${f3?.cumplimiento != null ? `${f3?.cumplimiento} %` : 'sin registro'}, el cumplimiento de los objetivos del periodo se evalúa en ${[asis, cumpl].filter(Boolean).join(' y ')}.`
    : `No se registraron los porcentajes de asistencia y de cumplimiento del plan en el periodo; se recomienda completarlos para evaluar el cumplimiento de los objetivos planteados.`

  const evaluacionGeneral = [
    resultados.length
      ? `La preparación del periodo muestra ${resultados.length} ${resultados.length === 1 ? 'registro competitivo' : 'registros competitivos'} que permiten valorar la progresión en ${prueba}.`
      : `La preparación del periodo se evalúa principalmente a partir de la asistencia y del trabajo regular, al no contar con registros competitivos del mes.`,
    asis ? `La asistencia se ubicó en ${asis}.` : `La asistencia del periodo no fue registrada.`,
    `Se recomienda sostener la planificación del entrenador y programar controles de ${prueba} para el siguiente periodo.`,
  ].join(' ')

  return { objetivos, testControles, detallePreparacion, competencias, cumplimientoObjetivos, evaluacionGeneral }
}
