import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Cabeceras necesarias para SharedArrayBuffer (modelos en WASM multihilo).
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [react()],
  server: { headers: isolation },
  preview: { headers: isolation },
});
