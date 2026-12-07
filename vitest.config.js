import { defineConfig } from 'vitest/config';

// The 256² grid tests build several maps each, and run slowly when the whole suite
// runs in parallel (the headless test also loads the CPU).
export default defineConfig({ test: { testTimeout: 60000, hookTimeout: 60000 } });
