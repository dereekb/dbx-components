import { defineConfig } from 'vitest/config';

// each test runs npm several times
export default defineConfig({ test: { include: ['*.spec.mjs'], testTimeout: 60_000 } });
