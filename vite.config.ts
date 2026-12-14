import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { bootScreen } from "./scripts/vite-plugin-boot-screen.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), bootScreen()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
