import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
          katex: ["katex", "rehype-katex"],
          mdx: ["@mdx-js/mdx", "remark-gfm", "remark-math"],
          mathlive: ["mathlive"],
          mafs: ["mafs"],
          jsxgraph: ["jsxgraph"],
          three: ["three", "@react-three/fiber"],
          monaco: ["monaco-editor", "@monaco-editor/react"],
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
