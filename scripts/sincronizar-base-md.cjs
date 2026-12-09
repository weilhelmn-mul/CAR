// Sincroniza la base de datos (Firestore · car-cusco) con el consolidado oficial
// "base_de_datos_deportistas_car_cusco_noviembre_2026.md":
//   · 18 deportistas → actualiza campos operativos (categoría, aval médico, PAD, teléfono…)
//   · 478 eventos/resultados → reemplaza los 70 resultados de demostración por los reales.
// Uso:  node scripts/sincronizar-base-md.cjs [--dry-run]
'use strict'
const fs = require('fs')
const admin = require('firebase-admin')
const { getFirestore } = require('firebase-admin/firestore')

const MD = '/home/z/my-project/upload/base_de_datos_deportistas_car_cusco_noviembre_2026.md'
const SA = '/home/z/my-project/upload/car-cusco-firebase-adminsdk-fbsvc-be26391d48.json'
const DRY = process.argv.includes('--dry-run')
const LOTE_SEED = '2026-12-09T00:59:59' // prefijo de los resultados de demostración (todo el lote .106/.107/.108)

// ---------------- utilidades ----------------
const meses = { ENE: 0, FEB: 1, MAR: 2, ABR: 3, MAY: 4, JUN: 5, JUL: 6, AGO: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 }
function parseFecha(txt) {
  if (!txt) return null
  const t = String(txt).trim()
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) { const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])); return isNaN(d) ? null : d }
  m = t.match(/^(\d{1,2})[- ]([A-ZÁÉÍÓÚÑ]{3,4})[- ](\d{4})$/i)
  if (m) { const mi = meses[m[2].slice(0, 3).toUpperCase()]; if (mi !== undefined) { const d = new Date(Date.UTC(+m[3], mi, +m[1])); return isNaN(d) ? null : d } }
  return null
}
const iso = (d) => d.toISOString()

function normalizarPrueba(tipo) {
  const t = String(tipo || '').toUpperCase().replace(/\s+/g, ' ').trim()
  if (t.includes('MEDIA MARATON')) return 'media maratón'
  if (/MARATON/.test(t)) return 'maratón'
  let m = t.match(/-\s*(\d+)\s*KM\s*CROSS\s*COUNTRY/)
  if (m) return `cross country ${m[1]} km`
  m = t.match(/-\s*(\d+)\s*KM\b/)
  if (m) return `${m[1]} km`
  m = t.match(/LANZAMIENTO\s+DE\s+([A-ZÁÉÍÓÚÑ ]+)/)
  if (m) return `lanzamiento de ${m[1].trim().toLowerCase()}`
  m = t.match(/-\s*(\d+)\s*MTS\.?\s*C\/OBSTACULOS/)
  if (m) return `${m[1]} m obstáculos`
  m = t.match(/-\s*(\d+)\s*MTS\.?\s*MARCHA/)
  if (m) return `${m[1]} m marcha`
  m = t.match(/-\s*(\d+)\s*MTS/)
  if (m) return `${m[1]} m`
  return t.toLowerCase() || 'prueba sin especificar'
}

function parseTiempo(txt) {
  const t = String(txt || '').trim()
  if (!t || /NO CONSTA/i.test(t) || t.includes('_')) return null
  const m = t.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2}):(\d{1,2})$/) // HH:MM:SS:cs (HH opcional)
  if (!m) return null
  const h = m[1] ? +m[1] : 0, mi = +m[2], s = +m[3], cs = +m[4]
  const valor = h * 3600 + mi * 60 + s + cs / 100
  if (!(valor > 0)) return null
  const csTxt = `.${String(cs).padStart(2, '0')}`
  const segTxt = `${s}${csTxt}`
  let marca
  if (h > 0) marca = `${h}:${String(mi).padStart(2, '0')}:${segTxt.padStart(5, '0')}`
  else if (valor >= 60) marca = `${mi}:${segTxt.padStart(5, '0')}`
  else marca = valor.toFixed(2)
  return { valor: Math.round(valor * 100) / 100, marca }
}

