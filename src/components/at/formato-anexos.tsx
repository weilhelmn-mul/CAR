'use client'

// ANEXOS ESTADÍSTICOS CAR — VISTA PREVIA EN LA APP de las tres hojas oficiales
// (F2.10, Anexo 03 y Anexo 04) ANTES de generar el Excel o el PDF. La vista usa
// la misma lógica de cálculo que el archivo (src/lib/anexos-datos.ts vía
// /api/anexos/preview), así que lo que se ve en pantalla es exactamente lo que
// contendrá el documento descargado. El 0 con formato contable se pinta "-",
// igual que en el Excel oficial.
import { Fragment, useEffect, useState } from 'react'
import { api, BotonesExportar, SelectorMes } from './ui-at'
import { FILAS_F210, type DatosF210, type DatosAnexo3, type DatosAnexo4 } from '@/lib/anexos-datos'

const TRIMESTRES = [
  { n: 0, romano: 'AÑO COMPLETO', meses: 'enero a diciembre' },
  { n: 1, romano: 'I TRIMESTRE', meses: 'enero a marzo' },
  { n: 2, romano: 'II TRIMESTRE', meses: 'abril a junio' },
  { n: 3, romano: 'III TRIMESTRE', meses: 'julio a septiembre' },
  { n: 4, romano: 'IV TRIMESTRE', meses: 'octubre a diciembre' },
]

const MESES_CORTOS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
const ROMANOS = ['I', 'II', 'III', 'IV']

type Preview = { anio: number; trimestre: number; f210: DatosF210; anexo3: DatosAnexo3; anexo4: DatosAnexo4 }
type Hoja = 'f210' | 'anexo3' | 'anexo4'

// número como el formato contable del Excel oficial: 0 → '-', sin valor → ''
const fmtN = (v: number | null) => (v === null || v === undefined ? '' : v === 0 ? '-' : String(v))

// fecha de ingreso como la muestra el Excel (formato mm-dd-yy de la plantilla)
const fmtIngreso = (d: Date | string | null) => {
  if (!d) return ''
  const f = new Date(d)
  if (isNaN(f.getTime())) return ''
  return `${String(f.getUTCMonth() + 1).padStart(2, '0')}-${String(f.getUTCDate()).padStart(2, '0')}-${String(f.getUTCFullYear()).slice(2)}`
}

const TD = 'border border-slate-300 px-1 py-0.5 align-middle'
const TH = `${TD} bg-slate-100 text-center font-semibold text-slate-700`
const TH_R = `${TD} bg-red-100 text-center font-semibold text-red-900`

