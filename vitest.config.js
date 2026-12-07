import { defineConfig } from 'vitest/config';

// Grid generation is heavy at 256², and the headless test loads the CPU.
export default defineConfig({ test: { testTimeout: 30000 } });
