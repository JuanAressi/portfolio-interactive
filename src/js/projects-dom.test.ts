// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectsStore } from './projects-state.ts';
import { initProjects } from './projects-dom.ts';
import type { ScrollHandle } from './scroll.ts';

const MARKUP = `
  <section id="projects">
    <div class="projects__list">
      <button class="project-card" data-project="voryn" aria-pressed="true"><span class="line-signature"></span></button>
      <button class="project-card" data-project="sofigior" aria-pressed="false"><span class="line-signature"></span></button>
    </div>
    <div class="projects__detail">
      <article data-project-detail="voryn">
        <button data-explore hidden>Explore</button><button data-back hidden>Back</button>
      </article>
      <article data-project-detail="sofigior" hidden>
        <button data-explore>Explore</button><button data-back hidden>Back</button>
      </article>
    </div>
    <ul class="projects__phone-list">
      <li><a class="project-card" data-project="voryn" href="/trabajos/voryn/"><span class="line-signature"></span></a></li>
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

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;

describe('initProjects', () => {
    beforeEach(() => {
        document.body.innerHTML = MARKUP;
        document.documentElement.className = '';
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('selects a project on click and marks its card and its detail', () => {
        const store = createProjectsStore();
        initProjects(fakeScroll().handle, store);

        $('.projects__list [data-project="sofigior"]').click();
        expect(store.get().selected).toBe('sofigior');
        expect($('.projects__list [data-project="sofigior"]').getAttribute('aria-pressed')).toBe('true');
        expect($('.projects__list [data-project="voryn"]').getAttribute('aria-pressed')).toBe('false');
        expect($('.projects__list [data-project="sofigior"]').classList.contains('is-active')).toBe(true);
        expect($('[data-project-detail="sofigior"]').hidden).toBe(false);
        expect($('[data-project-detail="voryn"]').hidden).toBe(true);
    });

    it('takes the section from the scroll, at the start and on every change', () => {
        const store = createProjectsStore();
        const scroll = fakeScroll();
        initProjects(scroll.handle, store);
        expect(store.get().sectionActive).toBe(false);

        scroll.section('projects');
        expect(store.get().sectionActive).toBe(true);
        expect(document.getElementById('projects')!.classList.contains('is-active')).toBe(true);
        scroll.section('about');
        expect(store.get().sectionActive).toBe(false);
    });

    it('explores the embeddable site, goes back with the back button, and with Escape', () => {
        const store = createProjectsStore({ selected: 'sofigior' });
        initProjects(fakeScroll('projects').handle, store);

        $('[data-project-detail="sofigior"] [data-explore]').click();
        expect(store.get().exploring).toBe(true);
        expect(document.documentElement.classList.contains('is-exploring')).toBe(true);
        expect($('[data-project-detail="sofigior"] [data-explore]').hidden).toBe(true);
        expect($('[data-project-detail="sofigior"] [data-back]').hidden).toBe(false);
        // The keyboard focus moves to the button that replaces the one it was on.
        expect(document.activeElement).toBe($('[data-project-detail="sofigior"] [data-back]'));

        $('[data-project-detail="sofigior"] [data-back]').click();
        expect(store.get().exploring).toBe(false);
        expect(document.documentElement.classList.contains('is-exploring')).toBe(false);

        $('[data-project-detail="sofigior"] [data-explore]').click();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(store.get().exploring).toBe(false);
    });

    it('does not start exploring a site that cannot be embedded', () => {
        const store = createProjectsStore({ selected: 'voryn' });
        initProjects(fakeScroll('projects').handle, store);
        // The explore button is not in its detail at all; the store refuses the request too.
        store.explore();
        expect(store.get().exploring).toBe(false);
    });
});
