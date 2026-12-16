// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/*'],
  },
  {
    rules: {
      // Screens load their data in a mount effect on purpose (fetch → setState). This React Compiler
      // rule flags that pattern everywhere; the app does not use the compiler, so it stays off.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
]);
