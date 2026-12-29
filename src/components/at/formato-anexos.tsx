'use client'

// ANEXOS ESTADÍSTICOS CAR — documento anual con hojas F2.10, Anexo 03 y Anexo 04
import { useEffect, useState } from 'react'
import { api, BotonesExportar, SelectorMes } from './ui-at'
import type { Deportista } from './ui-at'

export default function FormatoAnexos() {
  const [anio, setAnio] = useState(`${new Date().getUTCFullYear()}-01`)
  const [nomina, setNomina] = useState(0)

  // cantidad de deportistas que entrará a la nómina (Anexo 04) y a las tablas:
  // solo activos y no retirados, igual que la lista SEGURO
  useEffect(() => {
    api<Deportista[]>('/api/deportistas?activos=1')
      .then((todos) => setNomina(todos.filter((d) => d.activo !== false && d.retirado !== true).length))
      .catch(() => setNomina(0))
  }, [])

  const anioNum = anio.slice(0, 4)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SelectorMes valor={anio} onChange={setAnio} incluirAnio />
        <span className="text-sm font-medium text-slate-600">{nomina} deportistas en la nómina · año {anioNum}</span>
        <div className="ml-auto"><BotonesExportar params={{ tipo: 'anexos', anio: anioNum }} nombreBase={`ANEXOS ESTADISTICOS CAR - ${anioNum}`} /></div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="border-b bg-red-50 px-4 py-2">
          <p className="text-center text-sm font-bold uppercase text-red-900">ANEXOS ESTADÍSTICOS CAR - AÑO {anioNum}</p>
        </div>
        <div className="space-y-3 px-4 py-4 text-sm text-slate-700">
          <p>El documento Excel se genera con el diseño oficial del IPD y contiene tres hojas con los datos de la base:</p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <span className="font-bold">F2.10 · Deportistas por categoría y disciplina por trimestre</span> — cuenta los
              deportistas activos por nivel técnico (DECAN, DC, DP) del CAR Cusco en cada trimestre del año; un deportista
              entra al trimestre en que ya había ingresado al CAR.
            </li>
            <li>
              <span className="font-bold">Anexo 03 · Medallas en eventos nacionales e internacionales</span> — una fila por
              medalla (puesto 1 = oro, 2 = plata, 3 = bronce) con el evento, la sede, la prueba y el mes; suman solo los
              deportistas activos o los que el administrador considere (mismo criterio que «Medallas del periodo» del módulo ANÁLISIS).
            </li>
            <li>
              <span className="font-bold">Anexo 04 · Nómina de deportistas del programa CAR</span> — apellidos, nombres, DNI,
              sexo, edad al 31 de diciembre, disciplina, fecha de ingreso, permanencia (1 = nuevo, 2 = continúa) y nivel
              técnico inicial y término; incluye a los deportistas que ya estaban en el CAR al cierre del año.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
