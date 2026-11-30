import { loadConfig } from "./config.js";
import { buildApp } from "./app.js";

const config = loadConfig();
const { app, library } = await buildApp(config);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.once(sig, () => {
    app.log.info({ sig }, "shutting down");
    app.close().then(() => process.exit(0));
  });
}

await app.listen({ port: config.port, host: config.host });
app.log.info({ origin: config.origin, enabledSystems: config.enabledSystems }, "qikade ready");

// Scan after listening so a large library does not delay startup; then keep watching.
library.scan().catch((err) => app.log.error({ err }, "initial scan failed"));
if (config.watchRoms) library.watch();
