# Orthotech Medical Solutions — App interna

Catálogo, pedidos semanales, inventario y cotizaciones de implantes de osteosíntesis.

- **Frontend:** Vite + React 19 + Tailwind (SPA en `dist/public`).
- **API:** tRPC 11 sobre Express en la función serverless `api/[...path].ts` (Vercel).
- **Base de datos:** Supabase (Postgres) vía `DATABASE_URL` (pooler). El acceso es solo del servidor; las tablas tienen RLS activo sin políticas públicas.
- **Acceso:** login propio con correo y contraseña (bcrypt) + sesión JWT en cookie httpOnly `ortho_session`.

## Variables de entorno

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | Cadena Postgres de Supabase (Transaction pooler, puerto 6543) |
| `JWT_SECRET` | Clave aleatoria de al menos 32 caracteres para firmar sesiones |

## Desarrollo local

```bash
pnpm install
pnpm build:api # regenera api/trpc/[...path].js (se commitea: Vercel sólo detecta funciones que están en git)
pnpm dev:api   # API en :3001
pnpm dev       # SPA en :5173 (proxy /api -> :3001)
pnpm check     # TypeScript
pnpm test      # vitest
```

## Despliegue

Vercel (framework Vite) desde la rama `main`: build `vite build`, salida `dist/public`, función `api/[...path].ts`.
