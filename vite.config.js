import { publicAssetVersions } from "./scripts/publicAssetVersions.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

import { createHtmlPlugin } from "vite-plugin-html";
import pkg from "./package.json";

// This config is ESM, so __dirname doesn't exist. It was previously reached
// via a bare require("path") — which happened to work under Vite 3's CJS
// interop but is not something an ESM config should rely on.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default ({ mode }) => {
  process.env = { ...process.env, ...loadEnv(mode, process.cwd()) };

  const studyUrl = process.env.VITE_STUDY_PARTNER_URL;
  const studyOrigin = studyUrl ? new URL(studyUrl).origin : "";

  // https://vitejs.dev/config/
  return defineConfig({
    build: {
      /** If you set esmExternals to true, this plugins assumes that 
     all external dependencies are ES modules */

      commonjsOptions: {
        esmExternals: true,
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (id.includes("lottie-web")) return "vendor-lottie";
            if (id.includes("gsap")) return "vendor-gsap";
            if (id.includes("@supabase")) return "vendor-supabase";
            if (
              id.includes("/vue/") ||
              id.includes("@vue/") ||
              id.includes("vue-router") ||
              id.includes("pinia")
            )
              return "vendor-vue";
            // everything else keeps Rollup's default per-route splitting
            return undefined;
          },
        },
      },
    },
    plugins: [
      {
        name: "study-partner-csp",
        transformIndexHtml(html) {
          return studyOrigin
            ? html.replace(
                "connect-src 'self'",
                `connect-src 'self' ${studyOrigin}`
              )
            : html;
        },
      },
      vue({
        template: {
          compilerOptions: {
            // <model-viewer> is a web component (Google), not a Vue component.
            isCustomElement: (tag) => tag === "model-viewer",
          },
        },
      }),
      createHtmlPlugin({
        inject: {
          data: {
            NODE_ENV: process.env.NODE_ENV,
            PAGE_TITLE: process.env.VITE_PAGE_TITLE,
            // OG_DESCRIPTION: process.env.VITE_OG_DESCRIPTION,
            // OG_IMAGE: process.env.VITE_OG_IMAGE,
            // GA_MEASUREMENT_ID: process.env.VITE_GA_MEASUREMENT_ID,
          },
          ejsOptions: {
            escape: false,
          },
        },
      }),
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src/"),
        ...(process.env.NODE_ENV === "development"
          ? {
              // "@azt": path.resolve(__dirname,"../MODULES/azt"),
              // "@3ms": path.resolve(__dirname,"../MODULES/3ms"),
            }
          : {}),
      },
    },
    define: {
      __PUBLIC_ASSET_VERSIONS__: JSON.stringify(publicAssetVersions()),
      __VERSION__: JSON.stringify(pkg.version),
    },
  });
};

// https://vitejs.dev/config/
