'use client'

// ANEXOS ESTADÍSTICOS CAR — documento con hojas F2.10, Anexo 03 y Anexo 04,
// generable del AÑO COMPLETO o de cualquier TRIMESTRE que el usuario elija
import { useEffect, useState } from 'react'
import { api, BotonesExportar, SelectorMes } from './ui-at'
import type { Deportista } from './ui-at'

const TRIMESTRES = [
  { n: 0, romano: 'AÑO COMPLETO', meses: 'enero a diciembre' },
  { n: 1, romano: 'I TRIMESTRE', meses: 'enero a marzo' },
  { n: 2, romano: 'II TRIMESTRE', meses: 'abril a junio' },
  { n: 3, romano: 'III TRIMESTRE', meses: 'julio a septiembre' },
  { n: 4, romano: 'IV TRIMESTRE', meses: 'octubre a diciembre' },
]

export default function FormatoAnexos() {
  const [anio, setAnio] = useState(`${new Date().getUTCFullYear()}-01`)
  const [trimestre, setTrimestre] = useState(0)
  const [nomina, setNomina] = useState(0)

  // cantidad de deportistas que entrará a la nómina (Anexo 04) según el periodo:
  // activos y no retirados que ya estaban en el CAR al cierre del periodo elegido
  const anioNum = anio.slice(0, 4)
  useEffect(() => {
    const fin = new Date(Date.UTC(Number(anioNum), trimestre ? 3 * trimestre : 12, 1))
    api<Deportista[]>('/api/deportistas?activos=1')
      .then((todos) => {
        const presentes = todos.filter((d) => {
          if (d.activo === false || d.retirado === true) return false
          if (!d.fechaIngreso) return true
          return new Date(d.fechaIngreso) < fin
        })
        setNomina(presentes.length)
      })
      .catch(() => setNomina(0))
  }, [anioNum, trimestre])

  const elegido = TRIMESTRES.find((t) => t.n === trimestre)!
  const sufijo = trimestre ? ` - ${elegido.romano} ${anioNum}` : ` - ${anioNum}`

  return (
    <div className="space-y-4">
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
          {nomina} deportistas en la nómina · {trimestre ? `${elegido.meses}` : 'año'} {anioNum}
        </span>
        <div className="ml-auto">
          <BotonesExportar params={{ tipo: 'anexos', anio: anioNum, trimestre: String(trimestre) }} nombreBase={`ANEXOS ESTADISTICOS CAR${sufijo}`} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="border-b bg-red-50 px-4 py-2">
          <p className="text-center text-sm font-bold uppercase text-red-900">
            ANEXOS ESTADÍSTICOS CAR — {elegido.romano} {anioNum}
            {trimestre ? ` (${elegido.meses})` : ''}
          </p>
        </div>
        <div className="space-y-3 px-4 py-4 text-sm text-slate-700">
          <p>
            El documento Excel se genera con el diseño oficial del IPD y contiene tres hojas. Elige
            <span className="font-bold"> AÑO COMPLETO</span> o un trimestre y el archivo se llena
            <span className="font-bold"> solo con los datos de ese periodo</span>:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <span className="font-bold">F2.10 · Deportistas por categoría y disciplina por trimestre</span> — cuenta los
              deportistas activos por nivel técnico (DECAN, DC, DP) del CAR Cusco. Con año completo llena los 4 trimestres;
              con un trimestre elegido llena <span className="font-bold">solo el bloque de columnas de ese trimestre</span>
              {' '}(I: ENE-MAR, II: ABR-JUN, III: JUL-SEP, IV: OCT-DIC).
            </li>
            <li>
              <span className="font-bold">Anexo 03 · Medallas en eventos nacionales e internacionales</span> — lista
              <span className="font-bold"> todos los deportistas considerados</span> con secciones por CAR (Arequipa,
              Cusco, Junín, Loreto, VIDENA, como la plantilla oficial). Quienes ganaron medallas llevan una fila por
              medalla (puesto 1 = oro, 2 = plata, 3 = bronce) con el evento, la sede, la prueba y el mes; el resto aparece
              con su nombre y disciplina. Con año completo marca los 12 meses; con un trimestre elegido
              <span className="font-bold"> solo incluye las medallas obtenidas en esos meses</span>. Suman solo los
              deportistas activos o los que el administrador considere (mismo criterio que «Medallas del periodo» del
              módulo ANÁLISIS).
            </li>
            <li>
              <span className="font-bold">Anexo 04 · Nómina de deportistas del programa CAR</span> — apellidos, nombres, DNI,
              sexo, edad al cierre del periodo, disciplina, fecha de ingreso, permanencia (1 = nuevo, 2 = continúa) y nivel
              técnico inicial y término; con un trimestre elegido la nómina se corta al <span className="font-bold">fin de
              ese trimestre</span>.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
