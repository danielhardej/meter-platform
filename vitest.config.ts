import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'forks',
    maxWorkers: 1,
    exclude: [...configDefaults.exclude, 'dist/**'],
    passWithNoTests: false,
  },
});