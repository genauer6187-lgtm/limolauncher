import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import pkg from "./package.json" with { type: "json" };

// Tauri erwartet einen festen Dev-Port (siehe src-tauri/tauri.conf.json -> build.devUrl)
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  build: { target: "chrome105", sourcemap: false },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
