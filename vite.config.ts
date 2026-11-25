import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@event-atlas\/adapter-canvas\/style\.css$/, replacement: src("./packages/adapter-canvas/src/style.css") },
      { find: /^@event-atlas\/adapter-canvas$/, replacement: src("./packages/adapter-canvas/src/index.ts") },
      { find: /^@event-atlas\/core$/, replacement: src("./packages/core/src/index.ts") },
      { find: /^@event-atlas\/schema$/, replacement: src("./packages/schema/src/index.ts") },
    ],
  },
});
