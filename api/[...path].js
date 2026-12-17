// Catch-all de /api/* en Vercel: delega en el Express precompilado (api/_app.js).
import app from "./_app.js";

export default function handler(req, res) {
  return app(req, res);
}
