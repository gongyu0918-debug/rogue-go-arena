import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const BACKEND_ORIGIN = "http://127.0.0.1:8000";

export default defineConfig({
  base: "/static/dist/",
  plugins: [react()],
  build: {
    outDir: "../static/dist",
    emptyOutDir: true,
    sourcemap: false,
    target: ["chrome109", "edge109", "safari15"],
    cssTarget: ["chrome109", "edge109", "safari15"]
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/ws": { target: BACKEND_ORIGIN, ws: true },
      "/status": BACKEND_ORIGIN,
      "/gpu": BACKEND_ORIGIN,
      "/ranks": BACKEND_ORIGIN,
      "/api": BACKEND_ORIGIN,
      "/sgf": BACKEND_ORIGIN,
      "/static/assets": BACKEND_ORIGIN,
      "/static/locales": BACKEND_ORIGIN,
      "/stop_katago": BACKEND_ORIGIN,
      "/restart_katago": BACKEND_ORIGIN,
      "/desktop_exit": BACKEND_ORIGIN,
      "/engine_idle_timeout": BACKEND_ORIGIN,
      "/card-editor": BACKEND_ORIGIN,
      "/balance-lab": BACKEND_ORIGIN
    }
  }
});
