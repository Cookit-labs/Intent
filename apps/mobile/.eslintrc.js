module.exports = {
  root: true,
  extends: ['@intent/eslint-config/base'],
  parserOptions: {
    project: './tsconfig.json',
    tsconfigRootDir: __dirname,
  },
  settings: {
    'import/ignore': ['react-native'],
  },
  ignorePatterns: ['.expo/', 'dist/', '.eslintrc.js'],
}
