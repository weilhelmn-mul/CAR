// Recupera las cadenas de conexión (pooled y directa) del proyecto Neon dueño
// del endpoint ep-icy-wind-b686vnq0, vía la API de Neon.
// Clave API: por env NEON_API_KEY o en scripts/.neon-api-key (chmod 600).
// Escribe /tmp/neon-cs.json (modo 600) con las URIs COMPLETAS — no imprimirlas.
// Salida por consola: SOLO metadatos (proyecto, hosts sin contraseña, pooled?).
const fs = require('fs');
const path = require('path');

const ENDPOINT = 'ep-icy-wind-b686vnq0';
const CANDIDATOS = ['flat-shadow-17886668', 'young-sky-96210944'];

function leerClave() {
  if (process.env.NEON_API_KEY) return process.env.NEON_API_KEY.trim();
  const ruta = path.join(__dirname, '..', 'scripts', '.neon-api-key');
  return fs.readFileSync(ruta, 'utf8').trim();
}
const H = { Authorization: `Bearer ${leerClave()}`, Accept: 'application/json' };

function hostDe(uri) { return String(uri || '').match(/@([^/?]+)/)?.[1] || '?'; }

async function req(url) {
  const r = await fetch(url, { headers: H });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, t };
}

async function urisDeProyecto(idProyecto, proyecto) {
  // intento 1: por base de datos y rol
  const nombreBD = proyecto?.database_branch?.database_name || 'neondb';
  let r = await req(`https://api.neon.tech/v2/projects/${idProyecto}/connection_uris?database_id=${encodeURIComponent(nombreBD)}&role_id=neondb_owner`);
  if (r.status === 200 && Array.isArray(r.j?.connection_uris) && r.j.connection_uris.length) return r.j.connection_uris;
  // intento 2: por rama principal
  const ramas = r.j?.branches || proyecto?.branches || [];
  const principal = ramas.find(b => b.primary) || ramas[0];
  if (principal?.id) {
    r = await req(`https://api.neon.tech/v2/projects/${idProyecto}/branches/${principal.id}/connection_uris`);
    if (r.status === 200 && Array.isArray(r.j?.connection_uris)) return r.j.connection_uris;
  }
  return [];
}

(async () => {
  for (const id of CANDIDATOS) {
    const { status, j } = await req(`https://api.neon.tech/v2/projects/${id}`);
    if (status !== 200 || !j?.project) {
      console.log(`proyecto ${id}: HTTP ${status} (no accesible ahora)`);
      continue;
    }
    const dueño = JSON.stringify(j).includes(ENDPOINT);
    console.log(`proyecto ${id} (${j.project.name}): HTTP 200 | contiene endpoint ${ENDPOINT}: ${dueño ? 'SÍ' : 'no'} | ramas: ${(j.branches || []).length}`);
    if (!dueño) continue;
    const uris = await urisDeProyecto(id, j.project);
    if (!uris.length) { console.log('  no se obtuvieron connection_uris'); continue; }
    const limpias = uris.map(c => ({ uri: c.connection_uri, pooled: !!c.pooled }));
    fs.writeFileSync('/tmp/neon-cs.json', JSON.stringify(limpias, null, 2), { mode: 0o600 });
    for (const c of limpias) {
      const tipo = c.pooled ? 'POOLED (DATABASE_URL)' : 'DIRECTA (DIRECT_URL)';
      console.log(`  ${tipo}: host=${hostDe(c.uri)} | longitud=${c.uri.length}`);
    }
    console.log('OK → /tmp/neon-cs.json listo');
    process.exit(0);
  }
  console.log('ningún candidato posee el endpoint; revisar con GET /v2/orgs/org-polished-cloud-90622334/projects');
  process.exit(3);
})().catch(e => { console.error('FALLO:', String(e).slice(0, 200)); process.exit(1); });
