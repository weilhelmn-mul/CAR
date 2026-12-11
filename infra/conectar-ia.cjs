// Conecta el proyecto Vercel "car" al servicio de IA: sube las variables
// ZAI_BASE_URL, ZAI_API_KEY, ZAI_TOKEN, ZAI_CHAT_ID, ZAI_USER_ID y ZAI_MODELO
// y re-despliega. Uso: node infra/conectar-ia.cjs [--sin-desplegar]
// Token: env VERCEL_TOKEN o infra/.vercel-token (no rastreado).
// Valores: infra/.env-ia (no rastreado; generado desde /etc/.z-ai-config).
// No imprime secretos: solo nombres de variables y códigos HTTP.
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.VERCEL_TOKEN
  || (() => { try { return fs.readFileSync(path.join(__dirname, '.vercel-token'), 'utf8').trim(); } catch { return ''; } })();
const TEAM = ''; // scope personal weilhelmns-projects: sin teamId
const PROYECTO = 'car'; // nombre real del proyecto (car-pink-mu es su dominio de producción)
const SIN_DESPLEGAR = process.argv.includes('--sin-desplegar');

if (!TOKEN) { console.error('Falta VERCEL_TOKEN (entorno o infra/.vercel-token)'); process.exit(1); }

// leer infra/.env-ia → lista {key, value}
const ENV_IA = path.join(__dirname, '.env-ia');
if (!fs.existsSync(ENV_IA)) { console.error('Falta infra/.env-ia (recuperarlo de /etc/.z-ai-config del sandbox)'); process.exit(1); }
const VARIABLES = fs.readFileSync(ENV_IA, 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l.startsWith('ZAI_') && l.includes('='))
  .map((l) => {
    const i = l.indexOf('=');
    return { key: l.slice(0, i), value: l.slice(i + 1).trim(), target: ['production', 'preview', 'development'] };
  })
  // ZAI_MODELO por defecto: modelo base (si no viene en .env-ia se agrega aquí)
  .concat(fs.readFileSync(ENV_IA, 'utf8').includes('ZAI_MODELO=')
    ? []
    : [{ key: 'ZAI_MODELO', value: 'abliterated-model', target: ['production', 'preview', 'development'] }]);

if (!VARIABLES.length) { console.error('infra/.env-ia no contiene variables ZAI_* con valor'); process.exit(1); }

const BASE = 'https://api.vercel.com';
const qs = TEAM ? `?teamId=${TEAM}` : '';
const H = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' };

async function main() {
  let r = await fetch(`${BASE}/v9/projects/${PROYECTO}${qs}`, { headers: H });
  console.log('Token → GET proyecto:', r.status);
  if (r.status !== 200) { console.log('Sin acceso al proyecto; revisar token.'); process.exit(2); }

  for (const v of VARIABLES) {
    const cuerpo = { key: v.key, value: v.value, type: 'encrypted', target: v.target };
    let res = await fetch(`${BASE}/v10/projects/${PROYECTO}/env${qs}`, { method: 'POST', headers: H, body: JSON.stringify(cuerpo) });
    // Vercel responde 409 o 400 con código ENV_CONFLICT cuando la variable ya existe
    const cuerpoRes = await res.json().catch(() => ({}));
    const conflicto = res.status === 409 || (res.status === 400 && cuerpoRes?.error?.code === 'ENV_CONFLICT');
    if (conflicto) {
      const lista = await fetch(`${BASE}/v9/projects/${PROYECTO}/env${qs}`, { headers: H }).then((x) => x.json());
      const existente = (lista.envs || []).find((e) => e.key === v.key);
      if (existente) {
        res = await fetch(`${BASE}/v9/projects/${PROYECTO}/env/${existente.id}${qs}`, { method: 'PATCH', headers: H, body: JSON.stringify({ value: v.value, target: v.target, type: 'encrypted' }) });
      }
    }
    console.log(`Variable ${v.key}: HTTP ${res.status} (${res.status === 200 || res.status === 201 ? 'OK' : 'revisar'})`);
  }

  if (SIN_DESPLEGAR) { console.log('Variables listas (--sin-desplegar).'); process.exit(0); }

  console.log('Iniciando despliegue…');
  const hijo = require('child_process').spawn('node', [path.join(__dirname, 'desplegar.cjs')], { stdio: 'inherit', env: { ...process.env, VERCEL_TOKEN: TOKEN } });
  hijo.on('exit', (c) => process.exit(c ?? 1));
}

main().catch((e) => { console.error('FALLO:', String(e).slice(0, 200)); process.exit(1); });
