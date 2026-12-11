import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['{apps,packages,tools}/**/*.spec.{ts,tsx,mjs}'],
  },
});
