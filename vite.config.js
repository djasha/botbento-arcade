import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    // Three's renderer is imported once, only on opening a game or model.
    chunkSizeWarningLimit: 620,
    target: "es2022",
  },
});
