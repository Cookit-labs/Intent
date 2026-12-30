module.exports = {
  root: true,
  extends: ['@intent/eslint-config/base'],
  parserOptions: {
    project: './tsconfig.json',
    tsconfigRootDir: __dirname,
  },
  settings: {
    'import/ignore': ['react-native'],
    // The import plugin can't read a package's `exports`, which is the only place these paths exist.
    'import/core-modules': ['expo-router/js-tabs', 'expo-router/react-navigation'],
  },
  ignorePatterns: ['.expo/', 'dist/', '.eslintrc.js'],
}
