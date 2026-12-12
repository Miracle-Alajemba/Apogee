#!/usr/bin/env node
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const envPath = path.join(ROOT_DIR, ".env");
const envExamplePath = path.join(ROOT_DIR, ".env.example");

if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log("ℹ️  Created .env from .env.example (connected to live Stellar Testnet contracts).");
}

const sdkDist = path.join(ROOT_DIR, "packages", "sdk", "dist", "index.js");
const cliDist = path.join(ROOT_DIR, "packages", "cli", "dist", "index.js");
const serverDist = path.join(ROOT_DIR, "apps", "demo-server", "dist", "index.js");
if (!fs.existsSync(sdkDist) || !fs.existsSync(cliDist) || !fs.existsSync(serverDist)) {
  console.log("==> Building @apogee/sdk, stellar-apogee CLI, and @apogee/demo-server...");
  execSync(
    "npm --workspace @apogee/sdk run build && npm --workspace stellar-apogee run build && npm --workspace @apogee/demo-server run build",
    { cwd: ROOT_DIR, stdio: "inherit" },
  );
}

console.log("\n🛰️  Launching Apogee Full-Stack Demo (Stellar Testnet)");
console.log("    • Demo Server & x402 APIs : http://127.0.0.1:4020");
console.log("    • Mission Control UI      : http://127.0.0.1:5173\n");

const server = spawn("node", ["apps/demo-server/dist/index.js"], {
  cwd: ROOT_DIR,
  stdio: "inherit",
});

const ui = spawn("npm", ["--workspace", "@apogee/mission-control", "run", "dev"], {
  cwd: ROOT_DIR,
  stdio: "inherit",
});

function shutdown(signal) {
  server.kill(signal);
  ui.kill(signal);
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

server.on("exit", (code) => {
  if (code && code !== 0) {
    ui.kill("SIGTERM");
    process.exit(code);
  }
});
ui.on("exit", (code) => {
  if (code && code !== 0) {
    server.kill("SIGTERM");
    process.exit(code);
  }
});
