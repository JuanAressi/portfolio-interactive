// Scroll and navigation. Loads right away and never imports three.js, so the page works before
// the scene arrives and on devices that never get one.
//
// Guillaume FakeScroll method: native document scroll → lerp → content translateY.

export interface ScrollFrame {
    /** Smoothed scroll position: 0 at the top of the page, 1 at the bottom. */
    progress: number;
    /** False while the position is easing, and on the frame after the page height changes. */
    settled: boolean;
}

export interface ScrollHandle {
    /** Runs on every animation frame, right after the content has moved. */
    onFrame(listener: (frame: ScrollFrame) => void): void;
}

const NAV_SECTION_IDS = ['home', 'work', 'about', 'contact'];

// Guillaume uses ~0.1 on a 60fps ticker.
const SMOOTHING = 0.16;
const SETTLED_DISTANCE = 0.05;

export function isNativeLayout(): boolean {
    return window.innerWidth < 768 || window.innerHeight < 600;
}

/**
 * On the phone, the line a section must have passed to be the active one: the window's band plus 32
 * px. A section scrolled to sits 16 px under the band (scrollToSection), so it is active with a 16 px
 * margin; the page's own jump to a section's top stays inside the section above the next one, even
 * when the section is short (T7c).
 */
function nativeReadingLine(): number {
    const bandBottom = (document.getElementById('canvas-container')?.getBoundingClientRect().bottom ?? 0) + 12;
    return bandBottom + 32;
}

function readScrollY(): number {
    return document.documentElement.scrollTop || document.body.scrollTop || 0;
}

function initSectionNav(): (scrollPosition: number) => void {
    const entries = NAV_SECTION_IDS.flatMap(id => {
        const section = document.getElementById(id);
        const button = document.querySelector(`[data-nav="${id}"]`);
        return section && button ? [{ id, section, button }] : [];
    });
    let activeId: string | null = null;

    function setActive(id: string): void {
        if (activeId === id) return;
        activeId = id;

        for (const entry of entries) {
            const isActive = entry.id === id;
            entry.button.classList.toggle('is-active', isActive);
            if (isActive) {
                entry.button.setAttribute('aria-current', 'page');
            } else {
                entry.button.removeAttribute('aria-current');
            }
        }

        // Keeps a reload or a language link on this section, without adding to the history.
        const url = id === 'home' ? location.pathname + location.search : `#${id}`;
        history.replaceState(history.state, '', url);
    }

    return scrollPosition => {
        // On the phone the content starts under the window's band, not in the middle of the screen:
        // a short section (Work, T7c) would otherwise lose to the next one when the page lands on it.
        const referenceY = scrollPosition + (isNativeLayout() ? nativeReadingLine() : window.innerHeight * 0.5);
        let nextId = entries[0]?.id;

        for (const entry of entries) {
            if (entry.section.offsetTop <= referenceY) nextId = entry.id;
        }

        // On the phone, the last section cannot reach the middle of the screen at the end of the
        // page: at the bottom, the last one is the active one.
        if (isNativeLayout() && scrollPosition >= document.documentElement.scrollHeight - window.innerHeight - 2) {
            nextId = entries[entries.length - 1]?.id ?? nextId;
        }

        if (nextId) setActive(nextId);
    };
}

export function initScroll(): ScrollHandle {
    const content = document.getElementById('content');
    const fakeScroll = document.querySelector<HTMLElement>('.FakeScroll');
    const scrollWrapper = document.getElementById('scroll-wrapper');
    const progressBar = document.getElementById('scroll-progress');
    const updateActiveSection = initSectionNav();
    const listeners: Array<(frame: ScrollFrame) => void> = [];

    let targetScrollY = 0;
    let smoothScrollY = 0;
    let maxScroll = 0;
    let useNativeLayout = false;
    let layoutChanged = false;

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

    function scrollToSection(id: string, behavior: ScrollBehavior = 'smooth'): void {
        const section = document.getElementById(id);
        if (!section) return;
        updateFakeScroll();
        // On the phone, a section lands under the band that hides the window's edge (T7): Home is
        // the top of the page, the others start 16 px below the band.
        const bandBottom = (document.getElementById('canvas-container')?.getBoundingClientRect().bottom ?? 0) + 12;
        const top = useNativeLayout
            ? id === 'home'
                ? 0
                : section.getBoundingClientRect().top + readScrollY() - bandBottom - 16
            : section.offsetTop;
        window.scrollTo({ top: Math.max(0, Math.min(top, maxScroll || top)), behavior });
    }

    /** Moves everything to the scroll position at once, skipping the easing. */
    function snapToScrollPosition(): void {
        targetScrollY = readScrollY();
        smoothScrollY = targetScrollY;
        if (!useNativeLayout && content) {
            content.style.transform = `translateY(${-smoothScrollY}px)`;
        }
        if (progressBar) {
            const progress = maxScroll > 0 ? (smoothScrollY / maxScroll) * 100 : 0;
            progressBar.style.height = `${progress}%`;
        }
        updateActiveSection(targetScrollY);
    }

    /** A page starts at the section in the URL hash, or at the top without one. */
    function goToStart(): void {
        const id = location.hash.slice(1);
        if (NAV_SECTION_IDS.includes(id)) {
            scrollToSection(id, 'instant');
        } else {
            window.scrollTo(0, 0);
        }
        snapToScrollPosition();
    }

    function tick(): void {
        requestAnimationFrame(tick);

        targetScrollY = readScrollY();
        smoothScrollY += (targetScrollY - smoothScrollY) * SMOOTHING;

        if (!useNativeLayout && content) {
            content.style.transform = `translateY(${-smoothScrollY}px)`;
        }
        if (progressBar) {
            const progress = maxScroll > 0 ? (smoothScrollY / maxScroll) * 100 : 0;
            progressBar.style.height = `${progress}%`;
        }
        updateActiveSection(targetScrollY);

        const frame = {
            progress: Math.min(smoothScrollY / Math.max(maxScroll, 1), 1),
            settled: !layoutChanged && Math.abs(targetScrollY - smoothScrollY) < SETTLED_DISTANCE,
        };
        layoutChanged = false;
        for (const listener of listeners) listener(frame);
    }

    document
        .querySelectorAll(NAV_SECTION_IDS.map(id => `[data-nav="${id}"]`).join(', '))
        .forEach(button => {
            button.addEventListener('click', () => {
                const id = button.getAttribute('data-nav');
                if (id) scrollToSection(id);
            });
        });

    window.addEventListener(
        'scroll',
        () => {
            targetScrollY = readScrollY();
            updateActiveSection(targetScrollY);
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

    return { onFrame: listener => listeners.push(listener) };
}
