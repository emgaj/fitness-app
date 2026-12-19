/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";
import type { PluginOption, UserConfig } from "vite";

const astroViteConfig = getViteConfig({
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.mjs"],
    // A forgotten `.only` would skip the other tests in its file. While debugging, pass --allowOnly.
    allowOnly: false,
  },
});

// Astro's Vite config carries the `@/*` alias from tsconfig.json, so tests import the way app code does.
// The Cloudflare adapter's Vite plugins move SSR into workerd, which Vitest's Node runner cannot start
// ("module is not defined"), so they are dropped here. Tests do not cover the Worker runtime.
const isCloudflarePlugin = (plugin: PluginOption) =>
  typeof plugin === "object" &&
  plugin !== null &&
  "name" in plugin &&
  (plugin.name.startsWith("vite-plugin-cloudflare") || plugin.name.startsWith("@astrojs/cloudflare"));

const flatten = (plugins: PluginOption[]): PluginOption[] =>
  plugins.flatMap((plugin) => (Array.isArray(plugin) ? flatten(plugin) : [plugin]));

export default async (env: Parameters<typeof astroViteConfig>[0]): Promise<UserConfig> => {
  const config = await astroViteConfig(env);
  return { ...config, plugins: flatten(config.plugins ?? []).filter((plugin) => !isCloudflarePlugin(plugin)) };
};
