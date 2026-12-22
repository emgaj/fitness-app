// @ts-check
import { defineConfig, envField } from "astro/config";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";

// https://astro.build/config
export default defineConfig({
  output: "server",
  integrations: [react(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
    // The dev server loads these modules, but neither Vite's scan nor the adapter's list finds them
    // up front. A late find rebuilds the cache mid-start, which can crash `npm run dev` with
    // "The file does not exist at node_modules/.vite/deps_ssr/...". If the dev log prints
    // "dependency optimized: <name>", add that name here.
    environments: {
      ssr: {
        optimizeDeps: {
          include: ["astro/assets/services/noop", "astro/logger/console", "@supabase/ssr", "@supabase/supabase-js"],
        },
      },
    },
  },
  // imageService is pinned explicitly: the adapter default flipped to "cloudflare-binding"
  // in Sept 2026 and regressed that same month. The app uses no astro:assets images, so
  // "passthrough" is the honest choice - no transformation, and no IMAGES binding
  // auto-provisioned on deploy. Revisit only when optimized images are actually needed.
  adapter: cloudflare({ imageService: "passthrough" }),
  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
      SUPABASE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
