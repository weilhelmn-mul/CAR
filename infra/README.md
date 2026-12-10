# infra/ — Herramientas operativas del sistema CAR Cusco

Scripts de migración y despliegue, sin secretos (las credenciales viven en
archivos no rastreados o en variables de entorno):

- `migrar-base.cjs` — importa datos a PostgreSQL/Neon preservando IDs.
  ```bash
  node infra/migrar-base.cjs --desde firestore --origen upload/car-cusco-firebase-adminsdk-fbsvc-be26391d48.json --url "postgresql://…" --vaciar
  node infra/migrar-base.cjs --desde sqlite --origen db/custom.db --url "postgresql://…" --vaciar
  ```
- `desplegar.cjs` — despliega a producción en Vercel (proyecto `car-w66y`,
  rama `main` de GitHub) y sigue el estado hasta READY. Token por
  `VERCEL_TOKEN` o en el archivo no rastreado `infra/.vercel-token`.
- `dns-patch.cjs` — ancla `api.neon.tech` a las IPs de Cloudflare mientras
  dure un incidente de DNS de Neon:
  `NODE_OPTIONS="--require ./infra/dns-patch.cjs" neon …`

Variables de entorno del app (archivo `.env`, no rastreado):
- `DATABASE_URL` — cadena pooled de Neon (runtime, Vercel/serverless).
- `DIRECT_URL` — cadena directa de Neon (migraciones Prisma).
- `DATA_BACKEND=postgres` — motor de datos (Firestore queda como respaldo).