function parsePuesto(resultado, posicion) {
  for (const v of [resultado, posicion]) {
    const t = String(v || '').trim().toUpperCase()
    if (!t || t === '—' || t === '-' || /NO CONSTA|PARTICIP/.test(t)) continue
    if (t === 'ORO' || t === '1°' || t === '1ER') return 1
    if (t === 'PLATA' || t === '2°') return 2
    if (t === 'BRONCE' || t === '3°') return 3
    const m = t.match(/^(\d{1,3})\s*°?$/)
    if (m) return +m[1]
  }
  return null
}

function parseSede(txt) {
  const t = String(txt || '').trim()
  if (!t) return null
  const partes = t.split('/').map((s) => s.trim()).filter(Boolean)
  if (partes.length === 2) return `${partes[1]}, ${partes[0]}` // "PERU / LIMA" → "LIMA, PERU"
  return t
}

function nivelDe(pais, evento) {
  const p = String(pais || '').trim().toUpperCase()
  if (p && !p.startsWith('PERU')) return 'INTERNACIONAL'
  const e = String(evento || '').toUpperCase()
  if (e.includes('ZONA SUR')) return 'DEPARTAMENTAL'
  return 'NACIONAL'
}

function especialidadBonita(esp) {
  const mapa = { PISTA: 'Pruebas de pista', RUTA: 'Pruebas de ruta', CAMPO: 'Pruebas de campo', TRIAL: 'Trail', 'CARRERA DE MONTAÑA': 'Carrera de montaña', 'CARRERA DE RELEVOS': 'Relevos' }
  const partes = String(esp || '').split(',').map((s) => s.trim()).filter(Boolean)
  const trad = partes.map((p) => mapa[p] || p)
  if (!trad.length) return null
  return trad.join(' y ')
}

// ---------------- lectura del MD ----------------
function filasTabla(md, desde, hasta) {
  const seccion = md.split(desde)[1].split(hasta)[0]
  return seccion.split('\n').filter((l) => l.startsWith('|') && !/^\|\s*[-–]/.test(l) && !/\|\s*N°\s*\|/.test(l))
}

