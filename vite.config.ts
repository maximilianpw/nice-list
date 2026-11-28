import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tailwindcss()],
  // The Worker renders the pages and reads this manifest for the entry's built files.
  build: { outDir: "dist/client", emptyOutDir: true, manifest: "manifest.json", rollupOptions: { input: "src/ui/entry.client.ts" } },
  test: { pool: "forks", environment: "node" },
});
