#!/usr/bin/env node
// Runs Wire in local mode, bound to loopback only:
//   npm run start:local   (after `npm run build`)
//   npm run dev:local
// Local mode lets the proxy reach localhost/private networks and enables the mock server,
// insecure-TLS option and the optional Ollama assistant — so it must never face a network.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const mode = process.argv[2] === "dev" ? "dev" : "start";
const port = process.env.PORT || "3000";
const host = process.env.WIRE_HOST || "127.0.0.1";
const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");

const child = spawn(process.execPath, [nextBin, mode, "-H", host, "-p", port], {
  stdio: "inherit",
  env: { ...process.env, WIRE_LOCAL_MODE: "1" },
});
console.log(`\n  Wire (local mode) → http://localhost:${port}\n`);
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
