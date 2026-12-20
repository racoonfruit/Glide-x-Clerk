import { defineConfig } from "vite";
export default defineConfig({
  envDir: false,
  build: {
    rolldownOptions: {
      preserveEntrySignatures: "strict",
      input: { main: "index.html", session: "src/session.ts" },
      output: { entryFileNames: "[name].js" },
    },
  },
});