// ==========================================================================
// F2.10 · número de deportistas por categoría y disciplina, por trimestre
// ==========================================================================
function TablaF210({ datos, trimestre }: { datos: DatosF210; trimestre: number }) {
  const celda = (bloqueT: number, fila: number, offset: number) => {
    const bloque = datos.bloques.find((b) => b.trimestre === bloqueT)
    const cel = bloque?.celdas[fila]
    if (!cel) return ''
    return fmtN([cel.decan, cel.dc, cel.dp, cel.da, cel.total][offset])
  }
  // n y CAR solo en la primera fila de cada CAR (como las celdas combinadas de la plantilla)
  const filasCar = FILAS_F210.map((f, i) => ({ ...f, inicioCar: i === 0 || FILAS_F210[i - 1].n !== f.n, filasCar: 0 }))
  filasCar.forEach((f, i) => {
    if (f.inicioCar) {
      let n = 1
      while (i + n < filasCar.length && filasCar[i + n].n === f.n) n++
      f.filasCar = n
    }
  })
  return (
    <>
      <table className="min-w-full border-collapse text-[10px]">
        <thead>
          <tr>
            <th className={`${TH} w-8`} rowSpan={3}>Nº</th>
            <th className={`${TH} min-w-40`} rowSpan={3}>Centros de Alto Rendimiento (CAR)</th>
            <th className={`${TH} min-w-28`} rowSpan={3}>Disciplina deportiva</th>
            <th className={`${TH} border-b-0`} colSpan={20}>Categoría</th>
          </tr>
          <tr>
            {[1, 2, 3, 4].map((t) => (
              <th key={t} colSpan={5} className={t === trimestre ? TH_R : TH}>
                {ROMANOS[t - 1]} trimestre
              </th>
            ))}
          </tr>
          <tr>
            {[1, 2, 3, 4].map((t) => (
              <Fragment key={t}>
                {['DECAN', 'DC', 'DP', 'DA', 'Total'].map((h) => (
                  <th key={h} className="w-10 bg-slate-100 border border-slate-300 px-1 py-0.5 text-center font-semibold text-slate-700">{h}</th>
                ))}
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {filasCar.map((f) => (
            <tr key={f.fila} className={f.fila === 13 || f.fila === 14 ? 'bg-white' : 'bg-slate-50/60 text-slate-400'}>
              {f.inicioCar && <td className={`${TD} text-center font-semibold`} rowSpan={f.filasCar}>{f.n}</td>}
              {f.inicioCar && <td className={`${TD} font-semibold`} rowSpan={f.filasCar}>{f.car}</td>}
              <td className={TD}>{f.disciplina}</td>
              {[1, 2, 3, 4].map((t) => (
                <Fragment key={t}>
                  {[0, 1, 2, 3, 4].map((o) => (
                    <td key={o} className={`${TD} text-center`}>{celda(t, f.fila, o)}</td>
                  ))}
                </Fragment>
              ))}
            </tr>
          ))}
          <tr className="bg-red-50 font-bold text-red-900">
            <td className={`${TD} text-center`} colSpan={3}>TOTAL</td>
            {[4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map((c) => (
              <td key={c} className={`${TD} text-center`}>{datos.totalFila[c] ? fmtN(datos.totalFila[c].total) : ''}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="px-2 pt-1 text-[9px] text-slate-500">
        Solo se llenan las filas del CAR Cusco (Atletismo y Para Atletismo); las demás pertenecen a otros CARs del
        formato oficial. Con un trimestre elegido se llena únicamente el bloque resaltado de ese trimestre.
      </p>
    </>
  )
}

// ==========================================================================
// Anexo 03 · medallas en eventos nacionales e internacionales, por mes
// ==========================================================================
function TablaAnexo3({ datos }: { datos: DatosAnexo3 }) {
  const [ini, fin] = datos.mesesVisibles
  const visible = (m: number) => m >= ini && m <= fin
  const celdasMes = (mes: number) =>
    visible(mes) ? (
      [0, 1, 2].map((i) => (
        <td key={i} className={`${TD} w-6 text-center`}>{fmtN(datos.total.meses[mes - 1][i])}</td>
      ))
    ) : (
      [<td key="v" className={TD} colSpan={3} />]
    )
  return (
    <>
      <table className="min-w-full border-collapse text-[10px]">
        <thead>
          <tr>
            <th className={`${TH} w-8`} rowSpan={2}>Nº</th>
            <th className={`${TH} w-16`} rowSpan={2}>Centro de Alto Rendimiento (CAR)</th>
            <th className={`${TH} min-w-44`} rowSpan={2}>Apellidos y nombres del deportista</th>
            <th className={`${TH} w-10`} rowSpan={2}>Tipo evento</th>
            <th className={`${TH} min-w-56`} rowSpan={2}>Denominación del evento</th>
            <th className={`${TH} w-24`} rowSpan={2}>Disciplina deportiva</th>
            <th className={TH} colSpan={4}>TOTAL</th>
            {MESES_CORTOS.map((m) => (
              <th key={m} colSpan={3} className={TH}>{m}</th>
            ))}
          </tr>
          <tr>
            {['O', 'P', 'B', 'O+P+B'].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
            {MESES_CORTOS.map((m) => (
              <Fragment key={m}>
                {['O', 'P', 'B'].map((h) => (
                  <th key={h} className="w-6 bg-slate-100 border border-slate-300 px-0.5 py-0.5 text-center font-semibold text-slate-700">{h}</th>
                ))}
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.filas.map((f, i) => {
            if (f.tipo === 'seccion') {
              return (
                <tr key={`s${i}`} className="bg-slate-100 font-bold text-slate-700">
                  <td className={`${TD} px-2`} colSpan={6 + 4 + 12 * 3}>{f.car}</td>
                </tr>
              )
            }
            if (!f.eventos.length) {
              return (
                <tr key={`d${i}`} className="bg-white">
                  <td className={`${TD} text-center`}>{f.numero}</td>
                  <td className={TD}>{f.car}</td>
                  <td className={TD}>{f.nombre}</td>
                  <td className={TD} />
                  <td className={TD} />
                  <td className={TD}>{f.disciplina}</td>
                  <td className={`${TD} text-center`}>-</td>
                  <td className={`${TD} text-center`}>-</td>
                  <td className={`${TD} text-center`}>-</td>
                  <td className={`${TD} text-center`}>-</td>
                  {MESES_CORTOS.map((_, m) => (
                    <td key={m} className={TD} colSpan={3} />
                  ))}
                </tr>
              )
            }
            return f.eventos.map((ev, j) => (
              <tr key={`d${i}e${j}`} className="bg-white">
                {j === 0 && <td className={`${TD} text-center font-semibold`} rowSpan={f.eventos.length}>{f.numero}</td>}
                {j === 0 && <td className={TD} rowSpan={f.eventos.length}>{f.car}</td>}
                {j === 0 && <td className={TD} rowSpan={f.eventos.length}>{f.nombre}</td>}
                <td className={`${TD} text-center`}>{ev.tipoEvento}</td>
                <td className={`${TD} whitespace-pre-line`}>{ev.denominacion}</td>
                <td className={TD}>{f.disciplina}</td>
                <td className={`${TD} text-center`}>{ev.puesto === 1 ? 1 : '-'}</td>
                <td className={`${TD} text-center`}>{ev.puesto === 2 ? 1 : '-'}</td>
                <td className={`${TD} text-center`}>{ev.puesto === 3 ? 1 : '-'}</td>
                <td className={`${TD} text-center`}>1</td>
                {ev.mes >= 1 && ev.mes <= 12 ? (
                  MESES_CORTOS.map((_, m) => (
                    <Fragment key={m}>
                      {[0, 1, 2].map((p) => (
                        <td key={p} className={`${TD} text-center`}>
                          {m + 1 === ev.mes && ev.puesto === p + 1 ? 1 : ''}
                        </td>
                      ))}
                    </Fragment>
                  ))
                ) : (
                  <td className={TD} colSpan={36} />
                )}
              </tr>
            ))
          })}
          <tr className="bg-red-50 font-bold text-red-900">
            <td className={`${TD} text-center`} colSpan={6}>TOTAL</td>
            <td className={`${TD} text-center`}>{fmtN(datos.total.oro)}</td>
            <td className={`${TD} text-center`}>{fmtN(datos.total.plata)}</td>
            <td className={`${TD} text-center`}>{fmtN(datos.total.bronce)}</td>
            <td className={`${TD} text-center`}>{fmtN(datos.total.suma)}</td>
            {MESES_CORTOS.map((_, m) => (
              <Fragment key={m}>{celdasMes(m + 1)}</Fragment>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="px-2 pt-1 text-[9px] text-slate-500">
        Fuente: Instituto Peruano del Deporte - Dirección Nacional de Deporte Afiliados. · Tipo evento: 1 = Nacional,
        2 = Internacional. · Marca del mes: 1 = oro (O), 2 = plata (P), 3 = bronce (B).
      </p>
    </>
  )
}

// ==========================================================================
// Anexo 04 · nómina de deportistas del programa CAR
// ==========================================================================
function TablaAnexo4({ datos }: { datos: DatosAnexo4 }) {
  return (
    <>
      <div className="px-3 py-2">
        <p className="text-center text-xs font-bold text-slate-800">{datos.titulo}</p>
        <p className="mt-0.5 text-[11px] text-slate-600">{datos.fecha}</p>
      </div>
      <table className="min-w-full border-collapse text-[10px]">
        <thead>
          <tr>
            <th className={`${TH} w-8`} rowSpan={2}>N°</th>
            <th className={`${TH} w-16`} rowSpan={2}>Centro de Alto Rendimiento</th>
            <th className={TH} rowSpan={2}>Apellido Paterno</th>
            <th className={TH} rowSpan={2}>Apellido Materno</th>
            <th className={TH} rowSpan={2}>Nombres</th>
            <th className={`${TH} w-24`} rowSpan={2}>N° D.N.I. (8 dígitos)</th>
            <th className={`${TH} w-24`} rowSpan={2}>Sexo</th>
            <th className={`${TH} w-10`} rowSpan={2}>Edad</th>
            <th className={`${TH} w-28`} rowSpan={2}>Disciplina deportiva</th>
            <th className={`${TH} w-20`} rowSpan={2}>Ingreso (mm/aa)</th>
            <th className={TH} rowSpan={2}>Permanencia</th>
            <th className={TH} colSpan={2}>Progresión nivel (DECAN, DC, DP, DA)</th>
          </tr>
          <tr>
            <th className={TH}>Inicial</th>
            <th className={TH}>Término</th>
          </tr>
        </thead>
        <tbody>
          {datos.lista.map((d) => (
            <tr key={d.n} className="bg-white">
              <td className={`${TD} text-center`}>{d.n}</td>
              <td className={TD}>{d.car}</td>
              <td className={TD}>{d.paterno}</td>
              <td className={TD}>{d.materno}</td>
              <td className={TD}>{d.nombres}</td>
              <td className={`${TD} text-center`}>{d.dni}</td>
              <td className={TD}>{d.sexo}</td>
              <td className={`${TD} text-center`}>{d.edad ?? ''}</td>
              <td className={TD}>{d.disciplina}</td>
              <td className={`${TD} text-center`}>{fmtIngreso(d.ingreso)}</td>
              <td className={`${TD} text-center`}>{d.permanencia}</td>
              <td className={`${TD} text-center`}>{d.nivelInicial}</td>
              <td className={`${TD} text-center`}>{d.nivelTermino}</td>
            </tr>
          ))}
          {!datos.lista.length && (
            <tr>
              <td className={`${TD} text-center text-slate-500`} colSpan={13}>
                Sin deportistas en la nómina al cierre del periodo elegido
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="px-2 pt-1 text-[9px] text-slate-500">
        Nómina cortada al cierre del periodo: edad al último día del trimestre (o 31 de diciembre con año completo) y
        permanencia 1 = nuevo (ingresó dentro del año), 2 = continúa.
      </p>
    </>
  )
}

// ==========================================================================
// Pantalla: selectores + vista previa + botones de generación
// ==========================================================================
export default function FormatoAnexos() {
  const [anio, setAnio] = useState(`${new Date().getUTCFullYear()}-01`)
  const [trimestre, setTrimestre] = useState(0)
  const [hoja, setHoja] = useState<Hoja>('f210')
  const [datos, setDatos] = useState<Preview | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const anioNum = anio.slice(0, 4)
  useEffect(() => {
    let cancelada = false
    const cargar = async () => {
      setCargando(true)
      try {
        const d = await api<Preview>(`/api/anexos/preview?anio=${anioNum}&trimestre=${trimestre}`)
        if (cancelada) return
        setDatos(d)
        setError('')
      } catch (e) {
        if (cancelada) return
        setError(e instanceof Error ? e.message : 'Error al cargar la vista previa')
      } finally {
        if (!cancelada) setCargando(false)
      }
    }
    cargar()
    return () => {
      cancelada = true
    }
  }, [anioNum, trimestre])

  const elegido = TRIMESTRES.find((t) => t.n === trimestre)!
  const sufijo = trimestre ? ` - ${elegido.romano} ${anioNum}` : ` - ${anioNum}`
  const pestanas: { clave: Hoja; texto: string }[] = [
    { clave: 'f210', texto: 'F2.10 · Deportistas por trimestre' },
    { clave: 'anexo3', texto: 'Anexo 03 · Medallas' },
    { clave: 'anexo4', texto: 'Anexo 04 · Nómina' },
  ]

  return (
    <div className="space-y-4">
      {/* selectores del periodo */}
      <div className="flex flex-wrap items-center gap-2">
        <SelectorMes valor={anio} onChange={setAnio} incluirAnio />
        <select
          className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-red-900"
          value={trimestre}
          onChange={(e) => setTrimestre(Number(e.target.value))}
        >
          {TRIMESTRES.map((t) => (
            <option key={t.n} value={t.n}>
              {t.romano}
              {t.n ? ` (${t.meses})` : ''}
            </option>
          ))}
        </select>
        <span className="text-sm font-medium text-slate-600">
          {cargando ? 'cargando vista previa…' : `${datos?.anexo4.lista.length ?? 0} deportistas en la nómina`} ·{' '}
          {trimestre ? `${elegido.meses}` : 'año'} {anioNum}
        </span>
      </div>

      {/* vista previa de las tres hojas oficiales */}
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-red-50 px-4 py-2">
          <p className="text-sm font-bold uppercase text-red-900">
            ANEXOS ESTADÍSTICOS CAR — {elegido.romano} {anioNum}
            {trimestre ? ` (${elegido.meses})` : ''}
          </p>
          <div className="flex flex-wrap gap-1">
            {pestanas.map((p) => (
              <button
                key={p.clave}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  hoja === p.clave ? 'bg-red-800 text-white shadow' : 'bg-white text-red-900 hover:bg-red-100'
                }`}
                onClick={() => setHoja(p.clave)}
              >
                {p.texto}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <p className="px-4 py-6 text-center text-sm text-red-700">{error}</p>
        ) : cargando ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">Cargando vista previa del documento…</p>
        ) : datos ? (
          <div className="overflow-x-auto">
            {hoja === 'f210' && <TablaF210 datos={datos.f210} trimestre={trimestre} />}
            {hoja === 'anexo3' && <TablaAnexo3 datos={datos.anexo3} />}
            {hoja === 'anexo4' && <TablaAnexo4 datos={datos.anexo4} />}
          </div>
        ) : null}
      </div>

      {/* generación del documento DESPUÉS de ver la vista previa */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3 shadow-sm">
        <p className="text-sm text-slate-600">
          <span className="font-bold text-red-900">Paso 2 ·</span> Generar el documento oficial con{' '}
          <span className="font-semibold">exactamente estos datos</span> del periodo elegido:
        </p>
        <BotonesExportar params={{ tipo: 'anexos', anio: anioNum, trimestre: String(trimestre) }} nombreBase={`ANEXOS ESTADISTICOS CAR${sufijo}`} />
      </div>

      <details className="rounded-xl border bg-white p-4 text-sm text-slate-700 shadow-sm">
        <summary className="cursor-pointer font-bold uppercase tracking-wide text-red-900">
          Qué contiene cada hoja del documento
        </summary>
        <ul className="list-disc space-y-2 pl-6 pt-3">
          <li>
            <span className="font-bold">F2.10 · Deportistas por categoría y disciplina por trimestre</span> — cuenta los
            deportistas activos por nivel técnico (DECAN, DC, DP) del CAR Cusco. Con año completo llena los 4 trimestres;
            con un trimestre elegido llena <span className="font-bold">solo el bloque de columnas de ese trimestre</span>.
          </li>
          <li>
            <span className="font-bold">Anexo 03 · Medallas en eventos nacionales e internacionales</span> — lista
            <span className="font-bold"> todos los deportistas considerados</span> con secciones por CAR (Arequipa,
            Cusco, Junín, Loreto, VIDENA, como la plantilla oficial). Quienes ganaron medallas llevan una fila por
            medalla (puesto 1 = oro, 2 = plata, 3 = bronce) con el evento, la sede, la prueba y el mes; el resto aparece
            con su nombre y disciplina. Suman solo los deportistas activos o los que el administrador considere (mismo
            criterio que «Medallas del periodo» del módulo ANÁLISIS).
          </li>
          <li>
            <span className="font-bold">Anexo 04 · Nómina de deportistas del programa CAR</span> — apellidos, nombres,
            DNI, sexo, edad al cierre del periodo, disciplina, fecha de ingreso, permanencia (1 = nuevo, 2 = continúa) y
            nivel técnico inicial y término; con un trimestre elegido la nómina se corta al{' '}
            <span className="font-bold">fin de ese trimestre</span>.
          </li>
        </ul>
      </details>
    </div>
  )
}
