// Conecta el proyecto Vercel "car" a Firebase (Firestore) y re-despliega.
// Producción: https://car-pink-mu.vercel.app/ (dominio del proyecto car).
// Uso: node infra/conectar-firebase.cjs [--sin-desplegar]
// Token: env VERCEL_TOKEN o infra/.vercel-token (no rastreado).
// Cuenta de servicio: upload/car-cusco-firebase-adminsdk-fbsvc-be26391d48.json.
// No imprime secretos: los valores se envían a la API de Vercel por HTTPS.
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.VERCEL_TOKEN
  || (() => { try { return fs.readFileSync(path.join(__dirname, '.vercel-token'), 'utf8').trim(); } catch { return ''; } })();
const TEAM = ''; // scope personal weilhelmns-projects: sin teamId
const PROYECTO = 'car'; // nombre real del proyecto (car-pink-mu es su dominio de producción)
const SIN_DESPLEGAR = process.argv.includes('--sin-desplegar');

if (!TOKEN) { console.error('Falta VERCEL_TOKEN (entorno o infra/.vercel-token)'); process.exit(1); }

const SA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'upload', 'car-cusco-firebase-adminsdk-fbsvc-be26391d48.json'), 'utf8'));
const SA_B64 = Buffer.from(JSON.stringify(SA)).toString('base64');

const BASE = 'https://api.vercel.com';
const qs = TEAM ? `?teamId=${TEAM}` : '';
const H = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' };

const VARIABLES = [
  { key: 'DATA_BACKEND', value: 'firestore', target: ['production', 'preview', 'development'] },
  { key: 'FIREBASE_PROJECT_ID', value: SA.project_id, target: ['production', 'preview', 'development'] },
  { key: 'FIREBASE_SERVICE_ACCOUNT', value: SA_B64, target: ['production', 'preview', 'development'] },
];

async function main() {
  // 1. probar el token
  let r = await fetch(`${BASE}/v9/projects/${PROYECTO}${qs}`, { headers: H });
  console.log('Token → GET proyecto:', r.status);
  if (r.status === 403) {
    const j = await r.json().catch(() => ({}));
    console.log('Token SIN acceso al proyecto (scope actual:',
      j?.error?.scope || 'desconocido', '). Se necesita un token nuevo de la cuenta donde vive car-pink-mu.');
    process.exit(2);
  }
  if (r.status === 404) { console.log('El proyecto car NO existe en este scope: hay que recrearlo o ubicar su scope real.'); process.exit(3); }
  if (r.status !== 200) { console.log('Respuesta inesperada:', r.status); process.exit(4); }

  // 2. subir/actualizar variables (upsert por clave)
  for (const v of VARIABLES) {
    const cuerpo = { key: v.key, value: v.value, type: 'encrypted', target: v.target };
    let res = await fetch(`${BASE}/v10/projects/${PROYECTO}/env${qs}`, { method: 'POST', headers: H, body: JSON.stringify(cuerpo) });
    if (res.status === 409) {
      // ya existe: localizar id y actualizar
      const lista = await fetch(`${BASE}/v9/projects/${PROYECTO}/env${qs}`, { headers: H }).then(x => x.json());
      const existente = (lista.envs || []).find(e => e.key === v.key);
      if (existente) {
        res = await fetch(`${BASE}/v9/projects/${PROYECTO}/env/${existente.id}${qs}`, { method: 'PATCH', headers: H, body: JSON.stringify({ value: v.value, target: v.target, type: 'encrypted' }) });
      }
    }
    console.log(`Variable ${v.key}: HTTP ${res.status} (${res.status === 200 || res.status === 201 ? 'OK' : 'revisar'})`);
  }

  if (SIN_DESPLEGAR) { console.log('Variables listas (--sin-desplegar).'); process.exit(0); }

  // 3. desplegar y esperar
  console.log('Iniciando despliegue…');
  const hijo = require('child_process').spawn('node', [path.join(__dirname, 'desplegar.cjs')], { stdio: 'inherit', env: { ...process.env, VERCEL_TOKEN: TOKEN } });
  hijo.on('exit', (c) => process.exit(c ?? 1));
}

main().catch(e => { console.error('FALLO:', String(e).slice(0, 200)); process.exit(1); });
