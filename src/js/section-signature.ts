// The line signature of a section turns on while the section is in view (T11): gray at rest, its color
// when the section is the one in view. Sections opt in with `data-section-signature` and carry one
// LineSignature. Loads with the page and never imports three.js.
import type { ScrollHandle } from './scroll.ts';

export function initSectionSignatures(scroll: ScrollHandle): void {
    const sections = [...document.querySelectorAll<HTMLElement>('[data-section-signature]')];
    if (sections.length === 0) return;

    function render(activeId: string): void {
        for (const section of sections) {
            section.querySelector('.line-signature')?.classList.toggle('is-active', section.id === activeId);
        }
    }

    render(scroll.activeSection());
    scroll.onSection(render);
}
