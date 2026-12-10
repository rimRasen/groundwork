import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ mode }) => {
  // Settings live in the repo's root .env, next to the API's.
  const env = loadEnv(mode, repoRoot, "");
  const backend = env.BACKEND_URL || "http://localhost:8000";
  return {
    envDir: repoRoot,
    plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: {
      port: 5173,
      strictPort: true,
      // The browser calls /api/...; Vite forwards it to the API without the prefix.
      proxy: { "/api": { target: backend, rewrite: (path) => path.replace(/^\/api/, "") } },
    },
  };
});
