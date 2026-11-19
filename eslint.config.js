// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "supabase/*", "demo/*", "scripts/*", "server.js"],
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
]);
