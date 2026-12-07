import { defineConfig } from 'vitest/config';

// Grid-heavy tests build 256² maps and can exceed 5 s when the suite runs in parallel.
export default defineConfig({ test: { testTimeout: 60000, hookTimeout: 60000 } });
