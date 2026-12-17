// Precompila la API (Express + tRPC + drizzle + pg) en un solo archivo para Vercel.
// Salida: api/trpc/[...path].js (bundle autocontenido; no se commitea, se genera en el build de Vercel).
import { build } from "esbuild";

await build({
  entryPoints: ["server/vercel-entry.ts"],
  outfile: "api/trpc/[...path].js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
  banner: {
    js: `import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);`,
  },
});
console.log("api/trpc/[...path].js generado");