function main() {
  const md = fs.readFileSync(MD, 'utf8')

  // --- deportistas (sección 2) ---
  const deportistas = filasTabla(md, '## 2. TABLA MAESTRA', '## 3. TABLA').map((l) => {
    const c = l.split('|').map((s) => s.trim())
    // c[0]='' → c[1]=N° … c[23]=OBSERVACIONES
    const apellidos = c[2].split(/\s+/)
    const avalTxt = c[19] || ''
    const mAval = avalTxt.match(/VIGENTE HASTA (\d{1,2})\/(\d{1,2})\/(\d{4})/i)
    return {
      orden: +c[1],
      apellidoPaterno: apellidos[0] ?? '',
      apellidoMaterno: apellidos.slice(1).join(' ') || '',
      nombres: c[3] || '',
      dni: c[4] || '',
      codigoPdf: c[5] || '',
      sexo: (c[6] || '').toUpperCase(),
      fechaIngreso: parseFecha(c[8]),
      deporte: (c[9] || '').toUpperCase(),
      fechaNacimiento: parseFecha(c[10]),
      nivelTecnico: (c[12] || '').toUpperCase(),
      modalidad: (c[13] || '').toUpperCase(),
      telefono: /NO CONSTA/i.test(c[14] || '') ? null : (c[14] || '').trim() || null,
      procedencia: c[15] || '',
      categoria: (c[16] || '').toUpperCase(),
      pad: /^SI$/i.test((c[17] || '').trim()),
      especialidadGeneral: c[18] || '',
      fechaCaducidadAval: mAval ? new Date(Date.UTC(+mAval[3], +mAval[2] - 1, +mAval[1])) : null,
      activo: /ACTIVO/i.test(c[20] || ''),
    }
  })
  console.log(`Deportistas en el MD: ${deportistas.length}`)
  if (deportistas.length !== 18) throw new Error(`Se esperaban 18 deportistas y hay ${deportistas.length}`)

  // --- eventos/resultados (sección 3) ---
  const filasEv = filasTabla(md, '## 3. TABLA DE EVENTOS', '## 4. DEPORTISTAS')
  console.log(`Filas de eventos en el MD: ${filasEv.length}`)
  const eventos = []
  const anomalias = []
  for (const l of filasEv) {
    const c = l.split('|').map((s) => s.trim())
    if (c.length < 15) { anomalias.push(`Columnas=${c.length}: ${l.slice(0, 120)}`); continue }
    const mLista = String(c[2]).match(/Lista N°\s*(\d+)/i)
    if (!mLista) { anomalias.push(`Sin "Lista N°": ${String(c[2]).slice(0, 60)}`); continue }
    const ordenDep = +mLista[1]
    const dep = deportistas.find((d) => d.orden === ordenDep)
    if (!dep) { anomalias.push(`Lista N° ${ordenDep} sin deportista en la tabla maestra`); continue }
    const fecha = parseFecha(c[6]) || parseFecha(c[7])
    if (!fecha) { anomalias.push(`Fecha ilegible (evento ${c[1]}}): ${c[6]}`); continue }

    const prueba = normalizarPrueba(c[8])
    const especialidad = (c[3] || '').toUpperCase()
    const esCampo = especialidad === 'CAMPO' || /LANZAMIENTO/.test(prueba.toUpperCase())
    const unidad = esCampo ? 'm' : 'seg'
    let marca = null, marcaValor = null
    const tiempo = parseTiempo(c[10])
    if (tiempo) { marcaValor = tiempo.valor; marca = tiempo.marca }
    else {
      const mMetro = String(c[9] || '').match(/([\d]+(?:\.[\d]+)?)\s*METROS/i)
      if (esCampo && mMetro) { marcaValor = parseFloat(mMetro[1]); marca = `${marcaValor.toFixed(2)} m` }
    }
    eventos.push({
      deportistaOrden: ordenDep,
      dni: dep.dni,
      fecha: iso(fecha),
      competencia: String(c[4] || '').replace(/[“”]/g, '"').toUpperCase(),
      prueba,
      marca: marca || '',
      marcaValor,
      unidad,
      puesto: parsePuesto(c[12], c[11]),
      sede: parseSede(c[5]),
      nivel: nivelDe(c[5], c[4]),
    })
  }
  console.log(`Eventos parseados: ${eventos.length} · anomalías: ${anomalias.length}`)
  for (const e of eventos.slice(0, 10)) console.log('  →', JSON.stringify(e))
  for (const e of eventos.filter((x) => x.unidad === 'm').slice(0, 3)) console.log('  → campo:', JSON.stringify(e))
  for (const e of eventos.filter((x) => x.marcaValor === null).slice(0, 4)) console.log('  → sin marca:', JSON.stringify(e))
  for (const a of anomalias) console.log('  !', a)
  const sinMarca = eventos.filter((e) => e.marcaValor === null).length
  const campo = eventos.filter((e) => e.unidad === 'm').length
  console.log(`Sin marca válida (PARTICIPÓ/DNF/anómalo): ${sinMarca} · pruebas de campo con metros: ${campo}`)
  const porOrden = {}
  for (const e of eventos) porOrden[e.deportistaOrden] = (porOrden[e.deportistaOrden] || 0) + 1
  console.log('Eventos por deportista (Lista N°):', JSON.stringify(porOrden))
  if (eventos.length !== 478) throw new Error(`Se esperaban 478 eventos y hay ${eventos.length}`)
  return { deportistas, eventos }
}

