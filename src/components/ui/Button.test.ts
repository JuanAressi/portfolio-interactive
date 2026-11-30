// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import Button from './Button.astro';

async function render(props: Record<string, unknown>, slot = 'Go'): Promise<string> {
    const container = await AstroContainer.create();
    return container.renderToString(Button, { props, slots: { default: slot } });
}

describe('Button', () => {
    it('is a link when it has an href', async () => {
        const html = await render({ href: '/en/', variant: 'primary' });
        expect(html).toMatch(/^<a /);
        expect(html).toContain('href="/en/"');
        expect(html).not.toContain('type="button"');
    });

    it('is a button when it has no href, and a button by default', async () => {
        const html = await render({});
        expect(html).toMatch(/^<button /);
        expect(html).toContain('type="button"');
    });

    it('keeps the submit type it is asked for', async () => {
        const html = await render({ type: 'submit' });
        expect(html).toContain('type="submit"');
    });

    it('has the primary or secondary variant class', async () => {
        expect(await render({ variant: 'primary' })).toContain('button--primary');
        expect(await render({ variant: 'secondary' })).toContain('button--secondary');
    });

    it('renders its label', async () => {
        expect(await render({}, 'Escribime')).toContain('Escribime');
    });
});
