import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import sitemap from "vite-plugin-sitemap";
import process from "node:process";
import mockApiPlugin from "./mockApiPlugin.js";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  return {
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
    preview: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      mockApiPlugin(),
      sitemap({
        hostname: env.VITE_HOST_NAME || 'https://deeptranslate.io',
        exclude: ['/admin', '/admin/*'],
        dynamicRoutes: [
          "/",
          "/about",
          "/library",
          "/feedback",
          "/privacy-policy",
          "/terms",
          "/support",
        ],
      }),
    ],
    resolve: {
      alias: {
        // Allows: import Foo from '@/components/Foo'
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
  };
});
