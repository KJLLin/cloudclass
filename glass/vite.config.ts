import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// 把液态玻璃组件岛打成一份固定的 ESM 包 + 一份 CSS，直接交给 public/assets/glass/ 托管
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "../public/assets/glass",
    emptyOutDir: true,
    cssCodeSplit: false,
    target: "es2022",
    minify: "esbuild",
    sourcemap: false,
    rollupOptions: {
      input: "src/main.tsx",
      output: {
        format: "es",
        inlineDynamicImports: true,
        entryFileNames: "glass.js",
        assetFileNames: (info) => (info.name && info.name.endsWith(".css") ? "glass.css" : "glass-[name][extname]"),
      },
    },
  },
});
