import { defineConfig, loadEnv } from "vite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function loadDevCerts() {
  const certDir = path.join(os.homedir(), ".office-addin-dev-certs");
  const keyPath = path.join(certDir, "localhost.key");
  const certPath = path.join(certDir, "localhost.crt");

  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    throw new Error(
      "Missing HTTPS dev certs. Run: npx office-addin-dev-certs install",
    );
  }

  return {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const webPort = Number(env.VITE_DEV_PORT || 3000);
  const apiPort = Number(env.PORT || 4000);

  return {
    server:
      command === "serve"
        ? {
            host: "localhost",
            port: webPort,
            https: loadDevCerts(),
            proxy: {
              "/api": `http://localhost:${apiPort}`,
            },
          }
        : undefined,
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
  };
});
