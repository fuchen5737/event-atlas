import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@event-atlas/schema": fileURLToPath(new URL("./packages/schema/src/index.ts", import.meta.url)),
      "@event-atlas/core": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
      "@event-atlas/adapter-canvas": fileURLToPath(new URL("./packages/adapter-canvas/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["packages/**/*.test.ts"],
  },
});
