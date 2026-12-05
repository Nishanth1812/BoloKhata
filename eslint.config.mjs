import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
// public/vad/** holds generated vendor assets copied from node_modules by the vad-assets script.
export default defineConfig([...nextVitals, ...nextTs, globalIgnores([".next/**", "next-env.d.ts", "public/vad/**"])]);
