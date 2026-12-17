import { createApp } from "../server/app";

// Una sola instancia Express por contenedor serverless (las conexiones a Postgres se reutilizan).
const app = createApp();

export default function handler(req: any, res: any) {
  return app(req, res);
}
