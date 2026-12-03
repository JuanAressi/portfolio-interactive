// Scroll and navigation. Loads right away and never imports three.js, so the page works before
// the scene arrives and on devices that never get one.
//
// Guillaume FakeScroll method: native document scroll → lerp → content translateY.
import { CAMERA_SECTIONS } from './camera-poses.ts';

export interface ScrollFrame {
    /** Smoothed scroll position in px: the content eases towards the native one. */
    scrollY: number;
    /** The scroll position at which each section of CAMERA_SECTIONS becomes the active one. */
    anchors: readonly number[];
    /** The scroll position at which each of them rests on screen: where the nav takes the page. */
    stops: readonly number[];
    /** The animation frame's timestamp, in ms: steady from one frame to the next. */
    time: number;
    /** True on the phone layout. */
    native: boolean;
    /** False while the position is easing, and on the frame after the page height changes. */
    settled: boolean;
}

export interface ScrollHandle {
    /** Runs on every animation frame, right after the content has moved. */
    onFrame(listener: (frame: ScrollFrame) => void): void;
    /** Runs when the section in view changes, with its id (CAMERA_SECTIONS). */
    onSection(listener: (id: string) => void): void;
    /** The id of the section in view right now. */
    activeSection(): string;
}

const NAV_SECTION_IDS: readonly string[] = CAMERA_SECTIONS;

/** The hashes of sections that were renamed: an old link still lands on its section (T11). */
export const LEGACY_SECTION_HASHES: Readonly<Record<string, string>> = { work: 'projects' };

