import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "static",
  // Project previews may be served from a repository subdirectory.
  base: process.env.SITE_BASE || "/",
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
  },
});
