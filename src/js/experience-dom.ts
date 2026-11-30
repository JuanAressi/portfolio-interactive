// The Experience list's controls (T10): the rows select a job by hover, keyboard focus or click, and the
// detail of the selected job opens (the accordion on the phone). They write to the experience store;
// the scene draws the monitor from the same store. Loads with the page, before the scene: it never
// imports three.js.
import { experienceStore, type ExperienceState, type ExperienceStore } from './experience-state.ts';
import type { ScrollHandle } from './scroll.ts';

const SECTION_ID = 'experience';

export function initExperience(scroll: ScrollHandle, store: ExperienceStore = experienceStore): void {
    const section = document.getElementById(SECTION_ID);
    if (!section) return;

    const rows = [...section.querySelectorAll<HTMLButtonElement>('[data-job-row]')];

    function render(state: Readonly<ExperienceState>): void {
        for (const row of rows) {
            const selected = row.dataset.jobRow === state.selected;
            // On the desktop the detail is the monitor's card, so the panels stay hidden there (global CSS).
            row.setAttribute('aria-expanded', String(selected));
            row.classList.toggle('is-active', selected);
            row.querySelector('.line-signature')?.classList.toggle('is-active', selected);
            const panel = row.getAttribute('aria-controls');
            if (panel) {
                const detail = document.getElementById(panel);
                if (detail) detail.hidden = !selected;
            }
        }
        // The monitor shows the active job only while the section is in view (as the Work section does).
        section?.classList.toggle('is-active', state.sectionActive);
    }

    store.subscribe(render);
    render(store.get());

    for (const row of rows) {
        const pick = () => store.select(row.dataset.jobRow);
        row.addEventListener('mouseenter', pick);
        row.addEventListener('focusin', pick);
        row.addEventListener('click', pick);
    }

    // The scroll has set the start section before this runs: the store takes it from there too.
    store.setSectionActive(scroll.activeSection() === SECTION_ID);
    scroll.onSection(id => store.setSectionActive(id === SECTION_ID));
}