// ---------------- Firestore ----------------
async function sincronizar({ deportistas, eventos }) {
  const sa = JSON.parse(fs.readFileSync(SA, 'utf8'))
  const app = admin.initializeApp({ credential: admin.cert(sa), projectId: sa.project_id })
  const fsdb = getFirestore(app)

  // 1. mapas de deportistas actuales
  const snap = await fsdb.collection('deportistas').get()
  const porDni = new Map()
  for (const d of snap.docs) {
    const v = d.data()
    if (v.dni) porDni.set(String(v.dni).trim(), { ...v, docId: d.id }) // docId al final: el campo 'id' interno no lo pisa
  }
  const mapaOrden = new Map() // Lista N° → id documento Firestore
  for (const d of deportistas) {
    const actual = porDni.get(d.dni)
    if (!actual) throw new Error(`Deportista DNI ${d.dni} (${d.apellidoPaterno}) no existe en Firestore`)
    mapaOrden.set(d.orden, actual.docId)
  }
  console.log('Deportistas localizados en Firestore por DNI:', mapaOrden.size)

  // 2. actualizar deportistas
  let actualizados = 0
  for (const d of deportistas) {
    const actual = porDni.get(d.dni)
    const patch = {
      apellidoPaterno: d.apellidoPaterno,
      apellidoMaterno: d.apellidoMaterno,
      nombres: String(actual.nombres || '').toUpperCase().startsWith(d.nombres) ? actual.nombres : d.nombres,
      sexo: d.sexo,
      fechaIngreso: d.fechaIngreso ? iso(d.fechaIngreso) : null,
      fechaNacimiento: d.fechaNacimiento ? iso(d.fechaNacimiento) : null,
      deporte: d.deporte,
      nivelTecnico: d.nivelTecnico,
      modalidad: d.modalidad,
      telefono: d.telefono,
      procedencia: d.procedencia,
      categoria: d.categoria,
      pad: d.pad,
      fechaCaducidadAval: d.fechaCaducidadAval ? iso(d.fechaCaducidadAval) : null,
      activo: d.activo,
      retirado: false,
    }
    if (!actual.prueba) patch.prueba = especialidadBonita(d.especialidadGeneral)
    if (DRY) { console.log(`  [DRY] ${d.apellidoPaterno} ${d.apellidoMaterno}: cat=${d.categoria} aval=${d.fechaCaducidadAval ? d.fechaCaducidadAval.toISOString().slice(0, 10) : 'null'} pad=${d.pad} prueba=${patch.prueba ?? '(conservada)'}`); continue }
    await fsdb.collection('deportistas').doc(actual.docId).set(patch, { merge: true })
    actualizados++
  }
  console.log(`Deportistas actualizados: ${actualizados}`)

  // 3. respaldo y reemplazo de resultados
  const resSnap = await fsdb.collection('resultados').get()
  const respaldo = resSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
  fs.writeFileSync('/home/z/my-project/scripts/backup_resultados_antes.json', JSON.stringify(respaldo, null, 2))
  console.log(`Respaldo de resultados previos: ${respaldo.length} docs → scripts/backup_resultados_antes.json`)

  const aConservar = respaldo.filter((r) => !String(r.createdAt || '').startsWith(LOTE_SEED))
  const aBorrar = respaldo.filter((r) => String(r.createdAt || '').startsWith(LOTE_SEED))
  console.log(`Resultados de demostración a borrar: ${aBorrar.length} · otros a conservar: ${aConservar.length}`)

  const contadorSnap = await fsdb.collection('meta').doc('contadores').get()
  const maxIdExistente = Math.max(
    Number((contadorSnap.data() || {}).resultado || 0),
    ...respaldo.map((r) => Number(r.id) || 0),
  )
  let proximoId = maxIdExistente + 1

  if (!DRY) {
    // borrar demo (lotes de 400)
    for (let i = 0; i < aBorrar.length; i += 400) {
      const batch = fsdb.batch()
      for (const r of aBorrar.slice(i, i + 400)) batch.delete(fsdb.collection('resultados').doc(String(r.id)))
      await batch.commit()
    }
    console.log(`Borrados ${aBorrar.length} resultados de demostración`)

    // insertar los 478 reales (lotes de 400)
    const ahora = new Date().toISOString()
    for (let i = 0; i < eventos.length; i += 400) {
      const batch = fsdb.batch()
      for (const e of eventos.slice(i, i + 400)) {
        const id = proximoId++
        const depId = mapaOrden.get(e.deportistaOrden)
        batch.set(fsdb.collection('resultados').doc(String(id)), {
          deportistaId: Number(depId),
          fecha: e.fecha,
          competencia: e.competencia,
          prueba: e.prueba,
          marca: e.marca,
          marcaValor: e.marcaValor,
          unidad: e.unidad,
          puesto: e.puesto,
          sede: e.sede,
          nivel: e.nivel,
          createdAt: ahora,
        })
      }
      await batch.commit()
      console.log(`  lote insertado: ${Math.min(i + 400, eventos.length)}/${eventos.length}`)
    }
    await fsdb.collection('meta').doc('contadores').set({ resultado: proximoId - 1 }, { merge: true })
    console.log(`Contador 'resultado' actualizado a ${proximoId - 1}`)
  } else {
    console.log('[DRY] Sin escrituras en Firestore')
  }
}

const datos = main()
sincronizar(datos).then(() => {
  console.log(DRY ? 'DRY-RUN COMPLETO — sin cambios' : 'SINCRONIZACIÓN COMPLETA')
  process.exit(0)
}).catch((e) => { console.error('ERROR:', e); process.exit(1) })
