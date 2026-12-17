// /api/health — verificación rápida (Vercel sólo mapea el catch-all a un nivel de ruta,
// por eso la API tRPC vive en api/trpc/[...path].js).
export default function handler(_req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ status: "ok", ts: Date.now() });
}
