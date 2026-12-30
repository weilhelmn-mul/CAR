// Servicio de IA — redacción técnica de formularios (ciencias del deporte)
// z-ai-web-dev-sdk SOLO en el servidor.
import ZAI from 'z-ai-web-dev-sdk'
import type { ZAIConfig } from 'z-ai-web-dev-sdk'
import { idModeloValido } from './modelos-ia'
import { proveedoresIAOrdenados, type ProveedorIA } from './config-app'

// En Vercel (y cualquier servidor sin archivo .z-ai-config) el cliente se
// construye con variables de entorno. El SDK exige baseUrl + apiKey y este
// entorno también valida el header X-Token (ZAI_TOKEN); chatId y userId son
// opcionales. Con el archivo .z-ai-config presente (desarrollo) no hace falta
// definir nada.
function configDesdeEntorno(): ZAIConfig | null {
  const baseUrl = (process.env.ZAI_BASE_URL ?? '').trim()
  const apiKey = (process.env.ZAI_API_KEY ?? '').trim()
  if (!baseUrl || !apiKey) return null
  const cfg: ZAIConfig = { baseUrl, apiKey }
  const token = (process.env.ZAI_TOKEN ?? '').trim()
  const chatId = (process.env.ZAI_CHAT_ID ?? '').trim()
  const userId = (process.env.ZAI_USER_ID ?? '').trim()
  if (token) cfg.token = token
  if (chatId) cfg.chatId = chatId
  if (userId) cfg.userId = userId
  return cfg
}

let clienteIA: Promise<ZAI> | null = null

function obtenerCliente(): Promise<ZAI> {
  clienteIA ??= (async () => {
    const cfg = configDesdeEntorno()
    if (cfg) {
      // el constructor es público en runtime; el tipado lo marca privado
      const Constructor = ZAI as unknown as new (c: ZAIConfig) => ZAI
      return new Constructor(cfg)
    }
    return ZAI.create()
  })().catch((e) => {
    clienteIA = null // permitir reintento en la siguiente llamada
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Configuration file not found') || msg.includes('.z-ai-config')) {
      throw new Error('La IA no está configurada en este servidor: definan las variables de entorno ZAI_BASE_URL, ZAI_API_KEY y ZAI_TOKEN (o incluyan un archivo .z-ai-config válido).')
    }
    throw e
  })
  return clienteIA
}

const SISTEMA_BASE = `Eres el asesor técnico deportivo del Instituto Peruano del Deporte (IPD) — Dirección Nacional de Deportes Afiliados (DINADAF), Centro Alto Rendimiento (CAR) Cusco, especialista en ciencias del deporte aplicadas al atletismo.
Escribes textos TÉCNICOS, FORMALES y ORIGINALES en español, con terminología propia del entrenamiento deportivo: periodización (macrociclo, mesociclo, microciclo), preparación general y específica, volumen, intensidad, densidad, carga interna y externa, transferencia, test de campo, control y chequeo, profilaxis, balance nutricional.
Reglas:
- USA SOLO los datos del contexto entregado; NO inventes cifras, nombres, marcas, fechas, lesiones ni resultados.
- Si se entrega CONTENIDO ACTUAL DEL FORMATO (cajas de texto que el técnico escribió o modificó), redacta en coherencia ESTRICTA con él: es la base del texto; no lo contradigas, no repitas frases literales y complétalo con los datos del sistema.
- Si un dato falta, redacta de forma general sin inventarlo.
- Tono institucional IPD, tercera persona o primera persona institucional, sin markdown.
- Extensión según lo pedido; frases completas y precisas.`

function quitarCercas(texto: string): string {
  let t = texto.trim()
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  return t.trim()
}

// ---------------------------------------------------------------------------
// Proveedor personalizado (pestaña Configuración, solo administrador): API
// compatible con OpenAI (Groq, Gemini, OpenRouter, Mistral, Cerebras, GitHub
// Models, abliteration…). Llamada directa con fetch, sin el SDK de z-ai.
// ---------------------------------------------------------------------------

