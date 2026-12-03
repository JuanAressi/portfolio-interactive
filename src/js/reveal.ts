// The texts of each section fade in as they come into view, one after another, and fade out as they
// leave (`[data-reveal]`, styles in global.css). Everything is in the HTML and visible by default:
// without JS, or with reduced motion, nothing is ever hidden. Loads with the page, no three.js.
import { isNativeLayout } from './scroll.ts';

const CONCEALED = 'is-concealed';
/** On the root once the first state is set: from then on a change of state is a transition. */
const READY = 'reveal-ready';

/**
 * Between the starts of two texts that come into view together or close to it, in ms; the wait stops
 * growing after a few. A text that arrives on its own, in a slow scroll, does not wait.
 */
const STAGGER_MS = 70;
const MAX_STAGGER_STEPS = 6;

// Where the two lines stand, as insets from the edges of the readable area. An element leaves when
// it has gone past the exit line and comes back only past the entry line, further in: the gap is
// wider than the distance a concealed element is shifted by, so it cannot flicker on a line.
const EXIT_TOP_SHARE = 0.05;
const ENTRY_GAP_PX = 40;
const DESKTOP_BOTTOM_SHARE = 0.03;

export interface RevealInsets {
    exit: string;
    entry: string;
}

/**
 * The observers' root margins. `top` and `bottom` are what covers the viewport: nothing on the
 * desktop; on the phone the scene's window above and the nav's band below.
 */
export function revealMargins(viewportHeight: number, top: number, bottom: number, native: boolean): RevealInsets {
    const readable = Math.max(viewportHeight - top - bottom, 0);
    const exitTop = Math.round(top + readable * EXIT_TOP_SHARE);
    // The phone's band hides what is under it already, and the end of the page stops right above it.
    const lower = Math.round(bottom + (native ? 0 : readable * DESKTOP_BOTTOM_SHARE));
    return {
        exit: `-${exitTop}px 0px -${lower}px 0px`,
        entry: `-${exitTop + ENTRY_GAP_PX}px 0px -${lower}px 0px`,
    };
}

function readMargins(): RevealInsets {
    const native = isNativeLayout();
    if (!native) return revealMargins(window.innerHeight, 0, 0, false);
    const window_ = document.getElementById('canvas-container')?.getBoundingClientRect();
    const band = document.querySelector('.native-band--bottom')?.getBoundingClientRect();
    return revealMargins(window.innerHeight, window_ ? window_.bottom + 12 : 0, band?.height ?? 0, true);
}

const delayOf = (element: HTMLElement, ms: number) => element.style.setProperty('--reveal-delay', `${ms}ms`);

export function initReveal(): void {
    const elements = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];
    if (elements.length === 0 || !('IntersectionObserver' in window)) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observers: IntersectionObserver[] = [];
    let margins = '';
    /** The earliest time the next text may start to fade in (performance.now). */
    let nextStart = 0;

    function reveal(entries: IntersectionObserverEntry[]): void {
        entries
            .filter(entry => entry.isIntersecting && entry.target.classList.contains(CONCEALED))
            .map(entry => entry.target as HTMLElement)
            .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
            .forEach(element => {
                const now = performance.now();
                const start = Math.min(Math.max(now, nextStart), now + MAX_STAGGER_STEPS * STAGGER_MS);
                nextStart = start + STAGGER_MS;
                delayOf(element, Math.round(start - now));
                element.classList.remove(CONCEALED);
            });
    }

    function conceal(entries: IntersectionObserverEntry[]): void {
        for (const entry of entries) {
            if (entry.isIntersecting) continue;
            const element = entry.target as HTMLElement;
            delayOf(element, 0);
            element.classList.add(CONCEALED);
        }
    }

    function observe(): void {
        const next = readMargins();
        if (observers.length > 0 && next.entry + next.exit === margins) return;
        margins = next.entry + next.exit;
        for (const observer of observers) observer.disconnect();
        observers = [
            new IntersectionObserver(reveal, { rootMargin: next.entry }),
            new IntersectionObserver(conceal, { rootMargin: next.exit }),
        ];
        for (const observer of observers) for (const element of elements) observer.observe(element);
    }

    function start(): void {
        // The hero has its own entrance (global.css): it starts as it is, and only leaves and returns.
        for (const element of elements) {
            if (!element.closest('#home')) element.classList.add(CONCEALED);
        }
        // The first state is applied before transitions exist, so nothing fades out on load.
        void document.documentElement.offsetHeight;
        document.documentElement.classList.add(READY);
        observe();
    }

    function stop(): void {
        for (const observer of observers) observer.disconnect();
        observers = [];
        document.documentElement.classList.remove(READY);
        for (const element of elements) element.classList.remove(CONCEALED);
    }

    window.addEventListener('resize', () => {
        if (observers.length > 0) observe();
    });
    reducedMotion.addEventListener('change', () => (reducedMotion.matches ? stop() : start()));
    if (!reducedMotion.matches) start();
}
