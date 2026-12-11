// ============================================================================
// Migración de datos hacia PostgreSQL (Neon) preservando los IDs originales.
//
// Uso:
//   node infra/migrar-base.cjs --desde sqlite    --origen db/custom.db  --vaciar
//   node infra/migrar-base.cjs --desde firestore --origen upload/car-cusco-firebase-adminsdk-fbsvc-be26391d48.json --vaciar
//
//   DATABASE_URL (o --url) = postgresql://… destino (Neon o Postgres local)
//
// Qué hace: lee las 8 tablas/colecciones, las vuelca al destino con los MISMOS
// ids, y ajusta las secuencias (setval) para que los próximos registros
// continúen desde el número correcto (usa meta/contadores de Firestore si
// existe, que puede ir adelantado por registros borrados).
// ============================================================================
const { PrismaClient } = require('@prisma/client');

// ---------- parámetros ----------
function arg(nombre) {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : null;
}
const FUENTE = (arg('--desde') || 'sqlite').toLowerCase();
const ORIGEN = arg('--origen');
const VACIAR = process.argv.includes('--vaciar');
const URL_DESTINO = arg('--url') || process.env.DATABASE_URL;
if (!URL_DESTINO || !URL_DESTINO.startsWith('postgres')) {
  console.error('Falta DATABASE_URL (postgresql://…)');
  process.exit(1);
}

// ---------- conversión de valores ----------
const FECHAS_POR_MODELO = {
  deportista: ['fechaIngreso', 'fechaNacimiento', 'fechaVencimientoContinuidad', 'fechaCaducidadAval', 'createdAt'],
  resultado: ['fecha', 'createdAt'],
  firma: ['createdAt'],
  formatoF1: ['updatedAt'],
  formatoF3: ['updatedAt'],
  formatoF8: ['updatedAt'],
  formatoF9: ['updatedAt'],
  alimentacion: [],
};

function aFecha(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}
function aBool(v, defecto) {
  if (v === null || v === undefined || v === '') return defecto;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return String(v).toLowerCase() === 'true' || v === '1';
}
function aJson(v, defecto) {
  if (v === null || v === undefined) return defecto;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return defecto; }
}
function aNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

const BOOLEANOS_DEFECTO = { deportista: { pad: false, activo: true, retirado: false }, alimentacion: { incluido: true }, firma: { activo: true }, formatoF9: { baseDatos: true, calendario: true, capacitaciones: true } };

// ---------- lectores de fuente ----------
async function leerSqlite(ruta) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(ruta, { readOnly: true });
  const leer = (tabla) => db.prepare(`SELECT * FROM "${tabla}"`).all();
  const filas = {
    deportista: leer('Deportista'),
    resultado: leer('Resultado'),
    alimentacion: leer('Alimentacion'),
    firma: leer('Firma'),
    formatoF1: leer('FormatoF1'),
    formatoF3: leer('FormatoF3'),
    formatoF8: leer('FormatoF8'),
    formatoF9: leer('FormatoF9'),
  };
  await db.close();
  return filas;
}

async function leerFirestore(rutaSA) {
  const fs = require('fs');
  const sa = JSON.parse(fs.readFileSync(rutaSA, 'utf8'));
  const { initializeApp, cert } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  const app = initializeApp({ credential: cert(sa), projectId: sa.project_id }, `migrar-${Date.now()}`);
  const fsdb = getFirestore(app);
  const cols = {
    deportista: 'deportistas', resultado: 'resultados', alimentacion: 'alimentaciones',
    firma: 'firmas', formatoF1: 'formatos_f1', formatoF3: 'formatos_f3',
    formatoF8: 'formatos_f8', formatoF9: 'formatos_f9',
  };
  const filas = {};
  for (const [modelo, coleccion] of Object.entries(cols)) {
    const snap = await fsdb.collection(coleccion).get();
    filas[modelo] = snap.docs.map((d) => ({ id: Number(d.id), ...d.data() }));
  }
  // contadores para las secuencias (pueden ir adelantados por registros borrados)
  let contadores = {};
  try {
    const meta = await fsdb.collection('meta').doc('contadores').get();
    contadores = meta.data() ?? {};
  } catch { /* sin contadores */ }
  try { await app.delete(); } catch {}
  return { filas, contadores };
}

// ---------- carga al destino ----------
const prisma = new PrismaClient({ datasources: { db: { url: URL_DESTINO } } });

async function vaciar() {
  // orden que respeta las llaves foráneas
  await prisma.resultado.deleteMany();
  await prisma.alimentacion.deleteMany();
  await prisma.formatoF3.deleteMany();
  await prisma.formatoF1.deleteMany();
  await prisma.formatoF8.deleteMany();
  await prisma.formatoF9.deleteMany();
  await prisma.firma.deleteMany();
  await prisma.deportista.deleteMany();
}

// campos del modelo según el DMMF de Prisma (fuente de verdad del esquema)
const { Prisma } = require('@prisma/client');
const CAMPOS_MODELO = {};
for (const m of Prisma.dmmf.datamodel.models) {
  CAMPOS_MODELO[m.name.toLowerCase()] = new Map(m.fields.filter((f) => f.kind === 'scalar').map((f) => [f.name, f.type]));
}

