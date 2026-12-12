'use client'

// ANÁLISIS POR MARCAS — marco de referencia científica sobre el análisis del rendimiento atlético
// (comparación entre pruebas, evolución por temporadas, factores asociados y modelos predictivos)
// + catálogo estandarizado de pruebas (especialidad → prueba) con normalización de la base
import { useState } from 'react'
import { BookOpen, ExternalLink, ListChecks, Loader2, Search, Wand2 } from 'lucide-react'
import { TituloSeccion, api } from './ui-at'
import { toast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { CATALOGO, ESPECIALIDADES, type Especialidad } from '@/lib/pruebas'

const FACTORES = [
  { d: 'Velocidad pico', h: 'Medallistas de 100 m logran mayor velocidad pico (0,46 m/s hombres)', e: 'Turner et al., 2025' },
  { d: 'Salto de longitud', h: 'Mayor velocidad horizontal al despegue en medallistas', e: 'Turner et al., 2025' },
  { d: 'Condición física', h: 'Efecto significativo sobre el logro (β = 0,49)', e: 'Wiriawan et al., 2025' },
  { d: 'Antropometría', h: 'Efecto pequeño y no significativo (p = 0,66)', e: 'Wiriawan et al., 2025' },
  { d: 'Rasgos psicológicos', h: 'Asociación moderada global (d = 0,329)', e: 'Ayrancı & Aydın, 2025' },
]

const REFERENCIAS = [
  { a: 'Arroyo Valencia, J. F., Rodriguez-Fernandez, C., Castaño‐Zambudio, A., & Martínez‐Patiño, M. J. (2020). Performance and ranking position evolution during 20 competitive seasons in elite 100 meter sprinters. Journal of Human Sport and Exercise, 16.', u: 'https://doi.org/10.14198/jhse.2021.161.15' },
  { a: 'Ayrancı, M., & Aydın, M. (2025). The complex interplay between psychological factors and sports performance: A systematic review and meta-analysis. PLoS ONE, 20, e0330862.', u: 'https://doi.org/10.1371/journal.pone.0330862' },
  { a: 'Battles, P. S., Noble, T. J., & Chapman, R. F. (2025). Predicting high‐performance decathlon career best. Experimental Physiology, 110, 1672-1681.', u: 'https://doi.org/10.1113/ep091921' },
  { a: 'Godsey, B. (2012). Comparing and Forecasting Performances in Different Events of Athletics Using a Probabilistic Model. Journal of Quantitative Analysis in Sports, 8.', u: 'https://doi.org/10.1515/1559-0410.1434' },
  { a: 'Hsieh, Y.-C., Lu, F. J.-H., Gill, D. L., Hsu, Y., Wong, T.-L., & Kuan, G. (2023). Effects of mental toughness on athletic performance: a systematic review and meta-analysis. International Journal of Sport and Exercise Psychology, 22, 1317-1338.', u: 'https://doi.org/10.1080/1612197x.2023.2204312' },
  { a: 'James, N. D., Menzies, M., & Bondell, H. D. (2022). In search of peak human athletic potential: A mathematical investigation. Chaos, 32, 023110.', u: 'https://doi.org/10.1063/5.0073141' },
  { a: 'Jianjun, Q., Isleem, H. F., Almoghayer, W. J. K., & Khishe, M. (2025). Predictive athlete performance modeling with machine learning and biometric data integration. Scientific Reports, 15, 16365.', u: 'https://doi.org/10.1038/s41598-025-01438-9' },
  { a: 'Nguyen, P.-H. V., Smoliga, J. M., Lindaman, B., & Deshpande, S. K. (2026). Quantifying the limits of human athletic performance: a Bayesian analysis of elite decathletes. Journal of Quantitative Analysis in Sports, 22, 369-382.', u: 'https://doi.org/10.1515/jqas-2026-0026' },
  { a: 'Turner, K. J., Trowell, D. A., Millett, E. L., Bonacci, J., Elvish, T. M., Kremer, P. J., Pickering, C., & Saunders, N. (2025). Can Current Metrics Characterise or Differentiate Between Elite Track and Field Athletes Within the Sprints, Hurdles, High Jump, Long Jump and Triple Jump? A Systematic Review. Sports Medicine, 55, 2567-2594.', u: 'https://doi.org/10.1007/s40279-025-02284-5' },
  { a: 'Wei, X., Liang, S., & Diao, W. (2026). Prediction of athlete performance based on a gradient regression model. Scientific Reports, 16, 9724.', u: 'https://doi.org/10.1038/s41598-026-40117-1' },
  { a: 'Wiriawan, O., Lolita, Y., Setijono, H., & Turi, M. (2025). Analysis of the physical performance of national team athletic athletes in preparation for international competitions: A multidimensional approach. Edelweiss Applied Science and Technology, 9, 466-472.', u: 'https://doi.org/10.55214/25768484.v9i5.6926' },
  { a: 'Yang, J.-H., Yang, H. J., Choi, C., & Bum, C.-H. (2024). Relationship between Athletes’ Big Five Model of Personality and Athletic Performance: Meta-Analysis. Behavioral Sciences, 14, 71.', u: 'https://doi.org/10.3390/bs14010071' },
]

function Parrafo({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-sm leading-relaxed text-slate-700">{children}</p>
}

function Subtitulo({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 mt-5 text-sm font-bold uppercase tracking-wide text-red-900">{children}</h3>
}

const Fuerte = ({ children }: { children: React.ReactNode }) => <strong className="font-semibold text-slate-900">{children}</strong>

type FilaInforme = { nombre: string; n: number; estandarizada: string; esVariante: boolean; esMulti?: boolean }
type InformeVariantes = {
  totalRegistros: number; totalPruebas: number; variantes: number; registrosAfectados: number
  pruebas: FilaInforme[]; variantesPrincipales: FilaInforme[]
}

export default function AnalisisMarcas() {
  const [normCargando, setNormCargando] = useState(false)
  const [normDetalle, setNormDetalle] = useState<{ cambio: string; n: number }[] | null>(null)
  const [informe, setInforme] = useState<InformeVariantes | null>(null)
  const [informeCargando, setInformeCargando] = useState(false)

  const cargarInforme = async () => {
    setInformeCargando(true)
    try { setInforme(await api<InformeVariantes>('/api/admin/normalizar-pruebas')) }
    catch (e) { toast({ title: 'No se pudo generar el informe', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' }) }
    finally { setInformeCargando(false) }
  }

  const normalizarBase = async () => {
    if (!confirm('Se renombrarán en la base las pruebas escritas con variantes («5 k», «5 KM», «5000mts»…) al nombre estándar del catálogo. ¿Continuar?')) return
    setNormCargando(true)
    try {
      const r = await api<{ resultadosActualizados: number; deportistasActualizados: number; omitidos?: { deportista: string; prueba: string; motivo: string }[]; detalle: { cambio: string; n: number }[] }>('/api/admin/normalizar-pruebas', { method: 'POST' })
      setNormDetalle(r.detalle)
      const omitidos = r.omitidos?.length ?? 0
      if (r.resultadosActualizados + r.deportistasActualizados === 0) toast({ title: 'Todo ya está estandarizado', description: omitidos ? `${omitidos} prueba(s) principal(es) multi-prueba requieren revisión manual en la ficha 360.` : 'No se encontró ninguna variante por renombrar.' })
      else toast({ title: 'Nombres normalizados', description: `${r.resultadosActualizados} resultado(s) y ${r.deportistasActualizados} prueba(s) principal(es) renombrados al estándar${omitidos ? `; ${omitidos} omitido(s) por describir varias pruebas (revisar en ficha 360)` : ''}.` })
    } catch (e) {
      toast({ title: 'No se pudo normalizar', description: e instanceof Error ? e.message : 'Error', variant: 'destructive' })
    } finally { setNormCargando(false) }
  }

  return (
    <div className="space-y-4">
      {/* ===== Catálogo estandarizado de pruebas ===== */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <TituloSeccion><span className="inline-flex items-center gap-2"><ListChecks className="h-4 w-4 text-red-800" /> Catálogo estandarizado de pruebas por especialidad</span></TituloSeccion>
        <p className="mb-3 text-sm leading-relaxed text-slate-700">
          Los resultados se registran con este catálogo (selector de la ficha 360: <b>especialidad → prueba</b>). Las variantes escritas de otra forma
          («5000 m», «5 k», «5 KM», «5000mts»…) se agrupan automáticamente como una sola prueba en el análisis grupal e individual.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {ESPECIALIDADES.map((e) => (
            <div key={e} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-red-900">{e}</p>
              <ul className="space-y-0.5 text-xs text-slate-600">
                {CATALOGO.filter((p) => p.especialidad === (e as Especialidad)).map((p) => (
                  <li key={p.nombre}>{p.nombre}<span className="ml-1 text-[10px] text-slate-400">({p.unidad === 'seg' ? 'tiempo' : 'distancia'})</span></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
          <Button size="sm" variant="outline" className="border-red-800 text-red-800 hover:bg-red-50" disabled={informeCargando} onClick={cargarInforme}>
            {informeCargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Informe de variantes guardadas
          </Button>
          <Button size="sm" className="bg-red-800 hover:bg-red-900" disabled={normCargando} onClick={normalizarBase}>
            {normCargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Normalizar nombres guardados en la base
          </Button>
          <p className="text-xs text-slate-500">El informe lista cada nombre distinto guardado y su nombre estándar; la normalización renombra las variantes históricas (una sola vez; los nuevos registros ya se guardan normalizados).</p>
        </div>
        {informe && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-700">
              {informe.totalRegistros} registros · {informe.totalPruebas} nombres distintos ·{' '}
              {informe.variantes === 0 ? <span className="text-green-700">sin variantes: todo está estandarizado</span> : <span className="text-amber-700">{informe.variantes} variante(s) afectan a {informe.registrosAfectados} registro(s)</span>}
            </p>
            {informe.variantes > 0 && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[520px] text-xs">
                  <thead><tr className="bg-red-50 text-left text-red-900">
                    {['NOMBRE GUARDADO', 'N° REGISTROS', 'SE ESTANDARIZA COMO'].map((h) => <th key={h} className="border px-2 py-1.5 font-bold">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {informe.pruebas.filter((p) => p.esVariante).map((p, i) => (
                      <tr key={p.nombre} className={i % 2 ? 'bg-white' : ''}>
                        <td className="border px-2 py-1.5 font-medium">{p.nombre}</td>
                        <td className="border px-2 py-1.5 text-center">{p.n}</td>
                        <td className="border px-2 py-1.5 text-red-900">{p.estandarizada}</td>
                      </tr>
                    ))}
                    {informe.variantesPrincipales.map((p, i) => (
                      <tr key={`p-${p.nombre}`} className={i % 2 ? 'bg-white' : ''}>
                        <td className="border px-2 py-1.5 font-medium">{p.nombre} <span className="text-[10px] text-slate-400">(prueba principal del deportista)</span></td>
                        <td className="border px-2 py-1.5 text-center">{p.n}</td>
                        <td className="border px-2 py-1.5 text-red-900">
                          {p.esMulti ? <span className="text-amber-700">Contiene varias pruebas — revisar y elegir una sola en la ficha 360</span> : p.estandarizada}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {normDetalle && normDetalle.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
            <p className="font-semibold">Cambios aplicados:</p>
            <ul className="mt-1 list-disc pl-4">
              {normDetalle.map((d) => <li key={d.cambio}>{d.cambio} × {d.n}</li>)}
            </ul>
          </div>
        )}
      </div>

      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <TituloSeccion><span className="inline-flex items-center gap-2"><BookOpen className="h-4 w-4 text-red-800" /> Análisis del Rendimiento Atlético por Marcas</span></TituloSeccion>
        <Parrafo>
          El análisis del rendimiento en atletismo a partir de las marcas (tiempos, distancias, alturas y puntos) se aborda desde dos frentes complementarios:
          la <Fuerte>comparación entre pruebas</Fuerte> mediante tablas de puntuación y modelos probabilísticos, y el <Fuerte>estudio de la evolución</Fuerte> de
          las marcas a lo largo de las temporadas. Ambos enfoques permiten convertir resultados heterogéneos en una métrica común y detectar tendencias de
          mejora o estancamiento.
        </Parrafo>

        <Subtitulo>Comparación de marcas entre pruebas</Subtitulo>
        <Parrafo>
          El problema central es que las marcas de distintas pruebas no son directamente comparables, y las tablas de puntuación de la IAAF, aunque son el
          estándar más usado, no divulgan su metodología completa (Godsey, 2012). Un modelo probabilístico basado en una distribución log-normal por prueba
          permite calcular directamente la probabilidad de superar una marca y el número esperado de atletas que la superan en un año (Godsey, 2012). Este
          enfoque predijo la calidad de las marcas futuras mejor que las tablas de la IAAF (Godsey, 2012).
        </Parrafo>
        <Parrafo>
          En el decatlón, las marcas de cada una de las diez pruebas se convierten en puntos mediante coeficientes específicos que se suman en una puntuación
          global (Battles et al., 2025). La prueba más determinante para identificar un futuro récord personal de élite es el <Fuerte>salto con pértiga</Fuerte>,
          seguido de la jabalina, la longitud y el peso (Battles et al., 2025), mientras que para el desarrollo de carrera conviene priorizar la mejora en
          pértiga y longitud (Battles et al., 2025). Un modelo bayesiano de composición que captura la dependencia entre pruebas permite simular la
          distribución de puntuaciones máximas posibles (Nguyen et al., 2026).
        </Parrafo>

        <Subtitulo>Evolución de las marcas por temporada</Subtitulo>
        <Parrafo>
          El análisis de 428 registros del ranking mundial de 100 m masculino durante 20 temporadas muestra que los modelos lineales o exponenciales simples
          no se ajustan bien a la evolución de las marcas (Arroyo Valencia et al., 2020). Sí existe una tendencia general hacia la reducción de tiempos, con
          mayores mejoras en los atletas del fondo del ranking (hasta 0,59 %) que en los primeros puestos (0,52 %) (Arroyo Valencia et al., 2020). Para los
          mejor clasificados las variaciones son casi imperceptibles (Arroyo Valencia et al., 2020).
        </Parrafo>
        <Parrafo>
          Al analizar las 100 mejores marcas anuales de cada prueba entre 2001 y 2019, se observa un <Fuerte>efecto olímpico</Fuerte>: el rendimiento medio
          mejora en los años de Juegos Olímpicos (James et al., 2022). Además, no puede rechazarse la idea de que las marcas se están <Fuerte>estabilizando</Fuerte>{' '}
          entre las 100 mejores anuales (James et al., 2022), y las tendencias entre categorías masculina y femenina de una misma prueba son notablemente
          similares (James et al., 2022).
        </Parrafo>

        <Subtitulo>Métricas y factores asociados al rendimiento</Subtitulo>
        <div className="my-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead><tr className="bg-red-50">
              <th className="border p-2 text-left text-red-900">Dimensión</th>
              <th className="border p-2 text-left text-red-900">Hallazgo principal</th>
              <th className="border p-2 text-left text-red-900">Evidencia</th>
            </tr></thead>
            <tbody>
              {FACTORES.map((f, i) => (
                <tr key={f.d} className={i % 2 ? 'bg-slate-50' : ''}>
                  <td className="border p-2 font-medium">{f.d}</td>
                  <td className="border p-2">{f.h}</td>
                  <td className="border p-2 whitespace-nowrap text-slate-500">({f.e})</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] italic text-slate-500">Figura 2: Factores asociados al rendimiento atlético de élite.</p>
        </div>
        <Parrafo>
          La revisión sistemática de pruebas de velocidad y potencia identifica características asociadas al podio, como la mayor velocidad vertical de
          despegue en altura o la mayor velocidad horizontal en longitud (Turner et al., 2025), aunque su capacidad para diferenciar medallistas de no
          medallistas sigue siendo <Fuerte>inconclusa</Fuerte> (Turner et al., 2025). En el plano psicológico, la dureza mental correlaciona moderadamente con
          el rendimiento (r = 0,36), con mayor efecto en deportes individuales (r = 0,73) que en equipo (r = 0,21) (Hsieh et al., 2023). La responsabilidad y
          la extraversión son los rasgos de personalidad con asociación positiva significativa (Yang et al., 2024).
        </Parrafo>

        <Subtitulo>Modelos predictivos y síntesis</Subtitulo>
        <Parrafo>
          Los modelos de aprendizaje automático que integran datos biométricos y psicológicos alcanzan una precisión cercana al 90 % (R² = 0,90) en la
          predicción del rendimiento, superando a los métodos estadísticos convencionales (Jianjun et al., 2025). El modelo de regresión por gradiente logra un
          R² de 0,923, superior a redes neuronales (0,901) y bosques aleatorios (0,887) (Wei et al., 2026). No obstante, estos modelos presentan limitaciones
          de validez externa y no capturan tendencias longitudinales (Wei et al., 2026).
        </Parrafo>
        <Parrafo>
          En conjunto, el análisis del rendimiento por marcas combina la normalización entre pruebas (tablas de puntuación, modelos probabilísticos y
          bayesianos) con el estudio de tendencias temporales, donde la evidencia apunta a una mejora sostenida pero con signos de estabilización en la élite,
          y a un papel relevante de factores físicos, técnicos y psicológicos que los modelos multivariados buscan integrar.
        </Parrafo>

        <Subtitulo>Referencias</Subtitulo>
        <ol className="space-y-1.5 text-xs leading-relaxed text-slate-600">
          {REFERENCIAS.map((r, i) => (
            <li key={i} className="pl-4 -indent-4">
              {r.a}{' '}
              <a href={r.u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-red-800 underline decoration-red-300 hover:text-red-900">
                doi.org<ExternalLink className="h-3 w-3" />
              </a>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-slate-200 pt-2 text-[11px] text-slate-400">
          Revisión bibliográfica elaborada con Consensus (consensus.app) · © 2026 Consensus NLP, Inc. Uso personal y no comercial; la redistribución requiere el
          consentimiento de los titulares de derechos.
        </p>
      </div>
    </div>
  )
}
