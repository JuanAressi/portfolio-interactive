// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initSectionSignatures } from './section-signature.ts';
import type { ScrollHandle } from './scroll.ts';

const MARKUP = `
  <section id="about" data-section-signature><span class="line-signature"></span></section>
  <section id="contact" data-section-signature><span class="line-signature"></span></section>
  <section id="projects"><span class="line-signature"></span></section>`;

function fakeScroll(start: string): { handle: ScrollHandle; section: (id: string) => void } {
    const listeners: Array<(id: string) => void> = [];
    return {
        handle: {
            onFrame: () => {},
            onSection: listener => listeners.push(listener),
            activeSection: () => start,
        },
        section: id => listeners.forEach(listener => listener(id)),
    };
}

const signature = (id: string) => document.querySelector(`#${id} .line-signature`)!;

describe('initSectionSignatures', () => {
    beforeEach(() => {
        document.body.innerHTML = MARKUP;
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('turns on the signature of the section in view only', () => {
        const scroll = fakeScroll('about');
        initSectionSignatures(scroll.handle);
        expect(signature('about').classList.contains('is-active')).toBe(true);
        expect(signature('contact').classList.contains('is-active')).toBe(false);
    });

    it('follows the section in view as the scroll moves', () => {
        const scroll = fakeScroll('home');
        initSectionSignatures(scroll.handle);
        expect(signature('about').classList.contains('is-active')).toBe(false);

        scroll.section('contact');
        expect(signature('contact').classList.contains('is-active')).toBe(true);
        expect(signature('about').classList.contains('is-active')).toBe(false);
    });

    it('leaves sections that did not opt in alone', () => {
        const scroll = fakeScroll('projects');
        initSectionSignatures(scroll.handle);
        scroll.section('projects');
        expect(signature('projects').classList.contains('is-active')).toBe(false);
    });
});
