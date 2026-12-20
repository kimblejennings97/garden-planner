import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Relative paths in the build so it works from a subfolder
  // (GitHub Pages serves it at /garden-planner/) as well as from a domain root.
  base: command === "build" ? "./" : "/",
  // the 3D view (three.js) is ~1 MB but is loaded only when opened
  build: { chunkSizeWarningLimit: 1100 },
}));
