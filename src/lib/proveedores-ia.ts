// Validación de formato de API keys por proveedor.
// Módulo COMPARTIDO cliente/servidor: sin dependencias de Node ni del SDK.
// Detecta el error más común al configurar un proveedor: pegar una clave de
// otro servicio (p. ej. una clave de OpenRouter «sk-or-…» en el proveedor Groq,
// cuyas claves siempre empiezan por «gsk_»).
export type ReglaClave = {
  coincide: RegExp
  nombre: string
  prefijos: string[]
  donde: string
}

const REGLAS: ReglaClave[] = [
  { coincide: /deepseek/i, nombre: 'DeepSeek', prefijos: ['sk-'], donde: 'platform.deepseek.com/api_keys' },
  { coincide: /groq/i, nombre: 'Groq', prefijos: ['gsk_'], donde: 'console.groq.com/keys' },
  { coincide: /generativelanguage|googleapis|gemini|google/i, nombre: 'Google Gemini', prefijos: ['AIza'], donde: 'aistudio.google.com/apikey' },
  { coincide: /openrouter/i, nombre: 'OpenRouter', prefijos: ['sk-or-'], donde: 'openrouter.ai/keys' },
  { coincide: /cerebras/i, nombre: 'Cerebras', prefijos: ['csk-'], donde: 'cloud.cerebras.ai' },
  { coincide: /models\.github\.ai|github/i, nombre: 'GitHub Models', prefijos: ['ghp_', 'github_pat_'], donde: 'github.com/settings/tokens' },
  { coincide: /api\.openai\.com/i, nombre: 'OpenAI', prefijos: ['sk-'], donde: 'platform.openai.com/api-keys' },
]

/**
 * Devuelve una advertencia si la clave pegada no tiene el prefijo típico del
 * proveedor indicado (por nombre o URL base), o '' si parece correcta o el
 * proveedor no tiene regla de formato. Nunca revela la clave completa:
 * muestra solo los 6 primeros caracteres.
 */
export function pistaClaveInvalida(nombre: string, baseUrl: string, apiKey: string): string {
  const clave = (apiKey ?? '').trim()
  if (!clave) return ''
  const regla = REGLAS.find((r) => r.coincide.test(`${nombre} ${baseUrl}`))
  if (!regla) return ''
  if (regla.prefijos.some((p) => clave.startsWith(p))) return ''
  const inicio = `${clave.slice(0, 6)}…`
  let extra = ''
  // casos cruzados típicos: la clave es válida pero de OTRO proveedor
  if (!/openrouter/i.test(`${nombre} ${baseUrl}`) && /^sk-or-/i.test(clave)) {
    extra = ' Esta clave parece de OpenRouter (sk-or-…): para usarla, edite este proveedor y ponga la URL base https://openrouter.ai/api/v1 con un modelo con sufijo «:free» (p. ej. nvidia/nemotron-3.5-lightning:free).'
  } else if (!/gemini|google/i.test(`${nombre} ${baseUrl}`) && /^AIza/i.test(clave)) {
    extra = ' Esta clave parece de Google Gemini (AIza…): para usarla, elija la plantilla «Google Gemini (AI Studio)».'
  } else if (!/groq/i.test(`${nombre} ${baseUrl}`) && /^gsk_/i.test(clave)) {
    extra = ' Esta clave parece de Groq (gsk_…): para usarla, elija la plantilla «Groq».'
  }
  return `La clave empieza por «${inicio}» y NO tiene el formato de ${regla.nombre} (sus claves empiezan por ${regla.prefijos.map((p) => `«${p}…»`).join(' o ')}). Créela en ${regla.donde} y péguela completa.${extra}`
}
