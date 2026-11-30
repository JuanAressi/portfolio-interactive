// The Work section's controls (T9): the cards, the detail of the selected project, and the explore and
// back buttons. They write to the projects store; the scene draws the monitor from the same store.
// Loads with the page, before the scene: it never imports three.js.
import { projectsStore, type ProjectsState, type ProjectsStore } from './projects-state.ts';
import type { ScrollHandle } from './scroll.ts';
import { isProjectSlug } from '../data/projects.ts';

const SECTION_ID = 'projects';
// The phone cards are links; the one in the middle band of the viewport is the selected project.
const IN_VIEW_ROOT_MARGIN = '-40% 0px -40% 0px';

function markSelected(card: HTMLElement, selected: boolean): void {
    card.classList.toggle('is-active', selected);
    card.querySelector('.line-signature')?.classList.toggle('is-active', selected);
}

// The home takes part in the view transition to a project page only when a project link is followed (T9b).
// Opting in for every navigation of the home stalled the page after language switches and returns in
// Chromium (its frames stopped), so the rule is added with the click, just before the navigation it starts.
const VIEW_TRANSITION_OPT_IN = 'view-transition-opt-in';
const VIEW_TRANSITION_CSS = `
@view-transition { navigation: auto; }
@media (prefers-reduced-motion: reduce) {
    ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation-duration: 0s; }
}`;

function optInToViewTransition(): void {
    if (document.getElementById(VIEW_TRANSITION_OPT_IN)) return;
    const style = document.createElement('style');
    style.id = VIEW_TRANSITION_OPT_IN;
    style.textContent = VIEW_TRANSITION_CSS;
    document.head.append(style);
}

export function initProjects(scroll: ScrollHandle, store: ProjectsStore = projectsStore): void {
    const section = document.getElementById(SECTION_ID);
    if (!section) return;

    const deskCards = [...section.querySelectorAll<HTMLButtonElement>('.projects__list .project-card')];
    const phoneCards = [...section.querySelectorAll<HTMLAnchorElement>('.projects__phone-list .project-card')];
    const details = [...section.querySelectorAll<HTMLElement>('[data-project-detail]')];

    function render(state: Readonly<ProjectsState>): void {
        for (const card of deskCards) {
            const selected = card.dataset.project === state.selected;
            card.setAttribute('aria-pressed', String(selected));
            markSelected(card, selected);
        }
        for (const card of phoneCards) {
            const selected = card.dataset.project === state.selected;
            if (selected) card.setAttribute('aria-current', 'true');
            else card.removeAttribute('aria-current');
            markSelected(card, selected);
        }
        for (const detail of details) {
            const selected = detail.dataset.projectDetail === state.selected;
            detail.hidden = !selected;
            detail.querySelector('[data-explore]')?.toggleAttribute('hidden', state.exploring);
            detail.querySelector('[data-back]')?.toggleAttribute('hidden', !state.exploring);
        }
        // While the visitor browses the site, the page does not scroll under the monitor (global.css).
        document.documentElement.classList.toggle('is-exploring', state.exploring);
        section?.classList.toggle('is-active', state.sectionActive);
    }

    store.subscribe(render);
    render(store.get());

    // A link to a project page (the case link, a phone card) starts the view transition to it.
    section.addEventListener('click', event => {
        if ((event.target as Element).closest('a[href]')) optInToViewTransition();
    });

    // The desktop cards select on hover, focus and click: the monitor answers at once.
    for (const card of deskCards) {
        const select = () => {
            if (isProjectSlug(card.dataset.project)) store.select(card.dataset.project);
        };
        card.addEventListener('mouseenter', select);
        card.addEventListener('focus', select);
        card.addEventListener('click', select);
    }

    for (const detail of details) {
        const explore = detail.querySelector<HTMLButtonElement>('[data-explore]');
        const back = detail.querySelector<HTMLButtonElement>('[data-back]');
        explore?.addEventListener('click', () => {
            store.explore();
            // The explore button goes away: the keyboard focus moves to the one that replaces it.
            back?.focus();
        });
        back?.addEventListener('click', () => {
            store.exit();
            explore?.focus();
        });
    }

    // Esc goes back while the focus is on the page. Inside the site's own frame the browser keeps the key.
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && store.get().exploring) {
            event.preventDefault();
            store.exit();
            // Back to the explore button, as the Volver button does: the focus is not lost.
            section?.querySelector<HTMLButtonElement>('[data-project-detail]:not([hidden]) [data-explore]')?.focus();
        }
    });

    // The Work section is active only while it is the one in view: the monitor shows its project then.
    // The scroll has set the start section before this runs: the store takes it from there too.
    store.setSectionActive(scroll.activeSection() === SECTION_ID);
    scroll.onSection(id => store.setSectionActive(id === SECTION_ID));

    // The phone has no hover: the card in the middle of the window picks the project on the monitor.
    if ('IntersectionObserver' in window) {
        // Two cards can cross the band at once: the one most of it is on is the one in view.
        const ratios = new Map<string, number>();
        const observer = new IntersectionObserver(
            entries => {
                for (const entry of entries) {
                    const slug = (entry.target as HTMLElement).dataset.project ?? '';
                    if (entry.isIntersecting) ratios.set(slug, entry.intersectionRatio);
                    else ratios.delete(slug);
                }
                let inView: string | undefined;
                let best = 0;
                for (const [slug, ratio] of ratios) {
                    if (ratio > best) {
                        best = ratio;
                        inView = slug;
                    }
                }
                if (isProjectSlug(inView)) store.select(inView);
            },
            { rootMargin: IN_VIEW_ROOT_MARGIN, threshold: [0, 0.25, 0.5, 0.75, 1] }
        );
        for (const card of phoneCards) observer.observe(card);
    }
}
