// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import path from "node:path";
import { existsSync } from "node:fs";

// Vite normalizes root to forward slashes. The MCP generator compares it
// with paths returned by node:path, which uses backslashes on Windows.
const mcp = mcpPlugin();
const resolveMcp = mcp.configResolved;
if (process.platform === "win32" && typeof resolveMcp === "function") {
  mcp.configResolved = function (config) {
    return resolveMcp.call(this, { ...config, root: path.resolve(config.root) });
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  plugins: [
    mcp,
    {
      name: "playhub-nitro-preview",
      // Local Nitro builds move the TanStack entry and browser assets.
      // Keep deployment presets and Lovable's own preview handler untouched.
      apply: (_, env) =>
        !!env.isPreview &&
        existsSync(".output/public/assets") &&
        existsSync("node_modules/.nitro/vite/services/ssr/index.js") &&
        !existsSync("dist/server/server.js"),
      enforce: "post",
      configurePreviewServer({ config }) {
        const { build } = config.environments.ssr;
        const options =
          ("rolldownOptions" in build && build.rolldownOptions) || build.rollupOptions;
        Object.assign(options, { input: "index.js" });
      },
      config() {
        return {
          build: { outDir: ".output/public" },
          environments: {
            client: { build: { outDir: ".output/public" } },
            ssr: { build: { outDir: path.resolve("node_modules/.nitro/vite/services/ssr") } },
          },
        };
      },
    },
  ],
  vite: {
    resolve: {
      alias: {
        // htmlparser2 v10 needs the v7 decoder; email rendering still uses v4.
        "entities/decode": path.resolve(
          "node_modules/htmlparser2/node_modules/entities/dist/esm/decode.js",
        ),
        "entities/lib/decode.js": path.resolve("node_modules/entities/lib/decode.js"),
        "entities/lib/encode.js": path.resolve("node_modules/entities/lib/encode.js"),
      },
    },
  },
});
