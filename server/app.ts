import "dotenv/config";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import express from "express";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";

/** Express app compartida por Vercel (api/[...path].ts) y por el servidor local. */
export function createApp() {
  const app = express();
  app.set("trust proxy", true);
  app.disable("x-powered-by");
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  app.get("/api/health", (_req, res) =>
    res.json({ status: "ok", db: Boolean(process.env.DATABASE_URL), ts: Date.now() })
  );

  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

  // Cualquier otra ruta /api responde JSON (las páginas las sirve Vercel/Vite).
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("[API]", err?.message ?? err);
    res.status(500).json({ error: "Error interno" });
  });
  return app;
}
