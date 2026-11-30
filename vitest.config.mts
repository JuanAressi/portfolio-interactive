/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// Astro's Vite config, so the `.astro` components can be rendered in a test (astro/container).
export default getViteConfig({
    test: {
        environment: 'jsdom',
        include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    },
});
