// Generador de BORRADOR del plan AT-F8 (plan de trabajo mensual del JUT)
// por REGLAS, sin inteligencia artificial: toma los datos reales del sistema
// (deportistas activos y competencias del mes entregados por /api/formatos?f=f8-datos)
// y arma la estructura estándar del plan para que el técnico la revise y ajuste.
// Garantiza que el AT-F8 pueda generarse aunque ningún proveedor de IA esté
// disponible (créditos agotados, proveedores saturados o sin conexión).

export type DatosF8 = {
  deportistas: {
    id: number; nombre: string; sexo: string; categoria: string; deporte: string
    prueba: string; entrenador: string; continuidad: string | null; aval: string | null
  }[]
  competencias: { fecha: string | null; competencia: string; prueba: string; sede: string }[]
}

export type ActF8 = { actividad: string; fecha: string; hora: string; lugar: string; observaciones: string }

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']

/** días del mes (YYYY-MM) */
function diasDelMes(mes: string): number {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

/** feriados nacionales fijos de Perú (MM-DD); el borrador no programa actividades en ellos */
const FERIADOS_FIJOS = new Set(['01-01', '05-01', '06-29', '07-28', '07-29', '08-30', '10-08', '11-01', '12-08', '12-09', '12-25'])

function esNoLaborable(dt: Date): boolean {
  const w = dt.getUTCDay()
  if (w === 0 || w === 6) return true
  const mmdd = `${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
  return FERIADOS_FIJOS.has(mmdd)
}

/** fecha DD/MM/AAAA del día indicado; si cae fin de semana o feriado fijo pasa al
 *  día hábil siguiente y, al salir del mes, retrocede al hábil anterior */
function diaLaborable(mes: string, dia: number): string {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = diasDelMes(mes)
  let d = Math.min(Math.max(dia, 1), ultimo)
  let direccion = 1 // primero se busca hacia adelante
  while (esNoLaborable(new Date(Date.UTC(a, m - 1, d)))) {
    const siguiente = d + direccion
    if (siguiente < 1 || siguiente > ultimo) { direccion = -1; continue }
    d = siguiente
  }
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`
}

/** último día laborable del mes */
function finDeMesLaborable(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return diaLaborable(mes, diasDelMes(mes))
}

/** lista única conservando el orden */
function unicas(valores: string[]): string[] {
  const vistos = new Set<string>()
  const out: string[] = []
  for (const v of valores) {
    const k = v.trim().toLowerCase()
    if (v.trim() && !vistos.has(k)) { vistos.add(k); out.push(v.trim()) }
  }
  return out
}

/** 'DD/MM/AAAA' dentro del mes objetivo (o anterior: vencido) */
function venceEnMesOAntes(fecha: string | null, mes: string): boolean {
  if (!fecha) return false
  const [d, m, a] = fecha.split('/').map(Number)
  const [ya, ym] = mes.split('-').map(Number)
  if (!d || !m || !a) return false
  return a < ya || (a === ya && m <= ym)
}

/** fecha DD/MM/AAAA desde 'YYYY-MM-DD' */
function dma(iso: string | null): string | null {
  if (!iso) return null
  const [a, m, d] = iso.split('-')
  if (!a || !m || !d) return null
  return `${d}/${m}/${a}`
}

export function borradorPlanF8(mes: string, datos: DatosF8): ActF8[] {
  const [a, m] = mes.split('-').map(Number)
  const etiqueta = `${MESES[(m || 1) - 1] ?? ''} ${a}`
  const deps = datos.deportistas ?? []
  const comps = datos.competencias ?? []

  const categorias = unicas(deps.map((d) => d.categoria))
  const pruebas = unicas(deps.map((d) => d.prueba))
  const deportes = unicas(deps.map((d) => d.deporte))
  const grupo = deps.length ? `${deps.length} deportistas` : 'los deportistas del centro'
  const alcanceDeporte = deportes.length > 1 ? 'Atletismo y Para Atletismo' : (deportes[0] ?? 'Atletismo')

  // competencias del mes: una actividad por evento (agrupando pruebas)
  const eventos = unicas(comps.map((c) => `${c.competencia}|${c.fecha ?? ''}`))
    .map((k) => {
      const [nombre, fecha] = k.split('|')
      const filas = comps.filter((c) => c.competencia === nombre && (c.fecha ?? '') === fecha)
      const pruebasEv = unicas(filas.map((f) => f.prueba))
      const sede = filas.find((f) => f.sede)?.sede ?? ''
      return { nombre, fecha: dma(fecha || null), sede, pruebas: pruebasEv }
    })

  // continuidad / aval médico vencidos o por vencer dentro del mes
  const conVencimiento = deps.filter((d) => venceEnMesOAntes(d.continuidad, mes) || venceEnMesOAntes(d.aval, mes))
  const actividades: ActF8[] = []

  // 1. Planificación
  actividades.push({
    actividad: 'Reunión técnica de planificación del mes y revisión del macrociclo de preparación',
    fecha: diaLaborable(mes, 1), hora: '09:00', lugar: 'Sala de reuniones – CAR Cusco',
    observaciones: `Participación del cuerpo técnico por ${alcanceDeporte}. Cronograma de ${etiqueta} para ${grupo} de las categorías ${categorias.join(', ')}.`,
  })

  // 2. Revisión de planes individuales
  actividades.push({
    actividad: 'Revisión y ajuste de los planes de entrenamiento individuales',
    fecha: diaLaborable(mes, 3), hora: '10:00', lugar: 'Oficina JUT – CAR Cusco',
    observaciones: `Verificación de cargas por mesociclo con los entrenadores asignados; ${deps.length} fichas de ${alcanceDeporte}.`,
  })

  // 3. Test de campo (1.ª quincena)
  if (pruebas.length) {
    actividades.push({
      actividad: 'Test de campo y evaluación física de la 1.ª quincena',
      fecha: diaLaborable(mes, 8), hora: '08:00', lugar: 'Pista de atletismo – CAR Cusco',
      observaciones: `Pruebas evaluadas: ${pruebas.slice(0, 4).join(', ')}${pruebas.length > 4 ? ', entre otras' : ''}. Registro de marcas para el control del plan.`,
    })
  }

  // 4. Competencias reales del mes (máx. 3 eventos)
  for (const ev of eventos.slice(0, 3)) {
    actividades.push({
      actividad: `Apoyo técnico y logístico en ${ev.nombre}`,
      fecha: ev.fecha ?? diaLaborable(mes, 20), hora: '08:00',
      lugar: ev.sede ? `${ev.sede}` : 'Sede por confirmar',
      observaciones: `Pruebas: ${ev.pruebas.slice(0, 4).join(', ')}. Acompañamiento, control de marcas y evaluación post-competencia.`,
    })
  }

  // 5. Control de topes (2.ª quincena)
  actividades.push({
    actividad: 'Control de topes de volumen e intensidad del mesociclo',
    fecha: diaLaborable(mes, 15), hora: '08:00', lugar: 'Pista de atletismo y gimnasio – CAR Cusco',
    observaciones: 'Verificación de cargas internas y externas por grupo de prueba; ajuste de microciclos según resultados.',
  })

  // 6. Continuidad / aval médico
  if (conVencimiento.length) {
    actividades.push({
      actividad: 'Gestión de renovación de continuidad y aval médico vencidos o por vencer',
      fecha: diaLaborable(mes, 10), hora: '11:00', lugar: 'Oficina JUT – CAR Cusco',
      observaciones: `Casos: ${conVencimiento.slice(0, 4).map((d) => d.nombre).join(', ')}${conVencimiento.length > 4 ? `, y ${conVencimiento.length - 4} más` : ''}.`,
    })
  } else {
    actividades.push({
      actividad: 'Verificación de continuidad, avales médicos y fichas del padrón',
      fecha: diaLaborable(mes, 10), hora: '11:00', lugar: 'Oficina JUT – CAR Cusco',
      observaciones: 'Sin vencimientos en el mes; control preventivo de documentación de los deportistas.',
    })
  }

  // 7. Profilaxis / salud
  actividades.push({
    actividad: 'Acciones de profilaxis y control de salud deportiva',
    fecha: diaLaborable(mes, 17), hora: '09:00', lugar: 'Ambiente médico – CAR Cusco',
    observaciones: 'Charla de prevención de lesiones y control de peso/talla por categoría; coordinación con el área médica.',
  })

  // 8. Capacitación
  actividades.push({
    actividad: 'Capacitación técnica para deportistas y entrenadores',
    fecha: diaLaborable(mes, 22), hora: '10:00', lugar: 'Sala de reuniones – CAR Cusco',
    observaciones: pruebas.length
      ? `Temática según calendario: preparación específica para ${pruebas[0]} y aspectos nutricionales del periodo.`
      : 'Temática de preparación específica y aspectos nutricionales del periodo.',
  })

  // 9. Evaluación final del mes
  actividades.push({
    actividad: 'Evaluación final del mes y análisis de resultados',
    fecha: finDeMesLaborable(mes), hora: '15:00', lugar: 'Sala de reuniones – CAR Cusco',
    observaciones: `${eventos.length ? `${eventos.length} competencia(s) registradas en ${etiqueta}; ` : ''}balance del cumplimiento del plan e informe para DINADAF.`,
  })

  return actividades
}