/** The section a URL hash names (`#projects`, or a legacy one such as `#work`), or null. */
export function sectionFromHash(hash: string): string | null {
    const raw = hash.replace(/^#/, '');
    const id = Object.hasOwn(LEGACY_SECTION_HASHES, raw) ? LEGACY_SECTION_HASHES[raw] : raw;
    return NAV_SECTION_IDS.includes(id) ? id : null;
}

// Guillaume uses ~0.1 on a 60fps ticker.
const SMOOTHING = 0.16;
const SETTLED_DISTANCE = 0.05;

export function isNativeLayout(): boolean {
    return window.innerWidth < 768 || window.innerHeight < 600;
}

function readScrollY(): number {
    return document.documentElement.scrollTop || document.body.scrollTop || 0;
}

/**
 * On the phone, the line a section must have passed to be the active one: the window's band plus
 * 32 px. A section scrolled to sits 16 px under the band (scrollToSection), so it is active with a
 * 16 px margin; the page's own jump to a section's top stays inside the section above the next
 * one, even when the section is short (T7c).
 */
function nativeReadingLine(): number {
    const bandBottom = (document.getElementById('canvas-container')?.getBoundingClientRect().bottom ?? 0) + 12;
    return bandBottom + 32;
}

export function initScroll(): ScrollHandle {
    const content = document.getElementById('content');
    const fakeScroll = document.querySelector<HTMLElement>('.FakeScroll');
    const scrollWrapper = document.getElementById('scroll-wrapper');
    const sectionElements = NAV_SECTION_IDS.map(id => document.getElementById(id));
    const navButtons = NAV_SECTION_IDS.map(id => document.querySelector<HTMLElement>(`[data-nav="${id}"]`));
    const segmentFills = [...document.querySelectorAll<HTMLElement>('#scroll-bar .scroll-segment__fill')];
    const segmentShares: number[] = segmentFills.map(() => -1);
    const listeners: Array<(frame: ScrollFrame) => void> = [];
    const sectionListeners: Array<(id: string) => void> = [];

    let activeIndex = -1;
    let targetScrollY = 0;
    let smoothScrollY = 0;
    let maxScroll = 0;
    let useNativeLayout = false;
    let layoutChanged = false;

    /**
     * On the phone, a section lands under the band that hides the window's edge (T7), 16 px below it.
     * On the desktop, at the top of the viewport.
     */
    function restOffset(): number {
        if (!useNativeLayout) return 0;
        return (document.getElementById('canvas-container')?.getBoundingClientRect().bottom ?? 0) + 12 + 16;
    }

    /** Where each section rests: the positions the camera's poses are tied to (camera-poses.ts). */
    function readStops(bottom: number): number[] {
        const offset = restOffset();
        let previous = 0;
        return sectionElements.map((section, index) => {
            const top = index === 0 || !section ? 0 : section.offsetTop - offset;
            previous = Math.max(previous, Math.min(top, bottom));
            return previous;
        });
    }

    /** The phone's page height can change after the last update of maxScroll (fonts, the job cards), so
     * the phone reads it now. */
    function pageBottom(): number {
        return useNativeLayout ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight) : maxScroll;
    }

    /** The activation points: a section is active from its offsetTop minus the layout's reading line. */
    function readAnchors(): number[] {
        const line = useNativeLayout ? nativeReadingLine() : window.innerHeight * 0.5;
        const anchors = sectionElements.map(section => (section ? section.offsetTop - line : 0));
        // The last section may never reach its line: the page ends first. It is the one active at the
        // bottom, so its anchor is no further than the bottom of the page (T7b).
        const last = anchors.length - 1;
        anchors[last] = Math.min(anchors[last], pageBottom());
        return anchors;
    }

    function updateFakeScroll(): void {
        const previousMaxScroll = maxScroll;
        useNativeLayout = isNativeLayout();
        if (scrollWrapper) {
            scrollWrapper.style.position = useNativeLayout ? 'relative' : 'fixed';
        }

        if (useNativeLayout) {
            if (content) content.style.transform = '';
            if (fakeScroll) fakeScroll.style.height = '0px';
            maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        } else {
            if (fakeScroll && content) {
                fakeScroll.style.height = `${content.offsetHeight}px`;
            }
            maxScroll = Math.max(0, (fakeScroll?.offsetHeight || 0) - window.innerHeight);
        }

        if (maxScroll !== previousMaxScroll) layoutChanged = true;
    }

    /** A nav click or a CTA makes its section active at once, until the scroll gets there (T8). */
    let pendingScroll: { index: number; top: number; until: number } | null = null;

    /** Sets the active section (nav, aria-current, hash) for the anchors the scroll is in. */
    function updateActiveSection(scrollPosition: number, anchors: readonly number[]): void {
        if (pendingScroll) {
            if (performance.now() < pendingScroll.until && Math.abs(scrollPosition - pendingScroll.top) > 2) {
                setActive(pendingScroll.index);
                return;
            }
            pendingScroll = null;
        }
        let nextIndex = 0;
        for (let index = 0; index < anchors.length; index++) {
            if (scrollPosition >= anchors[index]) nextIndex = index;
        }

        // On the phone, the last section cannot reach the reading line at the end of the page: at
        // the bottom, the last one is the active one.
        if (useNativeLayout && scrollPosition >= document.documentElement.scrollHeight - window.innerHeight - 2) {
            nextIndex = anchors.length - 1;
        }

        setActive(nextIndex);
    }

    function setActive(nextIndex: number): void {
        if (nextIndex === activeIndex) return;
        activeIndex = nextIndex;
        const id = NAV_SECTION_IDS[nextIndex];

        navButtons.forEach((button, index) => {
            if (!button) return;
            const isActive = index === nextIndex;
            button.classList.toggle('is-active', isActive);
            if (isActive) {
                button.setAttribute('aria-current', 'page');
            } else {
                button.removeAttribute('aria-current');
            }
        });

        // Keeps a reload or a language link on this section, without adding to the history.
        const url = id === 'home' ? location.pathname + location.search : `#${id}`;
        history.replaceState(history.state, '', url);
        for (const listener of sectionListeners) listener(id);
    }

    /**
     * The progress bar on desktop: one segment per section. A passed one is full, the current one
     * fills as the scroll goes through it, the ones to come are empty (CSS).
     */
    function paintSegments(scrollY: number, anchors: readonly number[]): void {
        const last = segmentFills.length - 1;
        segmentFills.forEach((fill, index) => {
            const start = Math.max(anchors[index] ?? 0, 0);
            const end = index < last ? Math.max(anchors[index + 1], start + 1) : Math.max(maxScroll, start + 1);
            const share = Math.min(Math.max((scrollY - start) / (end - start), 0), 1);
            if (share === segmentShares[index]) return;
            segmentShares[index] = share;
            fill.style.transform = `scaleY(${share})`;
        });
    }

    /** Scrolls to a section; returns the scroll position it goes to, or null for an unknown section. */
    function scrollToSection(id: string, behavior: ScrollBehavior = 'smooth'): number | null {
        const section = document.getElementById(id);
        if (!section) return null;
        updateFakeScroll();
        // Home is the top of the page; the others land at their rest position (restOffset).
        const top = useNativeLayout
            ? id === 'home'
                ? 0
                : section.getBoundingClientRect().top + readScrollY() - restOffset()
            : section.offsetTop;
        const clamped = Math.max(0, Math.min(top, maxScroll || top));
        window.scrollTo({ top: clamped, behavior });
        return clamped;
    }

    /** Moves everything to the scroll position at once, skipping the easing. */
    function snapToScrollPosition(): void {
        targetScrollY = readScrollY();
        smoothScrollY = targetScrollY;
        if (!useNativeLayout && content) {
            content.style.transform = `translateY(${-smoothScrollY}px)`;
        }
        const anchors = readAnchors();
        paintSegments(smoothScrollY, anchors);
        updateActiveSection(targetScrollY, anchors);
    }

    /** A page starts at the section in the URL hash, or at the top without one. */
    function goToStart(): void {
        const id = sectionFromHash(location.hash);
        if (id) {
            // An old link (#work) lands on its section, and the address shows the section's own hash.
            if (location.hash !== `#${id}` && id !== 'home') {
                history.replaceState(history.state, '', `#${id}`);
            }
            scrollToSection(id, 'instant');
        } else {
            window.scrollTo(0, 0);
        }
        snapToScrollPosition();
    }

    function tick(time: number = performance.now()): void {
        requestAnimationFrame(tick);

        targetScrollY = readScrollY();
        smoothScrollY += (targetScrollY - smoothScrollY) * SMOOTHING;
        // The easing never arrives: within the settled distance it lands, so a section's anchor is
        // reached exactly (the camera jumps at it with reduced motion, and the flag is true).
        if (Math.abs(targetScrollY - smoothScrollY) < SETTLED_DISTANCE) smoothScrollY = targetScrollY;

        if (!useNativeLayout && content) {
            content.style.transform = `translateY(${-smoothScrollY}px)`;
        }
        const anchors = readAnchors();
        paintSegments(smoothScrollY, anchors);
        updateActiveSection(targetScrollY, anchors);

        const frame: ScrollFrame = {
            scrollY: smoothScrollY,
            anchors,
            stops: readStops(pageBottom()),
            time,
            native: useNativeLayout,
            settled: !layoutChanged && Math.abs(targetScrollY - smoothScrollY) < SETTLED_DISTANCE,
        };
        layoutChanged = false;
        for (const listener of listeners) listener(frame);
    }

    /** Scrolls to a section and makes it the active one at once (nav and hero buttons). */
    function goToSection(index: number): void {
        const top = scrollToSection(NAV_SECTION_IDS[index]);
        if (top === null) return;
        pendingScroll = { index, top, until: performance.now() + 1500 };
        setActive(index);
    }

    navButtons.forEach((button, index) => {
        button?.addEventListener('click', () => goToSection(index));
    });

    // The hero's buttons take the same path; the browser's own jump to the hash is cancelled (T8).
    document.querySelectorAll<HTMLElement>('[data-scroll-to]').forEach(link => {
        link.addEventListener('click', event => {
            const index = NAV_SECTION_IDS.indexOf(link.getAttribute('data-scroll-to') ?? '');
            if (index === -1) return;
            event.preventDefault();
            goToSection(index);
        });
    });

    window.addEventListener(
        'scroll',
        () => {
            targetScrollY = readScrollY();
            // The hero's scroll cue goes with the first scroll (global.css).
            document.documentElement.classList.toggle('is-scrolled', targetScrollY > 0);
            updateActiveSection(targetScrollY, readAnchors());
        },
        { passive: true }
    );

    window.addEventListener('resize', updateFakeScroll);

    // font-display: swap can change the height of the content once Manrope replaces the fallback.
    document.fonts.load('1em Manrope').then(updateFakeScroll, updateFakeScroll);

    updateFakeScroll();

    // The start position is always ours to decide (disable browser scroll restoration).
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }

    goToStart();
    window.addEventListener('pageshow', event => {
        // bfcache / back-forward can restore scroll — go back to the start position.
        if (event.persisted) goToStart();
    });

    tick();

    return {
        onFrame: listener => listeners.push(listener),
        onSection: listener => sectionListeners.push(listener),
        activeSection: () => NAV_SECTION_IDS[Math.max(activeIndex, 0)],
    };
}
