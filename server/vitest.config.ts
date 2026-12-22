import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Keeps Vite from reading server/.env.
  envDir: 'test',
  test: {
    include: ['src/**/*.test.ts'],
    env: {
      // Keeps dotenv from reading server/.env.
      DOTENV_CONFIG_PATH: 'test/no-env-file',
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/ims_test',
      JWT_ACCESS_SECRET: 'vitest-only-Qm7xL2pRk9TzWc4HnB6yJd3F',
    },
  },
});