/** Traduce errores técnicos a mensajes útiles en español. */
export function mensajeAmigableIA(msg: string, proveedor: string): string {
  if (/402|insufficient.?credit|billing|credit.?balance|crédito/i.test(msg)) {
    return `El proveedor de IA «${proveedor}» no tiene créditos disponibles (facturación pendiente). Recargue sus créditos, o añada en Configuración → Proveedores de IA una clave con generación rápida (DeepSeek de pago, o las claves gratuitas de Groq / Cerebras que responden mucho más rápido que OpenRouter gratuito).`
  }
  if (/401|403|invalid.*(api)?key|unauthorized|authentication|no auth|api.?key not valid|API_KEY_INVALID/i.test(msg)) {
    return `La API key fue rechazada por «${proveedor}». Verifíquela (o renuévela) en Configuración → Proveedores de IA.`
  }
  if (/429|rate.?limit|too many request|quota/i.test(msg)) {
    return `«${proveedor}» alcanzó el límite de peticiones del plan gratuito. Espere unos minutos e intente de nuevo.`
  }
  if (/404|model.*(not|no).*(found|exist)|does not exist|decommissioned/i.test(msg)) {
    return `El modelo configurado no existe (o ya no está disponible) en «${proveedor}». Corrija el nombre del modelo en Configuración.`
  }
  if (/HTTP 5\d\d|bad gateway|service unavailable|overloaded|upstream/i.test(msg)) {
    return `«${proveedor}» no está disponible en este momento (error temporal del proveedor o servicio saturado). El sistema lo reintentará con el siguiente proveedor de la cadena o más tarde.`
  }
  if (/timeout|abort|deadline/i.test(msg)) {
    return `«${proveedor}» tardó demasiado en responder. Intente de nuevo o elija un modelo más rápido.`
  }
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|network/i.test(msg)) {
    return `No se pudo conectar con «${proveedor}» (endpoint no accesible desde el servidor). Verifique la URL base en Configuración.`
  }
  return msg.length > 300 ? `${msg.slice(0, 300)}…` : msg
}

type RespuestaOpenAI = { choices?: { message?: { content?: string } }[] }

