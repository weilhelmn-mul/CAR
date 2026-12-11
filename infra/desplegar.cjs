// Despliegue en Vercel + seguimiento del estado.
// Uso: VERCEL_TOKEN=… node infra/desplegar.cjs
// El token se toma de process.env.VERCEL_TOKEN o del archivo infra/.vercel-token
// (ese archivo NO está en git; guardarlo aparte).
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.VERCEL_TOKEN
  || (() => { try { return fs.readFileSync(path.join(__dirname, '.vercel-token'), 'utf8').trim(); } catch { return ''; } })();
const TEAM = ''; // scope personal weilhelmns-projects: sin teamId
const PROYECTO = 'car'; // nombre real del proyecto (car-pink-mu es su dominio de producción)
const REPO_ID = 1448538602;

if (!TOKEN) { console.error('Falta VERCEL_TOKEN (entorno o infra/.vercel-token)'); process.exit(1); }

async function main() {
  const TQ = TEAM ? `teamId=${TEAM}&` : '';
  const res = await fetch(`https://api.vercel.com/v13/deployments?${TQ}skipAutoDetectionConfirmation=1`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: PROYECTO,
      target: 'production',
      gitSource: { type: 'github', ref: 'main', repoId: REPO_ID },
    }),
  });
  const d = await res.json();
  if (!res.ok) { console.log('ERROR al crear despliegue:', JSON.stringify(d).slice(0, 400)); process.exit(1); }
  const id = d.id;
  console.log('Despliegue creado:', id, '| url:', d.url);

  // seguimiento hasta 10 minutos
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 10000));
    const r2 = await fetch(`https://api.vercel.com/v13/deployments/${id}?${TQ.replace(/[&]?$/, '')}${TQ ? '&' : ''}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    const d2 = await r2.json();
    const estado = d2.readyState;
    const progreso = (d2.buildingAt ? 'building' : '') + (d2.aliasAssigned ? '+alias' : '');
    console.log(`[${i * 10}s] estado=${estado} ${progreso}`);
    if (estado === 'READY') { console.log('DESPLEGADO OK → https://car-pink-mu.vercel.app/'); process.exit(0); }
    if (estado === 'ERROR' || estado === 'CANCELED') {
      const r3 = await fetch(`https://api.vercel.com/v2/deployments/${id}/events?build=1&limit=20&${TQ.replace(/[&]?$/, '')}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
      const d3 = await r3.json().catch(() => ({}));
      const eventos = (d3 || []).map((e) => e.payload?.text || e.payload?.name || '').filter(Boolean).join('\n');
      console.log('EVENTOS DE BUILD (últimos):');
      console.log(eventos.slice(0, 3000) || '(sin eventos de build)');
      process.exit(1);
    }
  }
  console.log('Tiempo de espera agotado tras 10 minutos; revisar estado en Vercel.');
  process.exit(2);
}

main().catch((e) => { console.error('FALLO:', e.message); process.exit(1); });
