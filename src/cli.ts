import { parseArgs } from "node:util";
import { loadFixtures } from "./fixtures.ts";
import { createStubServer } from "./server.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "8787" },
    host: { type: "string", default: "127.0.0.1" },
    fixtures: { type: "string", default: "fixtures.json" }
  },
  allowPositionals: false
});

const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("stubllm: --port must be an integer between 1 and 65535");
  process.exit(2);
}

let fixtures: ReturnType<typeof loadFixtures>;
try {
  fixtures = loadFixtures(values.fixtures);
} catch (error) {
  console.error(`stubllm: ${error instanceof Error ? error.message : "cannot load fixtures"}`);
  process.exit(2);
}

const server = createStubServer({ fixtures });
server.listen(port, values.host, () => {
  console.log(`stubllm listening on http://${values.host}:${port}`);
  console.log(`fixtures: ${fixtures.fixtures.length}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
