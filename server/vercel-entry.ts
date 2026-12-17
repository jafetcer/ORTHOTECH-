import { createApp } from "./app";

// Una sola instancia Express por contenedor serverless (las conexiones a Postgres se reutilizan).
const app = createApp();
export default app;
