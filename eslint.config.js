// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      "dist/*",
      "supabase/functions/**",
      "demo/*",
      "scripts/*",
      "audit/**",
      "server.js",
      ".claude/**",
      ".metro-logs/**",
    ],
  },
  {
    files: ["app.config.js", "metro.config.js", "jest.config.js", "babel.config.js", "audit/shots.cjs"],
    languageOptions: {
      globals: {
        __dirname: "readonly",
        module: "readonly",
        require: "readonly",
        process: "readonly",
      },
    },
  },
  {
    files: ["supabase/tests/**/*.cjs"],
    languageOptions: {
      globals: {
        __dirname: "readonly",
        __filename: "readonly",
        Buffer: "readonly",
        process: "readonly",
        require: "readonly",
      },
    },
  },
]);
