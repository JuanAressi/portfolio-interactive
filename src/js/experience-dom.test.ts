// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExperienceStore } from './experience-state.ts';
import { initExperience } from './experience-dom.ts';
import type { ScrollHandle } from './scroll.ts';

const MARKUP = `
  <section id="experience">
    <ul>
      <li>
        <button class="experience__row" data-job-row="persiscal" aria-expanded="true" aria-controls="job-persiscal"><span class="line-signature"></span></button>
        <div id="job-persiscal" class="experience__detail" role="region">Persiscal detail</div>
      </li>
      <li>
        <button class="experience__row" data-job-row="ignitix" aria-expanded="false" aria-controls="job-ignitix"><span class="line-signature"></span></button>
        <div id="job-ignitix" class="experience__detail" role="region" hidden>Ignitix detail</div>
      </li>
    </ul>
  </section>`;

function fakeScroll(start = 'home'): { handle: ScrollHandle; section: (id: string) => void } {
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

const row = (id: string) => document.querySelector<HTMLButtonElement>(`[data-job-row="${id}"]`)!;
const detail = (id: string) => document.getElementById(`job-${id}`)!;

describe('initExperience', () => {
    beforeEach(() => {
        document.body.innerHTML = MARKUP;
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('selects a job on hover, on keyboard focus and on click', () => {
        const store = createExperienceStore();
        initExperience(fakeScroll().handle, store);

        row('ignitix').dispatchEvent(new MouseEvent('mouseenter'));
        expect(store.get().selected).toBe('ignitix');

        row('persiscal').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        expect(store.get().selected).toBe('persiscal');

        row('ignitix').click();
        expect(store.get().selected).toBe('ignitix');
    });

    it('marks the active row as expanded and opens only its detail (the accordion)', () => {
        const store = createExperienceStore();
        initExperience(fakeScroll().handle, store);

        row('ignitix').click();
        expect(row('ignitix').getAttribute('aria-expanded')).toBe('true');
        expect(row('ignitix').classList.contains('is-active')).toBe(true);
        expect(row('ignitix').querySelector('.line-signature')?.classList.contains('is-active')).toBe(true);
        expect(detail('ignitix').hidden).toBe(false);

        expect(row('persiscal').getAttribute('aria-expanded')).toBe('false');
        expect(row('persiscal').classList.contains('is-active')).toBe(false);
        expect(detail('persiscal').hidden).toBe(true);
    });

    it('starts with the first job active and the section marked when it is the one in view', () => {
        const store = createExperienceStore();
        initExperience(fakeScroll('experience').handle, store);

        expect(store.get().sectionActive).toBe(true);
        expect(document.getElementById('experience')?.classList.contains('is-active')).toBe(true);
        expect(row('persiscal').getAttribute('aria-expanded')).toBe('true');
    });

    it('follows the scroll into and out of the section', () => {
        const scroll = fakeScroll('home');
        const store = createExperienceStore();
        initExperience(scroll.handle, store);
        expect(store.get().sectionActive).toBe(false);

        scroll.section('experience');
        expect(store.get().sectionActive).toBe(true);

        scroll.section('about');
        expect(store.get().sectionActive).toBe(false);
    });
});