/** Llamada chat/completions estándar (compatible OpenAI) al proveedor dado. */
export async function llamarProveedor(p: ProveedorIA, sistemaExtra: string, usuario: string, tiempoMs = 55_000): Promise<string> {
  const url = `${p.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const cabeceras: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${p.apiKey}`,
  }
  if (/openrouter/i.test(p.baseUrl)) {
    cabeceras['HTTP-Referer'] = 'https://car-pink-mu.vercel.app'
    cabeceras['X-Title'] = 'Sistema de Gestion de Formatos AT - CAR Cusco'
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: cabeceras,
    body: JSON.stringify({
      model: p.modelo,
      messages: [
        { role: 'system', content: `${SISTEMA_BASE}\n\n${sistemaExtra}` },
        { role: 'user', content: usuario },
      ],
    }),
    signal: AbortSignal.timeout(tiempoMs),
  })
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}${cuerpo ? `: ${cuerpo.slice(0, 400)}` : ''}`)
  }
  const datos = (await res.json()) as RespuestaOpenAI
  const contenido = datos.choices?.[0]?.message?.content ?? ''
  if (!contenido.trim()) throw new Error('Respuesta vacía del modelo')
  return quitarCercas(contenido)
}

// La generación con IA corre en Vercel, que cancela la función al llegar a los
// 60 s (maxDuration). Por eso TODA la cadena de proveedores comparte un
// presupuesto único por debajo de ese límite: si el proveedor activo se cuelga
// (modelo gratuito saturado), los RESPALDOS aún tienen tiempo de responder y
// el usuario recibe un error claro en vez de un corte a ciegas a los 60 s.
//
// Reparto del presupuesto: cada proveedor personalizado recibe un intento de
// máx. 15 s (antes 45 s: con dos modelos gratuitos colgados se agotaba el
// presupuesto y los demás respaldos jamás se intentaban) y se RESERVA un hueco
// para el gateway interno, que siempre se intenta al final aunque existan
// proveedores configurados (antes solo se usaba cuando NO había ninguno:
// bastaba que todos los gratuitos se saturaran para que ninguna generación —
// p. ej. el plan AT-F8— saliera).
const PRESUPUESTO_CADENA_MS = 55_000
const INTENTO_MINIMO_MS = 6_000
// El proveedor ACTIVO (primero de la cadena) suele ser el más sano: recibe una
// franja mayor porque una generación real (plan AT-F8, informes) emite cientos
// de tokens y los modelos gratuitos son lentos; los RESPALDOS reciben intentos
// cortos para que todos lleguen a probarse dentro del presupuesto.
const INTENTO_PRINCIPAL_MS = 35_000
const INTENTO_MAXIMO_MS = 15_000
const RESERVA_GATEWAY_MS = 15_000

export async function pedirTexto(sistemaExtra: string, usuario: string, modeloSolicitado?: string): Promise<string> {
  // 1) proveedores personalizados (Configuración): primero el activo y, si
  //    falla (cuota, clave, saturación, caída), se intenta automáticamente con
  //    los respaldos configurados en el orden guardado. Cada intento consume
  //    del presupuesto común dejando la reserva del gateway: nunca se excede
  //    el límite de la función y el respaldo interno siempre llega a ejecutarse.
  const lista = await proveedoresIAOrdenados()
  const t0 = Date.now()
  let falloPrincipal: { msg: string; nombre: string } | null = null
  const intentados: string[] = []
  const restanteTotal = () => PRESUPUESTO_CADENA_MS - (Date.now() - t0)
  for (const proveedor of lista) {
    if (restanteTotal() - RESERVA_GATEWAY_MS < INTENTO_MINIMO_MS) break // sin presupuesto para otro intento útil
    const capoIntento = intentados.length === 0 ? INTENTO_PRINCIPAL_MS : INTENTO_MAXIMO_MS
    try {
      return await llamarProveedor(proveedor, sistemaExtra, usuario, Math.min(capoIntento, restanteTotal() - RESERVA_GATEWAY_MS))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      falloPrincipal ??= { msg, nombre: proveedor.nombre }
      intentados.push(proveedor.nombre)
    }
  }
  // 2) gateway interno (variables de entorno / .z-ai-config) como ÚLTIMO
  //    respaldo, con carrera contra el presupuesto para no llegar al corte
  //    duro de Vercel sin mensaje.
  let errorGateway: string | null = null
  try {
    return await pedirTextoGateway(sistemaExtra, usuario, modeloSolicitado, Math.max(restanteTotal(), INTENTO_MINIMO_MS))
  } catch (e) {
    errorGateway = e instanceof Error ? e.message : String(e)
  }
  // 3) todo falló: diagnóstico combinado (proveedores configurados + gateway)
  const partes: string[] = []
  if (falloPrincipal !== null) {
    const detalle = intentados.length > 1
      ? ` Se intentaron ${intentados.length} proveedores (${intentados.slice(0, 3).join(', ')}${intentados.length > 3 ? ', …' : ''}).`
      : ''
    partes.push(`${mensajeAmigableIA(falloPrincipal.msg, falloPrincipal.nombre)}${detalle}`)
  }
  if (errorGateway) partes.push(mensajeAmigableIA(errorGateway, 'el respaldo interno'))
  throw new Error(partes.join(' '))
}

/** Llamada al gateway interno del entorno (sin proveedores externos). */
async function pedirTextoGateway(sistemaExtra: string, usuario: string, modeloSolicitado: string | undefined, presupuestoMs: number): Promise<string> {
  const zai = await obtenerCliente()
  // prioridad: modelo elegido en la interfaz (validado) → ZAI_MODELO del servidor.
  // La API pública exige "model"; la interna no lo necesita: si no hay ninguno
  // definido se omite el parámetro.
  const modelo = idModeloValido(modeloSolicitado) || (process.env.ZAI_MODELO ?? '').trim()
  let completion: { choices?: { message?: { content?: string } }[] }
  try {
    const llamada = zai.chat.completions.create({
      ...(modelo ? { model: modelo } : {}),
      messages: [
        { role: 'assistant', content: `${SISTEMA_BASE}\n\n${sistemaExtra}` },
        { role: 'user', content: usuario },
      ],
      thinking: { type: 'disabled' },
    })
    llamada.catch(() => { /* el reloj puede ganar la carrera: evita rechazo no gestionado */ })
    let cancelarReloj: (() => void) | null = null
    completion = await Promise.race([
      llamada,
      new Promise<never>((_, rechazar) => {
        const t = setTimeout(() => rechazar(new Error('timeout')), Math.max(presupuestoMs, 1_000))
        cancelarReloj = () => clearTimeout(t)
      }),
    ])
    cancelarReloj?.()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (/timeout|abort|deadline/i.test(msg)) {
      throw new Error('el respaldo interno tardó demasiado en responder')
    }
    if (/402|insufficient_credits|billing/i.test(msg)) {
      throw new Error('el respaldo interno no tiene créditos disponibles (facturación pendiente): recárguelos o añada una clave rápida (DeepSeek / Groq / Cerebras) en Configuración → Proveedores de IA')
    }
    if (/fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET/i.test(msg)) {
      throw new Error(`no se pudo conectar con el respaldo interno (${msg === 'fetch failed' ? 'endpoint no accesible desde este servidor' : msg}); verifique las variables ZAI_BASE_URL y ZAI_API_KEY`)
    }
    throw e
  }
  const contenido = completion.choices?.[0]?.message?.content ?? ''
  if (!contenido.trim()) throw new Error('el respaldo interno devolvió una respuesta vacía')
  return quitarCercas(contenido)
}

function intentarParsear<T>(t: string): T | null {
  try { return JSON.parse(t) as T } catch { return null }
}

/**
 * Escapa caracteres de control (saltos de línea, tabuladores…) que quedan
 * LITERALES dentro de las cadenas de un texto JSON. Algunos modelos los emiten
 * así y JSON.parse falla con "Bad control character in string literal".
 * Recorre el texto distinguiendo si está dentro de una cadena (entre comillas).
 */
function sanearJson(texto: string): string {
  let out = ''
  let enCadena = false
  let escape = false
  for (const ch of texto) {
    if (enCadena) {
      if (escape) { out += ch; escape = false; continue }
      if (ch === '\\') { out += ch; escape = true; continue }
      if (ch === '"') { enCadena = false; out += ch; continue }
      if (ch === '\n') { out += '\\n'; continue }
      if (ch === '\r') continue // CRLF → solo \n
      if (ch === '\t') { out += '\\t'; continue }
      const c = ch.codePointAt(0) ?? 0
      if (c < 32) { out += ' '; continue }
      out += ch
      continue
    }
    if (ch === '"') enCadena = true
    out += ch
  }
  return out
}

export async function pedirJSON<T>(sistemaExtra: string, usuario: string, modeloSolicitado?: string): Promise<T> {
  const texto = await pedirTexto(sistemaExtra, usuario, modeloSolicitado)
  const limpio = quitarCercas(texto)
  // 1) tal cual
  const d1 = intentarParsear<T>(limpio)
  if (d1 !== null) return d1
  // 2) primer bloque {...} / [...] (con o sin saneo de control chars)
  const m = limpio.match(/[[{][\s\S]*[\]}]/)
  if (m) {
    const d2 = intentarParsear<T>(m[0])
    if (d2 !== null) return d2
    const d3 = intentarParsear<T>(sanearJson(m[0]))
    if (d3 !== null) return d3
  }
  // 3) texto completo saneado
  const d4 = intentarParsear<T>(sanearJson(limpio))
  if (d4 !== null) return d4
  throw new Error('La IA no devolvió JSON válido')
}

// ---------- Constructores de prompts por tipo ----------

export type ContextoAtleta = {
  nombre: string; sexo: string; categoria: string; deporte: string; prueba: string
  nivelTecnico: string; modalidad: string; entrenador: string; edad: number | null
  asistencia?: number | null; cumplimiento?: number | null
  resultados: { fecha: string; competencia: string; prueba: string; marca: string }[]
  mejoresAnteriores?: string[]
}

export type TipoIA =
  | 'f3_objetivos' | 'f3_testControles' | 'f3_detallePreparacion' | 'f3_competencias'
  | 'f3_cumplimientoObjetivos' | 'f3_evaluacionGeneral' | 'f3_todo'
  | 'f1_textos' | 'f1_seccion' | 'f1_observaciones' | 'f8' | 'f9'
  | 'informe_analisis' | 'ficha_informe' | 'comparativa' | 'chat'

const CAMPOS_F3: Record<string, { titulo: string; instruccion: string; ext: string }> = {
  f3_objetivos: { titulo: 'OBJETIVOS Y METAS DE LA PREPARACIÓN', instruccion: 'Redacta los objetivos y metas de la preparación del deportista para el mes indicado (2–4 objetivos concretos coherentes con su etapa, prueba y contenido ya escrito en el formato). Numéralos.', ext: '120–180 palabras' },
  f3_testControles: { titulo: 'RESULTADOS DE TEST PEDAGÓGICOS, CONTROLES INTERNOS Y AVANCES', instruccion: 'Redacta un análisis de los resultados de los test/controles del mes a partir de las marcas registradas (comparación con registros previos si se dan, avances de la preparación), en coherencia con lo ya escrito en el formato.', ext: '100–160 palabras' },
  f3_detallePreparacion: { titulo: 'DETALLE DE LA PREPARACIÓN EN LA ETAPA O PERIODO ACTUAL', instruccion: 'Describe la etapa/periodo de preparación en que se encuentra el deportista (general, específica, competitiva), contenidos y orientación de las cargas según su prueba, categoría y horario de entrenamiento del formato.', ext: '100–160 palabras' },
  f3_competencias: { titulo: 'PARTICIPACIÓN EN COMPETENCIAS NACIONALES E INTERNACIONALES', instruccion: 'Detalla la participación del deportista en competencias/controles del mes SOLO con los datos entregados (nombre, fecha, marca, puesto) y lo anotado en la caja del formato. Si no hay registros de competencia oficial, indica la participación en controles internos y las metas competitivas próximas de forma general.', ext: '100–160 palabras' },
  f3_cumplimientoObjetivos: { titulo: 'CUMPLIMIENTO DE LOS OBJETIVOS DEL ENTRENAMIENTO Y/O COMPETENCIAS', instruccion: 'Evalúa el cumplimiento de los objetivos en función de los porcentajes de asistencia y cumplimiento del plan (los del formulario si se entregan, si no los guardados), los objetivos ya redactados en el formato y las marcas registradas.', ext: '90–140 palabras' },
  f3_evaluacionGeneral: { titulo: 'EVALUACIÓN GENERAL DE LA PREPARACIÓN Y PROGRESOS DEPORTIVOS', instruccion: 'Redacta la evaluación general de la preparación del mes: nivel de cumplimiento, progresos observados, aspectos a reforzar y recomendaciones técnicas, integrando lo escrito en las demás secciones del formato.', ext: '120–180 palabras' },
}

/** Determina si el objeto tiene al menos un valor escrito (no vacío). */
function tieneContenido(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false
  return Object.values(obj as Record<string, unknown>).some((v) => {
    if (v == null || v === '' || v === false) return false
    if (Array.isArray(v)) return v.length > 0
    if (typeof v === 'object') return Object.keys(v as object).length > 0
    return true
  })
}

/**
 * Bloque común: contenido actual de las cajas de texto del formato (lo que el
 * técnico escribió o modificó en pantalla, puede diferir de lo guardado).
 * La IA debe redactar en función de este contenido y de los datos del sistema.
 */
function bloqueContenidoFormulario(datos: Record<string, unknown>): string {
  const c = datos.contenidoFormulario
  if (!tieneContenido(c)) return ''
  return `\n\nCONTENIDO ACTUAL DEL FORMATO (cajas de texto del formulario en pantalla; prevalece sobre lo guardado):\n${JSON.stringify(c, null, 1)}\nRedacta el texto solicitado EN FUNCIÓN de este contenido y en coherencia con los datos del sistema: no lo contradigas, no repitas frases literales, complétalo y dale forma técnica. Si una caja está vacía, apóyate solo en los datos.`
}

export function construirPrompt(tipo: TipoIA, datos: Record<string, unknown>): { sistema: string; usuario: string; json: boolean } {
  const periodo = String(datos.periodoEtiqueta ?? '')
  const atleta = datos.atleta as ContextoAtleta | undefined
  let resumen: Record<string, unknown> | undefined

  // datos compartidos por todos los tipos f3_* (sección única o completa)
  if (tipo.startsWith('f3_') && atleta) {
    const form = (datos.contenidoFormulario ?? {}) as Record<string, unknown>
    // secciones del F3 ya redactadas en pantalla (sin horario ni porcentajes, que van aparte)
    const seccionesEscritas = Object.fromEntries(
      Object.entries(form).filter(([k, v]) => !['horario', 'asistencia', 'cumplimiento'].includes(k) && typeof v === 'string' && v.trim() !== ''),
    )
    resumen = {
      Deportista: `${atleta.nombre} (${atleta.sexo}, categoría ${atleta.categoria}, ${atleta.edad != null ? `${atleta.edad} años` : 'sin edad registrada: fecha de nacimiento NO CONSTA en la ficha'})`,
      Deporte: `${atleta.deporte} — prueba: ${atleta.prueba} — nivel ${atleta.nivelTecnico} (${atleta.modalidad})`,
      Entrenador: atleta.entrenador,
      Periodo: periodo,
      'Asistencia %': atleta.asistencia ?? 'no registrada',
      'Cumplimiento del plan %': atleta.cumplimiento ?? 'no registrado',
      'Resultados del periodo': atleta.resultados,
      'Mejores marcas previas': atleta.mejoresAnteriores ?? [],
      ...(Object.keys(seccionesEscritas).length ? { 'Otras secciones ya redactadas en el formato': seccionesEscritas } : {}),
    }
  }

  if (tipo.startsWith('f3_') && tipo !== 'f3_todo' && atleta) {
    const campo = CAMPOS_F3[tipo]
    return {
      sistema: 'Redactas secciones del FORMATO AT-F3 (informe técnico mensual del deportista).',
      usuario: `Datos: ${JSON.stringify(resumen, null, 1)}${bloqueContenidoFormulario(datos)}\n\nRedacta la sección "${campo.titulo}" del informe del periodo. ${campo.instruccion} Extensión: ${campo.ext}. Devuelve SOLO el texto de la sección, sin título.`,
      json: false,
    }
  }

  // todas las secciones del AT-F3 en UNA sola respuesta (llenado de un clic;
  // secciones breves para que el informe impreso siga cabiendo en una página)
  if (tipo === 'f3_todo' && atleta) {
    const guia = Object.entries(CAMPOS_F3).map(([k, v]) => `- "${k.replace('f3_', '')}": ${v.titulo.toLowerCase()} — ${v.instruccion}`).join('\n')
    const pendientes = (datos.camposPendientes as string[] | undefined) ?? []
    return {
      sistema: 'Redactas el FORMATO AT-F3 completo (informe técnico mensual del deportista) en una sola respuesta.',
      usuario: `Datos: ${JSON.stringify(resumen, null, 1)}${bloqueContenidoFormulario(datos)}\n\n${pendientes.length ? `Redacta SOLO estas secciones (las demás se conservan como están): ${pendientes.join(', ')}.\n` : 'Redacta TODAS las secciones.\n'}${guia}\n\nDevuelve JSON válido (sin markdown): {"objetivos": "...", "testControles": "...", "detallePreparacion": "...", "competencias": "...", "cumplimientoObjetivos": "...", "evaluacionGeneral": "..."}. Cada valor: texto técnico de 2 a 4 frases (máximo 90 palabras), en coherencia con los datos del sistema y con las demás secciones; no repitas frases literales entre secciones; no inventes marcas, nombres ni resultados que no estén en los datos.`,
      json: true,
    }
  }

  if (tipo === 'f1_textos') {
    return {
      sistema: 'Redactas las secciones narrativas del FORMATO AT-F1 (informe mensual del área técnica JUT del CAR).',
      usuario: `Datos consolidados del mes: ${JSON.stringify(datos, null, 1)}${bloqueContenidoFormulario(datos)}\n\nRedacta en JSON válido (sin markdown) con estas claves: valoracionTecnica, dificultades, valoracionMedica, profilactico, balanceNutricional, funcionamientoCar, aspectosCar, otrosAspectos. Cada valor: párrafo técnico institucional de 2–5 frases, coherente con los datos del mes y con las observaciones por deportista y las matrículas del formulario (no inventes nombres ni lesiones específicas; si no hay datos, redacta en términos generales prudentes).`,
      json: true,
    }
  }

  if (tipo === 'f1_seccion') {
    const titulo = String(datos.seccionTitulo ?? 'la sección solicitada')
    const instruccion = String(datos.seccionInstruccion ?? '')
    return {
      sistema: 'Redactas una sección narrativa del FORMATO AT-F1 (informe mensual consolidado del área técnica JUT del CAR Cusco).',
      usuario: `Datos consolidados del mes: ${JSON.stringify(datos, null, 1)}${bloqueContenidoFormulario(datos)}\n\nRedacta SOLO la sección "${titulo}" del informe del periodo${instruccion ? `: ${instruccion}` : ''}. Párrafo técnico institucional de 2–5 frases, coherente con los datos del mes, las matrículas, las observaciones por deportista y las demás secciones ya redactadas del formulario (no las contradigas, no repitas frases literales). Devuelve únicamente el texto de la sección, sin títulos ni markdown.`,
      json: false,
    }
  }

  if (tipo === 'f1_observaciones') {
    return {
      sistema: 'Redactas la sección II.I "Cumplimiento de los planes de entrenamiento (por deportista)" del FORMATO AT-F1 (informe mensual consolidado del CAR Cusco).',
      usuario: `Lista de deportistas del centro con sus datos del periodo: ${JSON.stringify(datos.deportistas ?? datos, null, 1)}${bloqueContenidoFormulario(datos)}\n\nRedacta las "RESULTADOS Y OBSERVACIONES TÉCNICAS" de CADA deportista de la lista: 1–3 frases técnicas que evalúen el cumplimiento del plan de entrenamiento a partir de su porcentaje de asistencia y de cumplimiento del plan, su deporte/prueba, nivel técnico y los resultados registrados en el periodo. Si el deportista ya tiene observaciones escritas en el formulario, mantenlas como base y complétalas sin contradecirlas; si faltan porcentajes, redacta en términos generales prudentes sin inventar cifras. Devuelve JSON válido (sin markdown) con esta forma exacta: {"observaciones": [{"id": <deportistaId numérico>, "texto": "..."}]} con UNA entrada por CADA deportista entregado.`,
      json: true,
    }
  }

  if (tipo === 'f8') {
    return {
      sistema: 'Elaboras el PLAN DE TRABAJO MENSUAL del Jefe de Unidad Técnica (FORMATO AT-F8) del CAR Cusco.',
      // JSON compacto y cantidad limitada de actividades: la generación corre en
      // Vercel (máx. 60 s) y los modelos gratuitos emiten ~15-30 tokens/s; con
      // lista completa sin límite la respuesta no alcanzaba a terminarse y
      // expiraba antes de escribir el AT-F8.
      usuario: `Datos: ${JSON.stringify(datos)}${bloqueContenidoFormulario(datos)}\n\nGenera el plan mensual de trabajo técnico: entre 8 y 10 actividades en total (MÁXIMO 10). Devuelve JSON válido (sin markdown): {"actividades": [{"actividad": "...", "fecha": "DD/MM/AAAA", "hora": "HH:MM", "lugar": "...", "observaciones": "..."}]}. Cada actividad debe estar relacionada con las pruebas, categorías y competencias reales de los deportistas del centro (evaluaciones y controles de sus pruebas, revisión de planes de entrenamiento, controles de topes, reuniones técnicas, capacitación, visitas técnicas, evaluación final), usando fechas dentro del mes indicado y lugares del CAR Cusco. Cada "observaciones" es UNA frase corta (máximo 160 caracteres). Si el formulario ya tiene actividades escritas, genera actividades COMPLEMENTARIAS que no las dupliquen (el sistema conservará las escritas y añadirá estas).`,
      json: true,
    }
  }

  if (tipo === 'f9') {
    return {
      sistema: 'Redactas el FORMATO AT-F9 (informe de cumplimiento del Jefe de Unidad Técnica sobre el plan del mes anterior).',
      usuario: `Datos del periodo evaluado: ${JSON.stringify(datos, null, 1)}${bloqueContenidoFormulario(datos)}\n\nRedacta en JSON válido (sin markdown) con las claves: evaluacionCumplimiento, dificultades, resenaRevision, resumenDificultades, analisisObjetivos, otrosInteres. Cada valor: 2–5 frases técnicas coherentes con los porcentajes, las tareas registradas, las visitas y los datos entregados; las dificultades deben incluir un aspecto de alimentación y otro operativo en términos generales prudentes. Si una caja del formato ya tiene texto, el nuevo texto debe ser consistente con él.`,
      json: true,
    }
  }

  if (tipo === 'informe_analisis') {
    return {
      sistema: 'Elaboras informes técnicos de análisis deportivo consolidado para la DINADAF-IPD.',
      usuario: `Datos estadísticos del periodo: ${JSON.stringify(datos, null, 1)}\n\nRedacta un INFORME DE ANÁLISIS DEPORTIVO del periodo en texto plano con esta estructura:\n1) GENERALIDADES DEL PERIODO\n2) COMPOSICIÓN DEL GRUPO (categorías, sexo, deporte)\n3) RENDIMIENTO: MEJORES MARCAS Y PROGRESOS (cita deportistas y marcas de los datos)\n4) ASPECTOS DESTACADOS\n5) DIFICULTADES OBSERVADAS\n6) RECOMENDACIONES TÉCNICAS\nUsa solo los datos entregados. 250–400 palabras.`,
      json: false,
    }
  }

  if (tipo === 'comparativa') {
    const enfoque = datos.enfoque === 'continuidad'
      ? 'ENFOQUE «EVALUACIÓN DE CONTINUIDAD / RETIRO»: evalúa la proyección de carrera de cada atleta combinando edad, evolución por temporadas, consistencia y regularidad competitiva; recomienda mantener continuidad, reevaluar el plan de entrenamiento o considerar transición/retiro.'
      : 'ENFOQUE «OPTIMIZACIÓN DE RENDIMIENTO»: analiza fortalezas y debilidades técnicas por atleta según sus KPIs (mejor marca, consistencia, progresión, regularidad, mejor puesto) y propone orientaciones de entrenamiento específicas para la prueba comparada.'
    return {
      sistema: 'Elaboras informes técnicos comparativos de rendimiento para el cuerpo técnico del CAR Cusco (IPD-DINADAF), a partir del análisis poligonal de KPIs entre deportistas de una misma prueba.',
      usuario: `Datos de la comparación (prueba, temporadas y KPIs por atleta; en pruebas de tiempo «seg» la marca menor es mejor, en «m» la mayor): ${JSON.stringify(datos.comparacion ?? {}, null, 1)}\n\n${enfoque}\n\nRedacta en JSON válido (sin markdown) con esta forma EXACTA:\n{"resumen": "3-6 frases ejecutivas que analicen la tendencia histórica y comparativa del grupo citando nombres, marcas y Δ%", "recomendaciones": [{"nombre": "<nombre EXACTO del atleta>", "texto": "2-4 frases: fortalezas, debilidades y sugerencia de entrenamiento según su prueba"}], "semaforo": [{"nombre": "<nombre EXACTO>", "nivel": "VERDE" | "AMARILLO" | "ROJO", "titulo": "Mantener continuidad" | "Reevaluar plan de entrenamiento" | "Considerar transición o retiro", "razon": "1-2 frases justificando con los datos y la edad"}]}\nReglas: UNA recomendación y UNA entrada de semáforo por CADA atleta de la lista, con su nombre exacto. Semáforo de proyección: VERDE curva de mejora sostenida o estable con margen de edad; AMARILLO meseta, indicadores mixtos o caída puntual; ROJO declive sostenido en varias temporadas o edad sin proyección en la prueba. USA SOLO los datos entregados; no inventes marcas, fechas ni lesiones.`,
      json: true,
    }
  }

  if (tipo === 'ficha_informe' && atleta) {
    return {
      sistema: 'Elaboras informes técnicos integrales de deportistas (ficha 360°) para el CAR Cusco.',
      usuario: `Ficha completa del deportista (perfil, resultados del mes e históricos, mejores marcas por periodo y programa de alimentación): ${JSON.stringify({ ...atleta, periodo }, null, 1)}\n\nRedacta un INFORME INTEGRAL DEL DEPORTISTA en texto plano con secciones: PERFIL DEL DEPORTISTA / ESTADO DE LA PREPARACIÓN / EVOLUCIÓN DE MARCAS (cita las marcas y competencias entregadas, del mes e históricas) / OBSERVACIONES TÉCNICAS / RECOMENDACIONES. Usa solo los datos entregados. 200–320 palabras.`,
      json: false,
    }
  }

  // chat libre
  const contexto = datos.contexto ? `\n\nContexto actual del sistema: ${JSON.stringify(datos.contexto)}` : ''
  return {
    sistema: `Atiendes consultas del personal técnico del CAR Cusco (IPD-DINADAF). Formatos que gestiona el sistema:
- AT-F3: informe técnico mensual del deportista (objetivos, horario, % asistencia, % cumplimiento, test y controles, competencias, evaluación general).
- AT-F1: informe mensual consolidado del CAR (matrículas por categoría, valoración técnica por deportista, valoración médica y del funcionamiento del CAR).
- AT-F8: plan de trabajo mensual del Jefe de Unidad Técnica (actividades, fechas, horas, lugares).
- AT-F9: informe de cumplimiento del JUT sobre el plan del mes anterior (tareas, dificultades, visitas técnicas, evaluación BUENO/REGULAR/MALO).
- ALIMENTACIÓN: programación del servicio de alimentación por quincena (1-15 y 16-fin de mes).
- SEGURO: lista oficial de deportistas con datos completos y seguro PAD (SI/NO).
Categorías deportivas: U-18, U-20, U-23, MAY, JUV. Responde en texto plano sin markdown, útil, técnico y breve (máx. 250 palabras).`,
    usuario: `${String(datos.mensaje ?? '')}${contexto}`,
    json: false,
  }
}