async function cargarModelo(nombre, filasFuente) {
  const campos = CAMPOS_MODELO[nombre.toLowerCase()];
  if (!campos) throw new Error(`Modelo desconocido: ${nombre}`);
  const preparadas = filasFuente.map((f) => {
    const salida = {};
    for (const [k, v] of Object.entries(f)) {
      const tipo = campos.get(k);
      if (!tipo) continue; // campo que no existe en el modelo (p. ej. createdAt extra en Firestore) → ignorar
      if (v === null || v === undefined) { salida[k] = null; continue; }
      if (tipo === 'DateTime') salida[k] = aFecha(v);
      else if (tipo === 'Boolean') salida[k] = aBool(v, false);
      else if (tipo === 'Json') salida[k] = aJson(v, v);
      else if (tipo === 'Int' || tipo === 'Float') salida[k] = aNum(v);
      else salida[k] = v; // String y demás pasan tal cual
    }
    return salida;
  });
  let contador = 0;
  // inserción por lotes (Postgres admite ids explícitos en createMany);
  // lotes de 200 filas para no exceder límites de parámetros por consulta
  const LOTE = 200;
  for (let i = 0; i < preparadas.length; i += LOTE) {
    const bloque = preparadas.slice(i, i + LOTE);
    if (bloque.length > 0) contador += (await prisma[nombre].createMany({ data: bloque })).count;
  }
  return contador;
}

async function ajustarSecuencias(contadoresFirestore) {
  const TABLAS = { deportista: 'Deportista', resultado: 'Resultado', alimentacion: 'Alimentacion', firma: 'Firma', formatoF1: 'FormatoF1', formatoF3: 'FormatoF3', formatoF8: 'FormatoF8', formatoF9: 'FormatoF9' };
  for (const [modelo, tabla] of Object.entries(TABLAS)) {
    const agg = await prisma[modelo].aggregate({ _max: { id: true } });
    const maxId = agg._max.id ?? 0;
    const contador = Number(contadoresFirestore?.[modelo] ?? 0);
    const objetivo = Math.max(maxId, contador, 1);
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"${tabla}"', 'id'), ${objetivo}, true)`
    );
    console.log(`  secuencia ${tabla}: → ${objetivo}`);
  }
}

async function contar(tablas) {
  const salida = {};
  for (const [modelo, tabla] of Object.entries(tablas)) salida[tabla] = await prisma[modelo].count();
  return salida;
}

async function main() {
  console.log(`Fuente: ${FUENTE} ${ORIGEN ?? ''}`);
  console.log(`Destino: ${URL_DESTINO.replace(/:[^:@/]+@/, ':***@')}`);
  let filas, contadoresFirestore = {};
  if (FUENTE === 'sqlite') {
    filas = (await leerSqlite(ORIGEN || 'db/custom.db'));
  } else if (FUENTE === 'firestore') {
    const r = await leerFirestore(ORIGEN);
    filas = r.filas; contadoresFirestore = r.contadores;
  } else {
    console.error('Fuente no válida: usa --desde sqlite o --desde firestore');
    process.exit(1);
  }

  const conteoOrigen = Object.fromEntries(Object.entries(filas).map(([k, v]) => [k, v.length]));
  console.log('Registros en origen:', JSON.stringify(conteoOrigen));

  if (VACIAR) { console.log('Vaciando destino…'); await vaciar(); }

  // orden respetando FKs: deportistas primero
  const orden = ['deportista', 'resultado', 'alimentacion', 'firma', 'formatoF1', 'formatoF3', 'formatoF8', 'formatoF9'];
  for (const modelo of orden) {
    const n = await cargarModelo(modelo, filas[modelo]);
    console.log(`  ${modelo}: ${n} insertados`);
  }

  await ajustarSecuencias(contadoresFirestore);

  // verificación: conteos destino
  const NOMBRES = { deportista: 'Deportista', resultado: 'Resultado', alimentacion: 'Alimentacion', firma: 'Firma', formatoF1: 'FormatoF1', formatoF3: 'FormatoF3', formatoF8: 'FormatoF8', formatoF9: 'FormatoF9' };
  const conteoDestino = await contar(NOMBRES);
  console.log('Registros en destino:', JSON.stringify(conteoDestino));

  // coherencia origen vs destino
  let ok = true;
  for (const m of orden) {
    if (conteoDestino[NOMBRES[m]] !== conteoOrigen[m]) { ok = false; console.log(`  ✗ ${m}: origen ${conteoOrigen[m]} ≠ destino ${conteoDestino[NOMBRES[m]]}`); }
  }
  console.log(ok ? 'MIGRACIÓN COHERENTE ✓' : 'MIGRACIÓN CON DIFERENCIAS ✗');
  await prisma.$disconnect();
  process.exit(ok ? 0 : 2);
}

main().catch(async (e) => {
  console.error('ERROR DE MIGRACIÓN:', e.message);
  try { await prisma.$disconnect(); } catch {}
  process.exit(1);
});
