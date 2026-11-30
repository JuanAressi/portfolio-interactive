// The picture on the monitor's screen for a project (T9): the live site in an iframe where it can be
// embedded (desktop only, loaded while the section is in view, interactive only while browsing), and
// otherwise the project's capture scrolling slowly inside the screen (static with reduced motion).
// Plain DOM, no three.js: the scene puts the element in CSS3D.
import type { Project, CaptureViewport } from '../data/projects.ts';

/** The size of the card the screen shows, in CSS px. Its aspect is the monitor's (about 1.89:1). */
export const SCREEN_CARD = { width: 1280, height: 677 };
/** How fast a capture scrolls inside the screen, in card px per second. */
export const CAPTURE_SPEED = 60;
/** The phone's page is portrait: it is shown this wide, as a share of the screen. */
const NATIVE_CAPTURE_WIDTH = 0.42;

export type ScreenLayout = 'desktop' | 'native';

export interface ProjectScreenView {
    project: Project;
    layout: ScreenLayout;
    /** Show the live site instead of the capture (desktop, embeddable projects). */
    site: boolean;
    /** The visitor is browsing the site: it takes pointer and keyboard input. */
    exploring: boolean;
    reducedMotion: boolean;
    /** The iframe's title, in the page's language. */
    frameTitle: string;
}

// The frame's sandbox: scripts, forms and popups, and no top navigation. allow-same-origin keeps the
// site on its own origin (sofigior.com, cross-origin to this page): without it the browser runs its
// module scripts from an opaque origin and blocks them by CORS, so the site does not work. Chrome
// warns about allow-scripts with allow-same-origin as soon as such a frame is in the page, so the
// frame is only created while the site is on the monitor: a page without it has no warning.
const FRAME_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups';

export function createProjectScreen(doc: Document = document): HTMLElement {
    const root = doc.createElement('article');
    root.className = 'project-screen';
    root.setAttribute('aria-hidden', 'true');
    root.style.width = `${SCREEN_CARD.width}px`;
    root.style.height = `${SCREEN_CARD.height}px`;
    root.innerHTML = `
      <div class="project-screen__site" hidden></div>
      <div class="project-screen__capture">
        <img class="project-screen__image" alt="" decoding="async" />
      </div>
    `;
    return root;
}

/** The site's frame, created when the site is shown and removed when it is not (the site unloads). */
function siteFrame(site: HTMLElement, src: string | null): HTMLIFrameElement | null {
    const existing = site.querySelector<HTMLIFrameElement>('.project-screen__frame');
    if (!src) {
        existing?.remove();
        return null;
    }
    if (existing) return existing;
    const frame = site.ownerDocument.createElement('iframe');
    frame.className = 'project-screen__frame';
    frame.tabIndex = -1;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.setAttribute('sandbox', FRAME_SANDBOX);
    frame.setAttribute('inert', '');
    frame.src = src;
    site.append(frame);
    return frame;
}

/** Scroll distance of a capture inside the card, in px: its height at the shown width, less the card. */
export function captureScroll(
    capture: { width: number; height: number },
    layout: ScreenLayout
): { width: number; distance: number; seconds: number } {
    const width = layout === 'native' ? Math.round(SCREEN_CARD.width * NATIVE_CAPTURE_WIDTH) : SCREEN_CARD.width;
    const height = (width * capture.height) / capture.width;
    const distance = Math.max(0, Math.round(height - SCREEN_CARD.height));
    return { width, distance, seconds: distance / CAPTURE_SPEED };
}

/**
 * Draws the view into the screen. Cheap to call every frame: nothing is written when the view has not
 * changed, so the iframe does not reload and the capture does not restart.
 */
export function renderProjectScreen(root: HTMLElement, view: ProjectScreenView): void {
    const key = [view.project.slug, view.layout, view.site, view.exploring, view.reducedMotion].join('|');
    if (root.dataset.view === key) return;
    root.dataset.view = key;
    root.dataset.project = view.project.slug;
    root.classList.toggle('is-exploring', view.exploring);
    // The card is decoration, except while the site on it can be browsed: then its title is read.
    root.setAttribute('aria-hidden', String(!view.exploring));

    const site = root.querySelector<HTMLElement>('.project-screen__site');
    const capture = root.querySelector<HTMLElement>('.project-screen__capture');
    const image = root.querySelector<HTMLImageElement>('.project-screen__image');
    if (!site || !capture || !image) return;

    // The site loads with the section and unloads with it: its frame exists only while it is shown.
    const frame = siteFrame(site, view.site ? view.project.url : null);
    site.hidden = !view.site;
    capture.hidden = view.site;
    if (frame) {
        frame.title = view.frameTitle;
        frame.toggleAttribute('inert', !view.exploring);
        frame.tabIndex = view.exploring ? 0 : -1;
    }

    const shown: CaptureViewport = view.layout === 'native' ? 'mobile' : 'desktop';
    const { hero, long } = view.project.captures[shown];
    if (view.reducedMotion) {
        // Static: the top of the page, as it is (no scroll).
        image.src = hero.src;
        image.style.width = `${SCREEN_CARD.width}px`;
        image.style.setProperty('--scroll-distance', '0px');
        image.style.setProperty('--scroll-duration', '0s');
        image.dataset.motion = 'none';
    } else {
        const scroll = captureScroll(long, view.layout);
        image.src = long.src;
        image.style.width = `${scroll.width}px`;
        image.style.setProperty('--scroll-distance', `${-scroll.distance}px`);
        image.style.setProperty('--scroll-duration', `${scroll.seconds.toFixed(1)}s`);
        image.dataset.motion = 'scroll';
    }
}
