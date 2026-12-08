// Local development: web + worker in one process, so the in-memory store is shared.
// For Railway, run them as two services (npm start / npm run worker) with DATABASE_URL set.
import { startWeb } from "./web.js";
import { startWorker } from "./worker.js";

await startWeb();
await startWorker();
