// @vitest-environment node
import { readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import LineSignature from './LineSignature.astro';

async function render(props: Record<string, unknown>): Promise<string> {
    const container = await AstroContainer.create();
    return container.renderToString(LineSignature, { props });
}

const items = [
    { kind: 'bar', gradient: 'pink' },
    { kind: 'square' },
    { kind: 'dot', gradient: 'green' },
] as const;

describe('LineSignature', () => {
    it('draws one item per entry, with its kind', async () => {
        const html = await render({ items });
        expect(html.match(/line-signature__item--bar/g)).toHaveLength(1);
        expect(html.match(/line-signature__item--square/g)).toHaveLength(1);
        expect(html.match(/line-signature__item--dot/g)).toHaveLength(1);
    });

    it('is decorative: hidden from assistive technology', async () => {
        const html = await render({ items });
        expect(html).toMatch(/class="line-signature[^"]*"[^>]*aria-hidden="true"/);
    });

    it('is gray at rest and takes each gradient only when active', async () => {
        const rest = await render({ items });
        expect(rest).not.toContain('is-active');

        const active = await render({ items, active: true });
        expect(active).toContain('is-active');
    });

    it('gives each item its gradient, and gray when none is asked', async () => {
        const html = await render({ items });
        expect(html).toContain('var(--gradient-pink)');
        expect(html).toContain('var(--gradient-green)');
        expect(html).toContain('var(--gradient-gray)');
    });

    it('keeps the 300 ms fade, and drops it under reduced motion', () => {
        // The styles are the component's own: the container does not print them.
        const source = readFileSync(new URL('./LineSignature.astro', import.meta.url), 'utf8');
        expect(source).toContain('transition: opacity 300ms');
        expect(source).toMatch(/prefers-reduced-motion: reduce\)\s*{\s*\.line-signature__fill\s*{\s*transition: none/);
    });
});
