import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // the 3D view (three.js) is ~1 MB but is loaded only when opened
  build: { chunkSizeWarningLimit: 1100 },
});
