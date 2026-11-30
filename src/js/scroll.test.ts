import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initScroll, type ScrollFrame, type ScrollHandle } from './scroll.ts';

const CONTENT_HEIGHT = 4000;
const VIEWPORT = { width: 1280, height: 800 };

let frames: FrameRequestCallback[] = [];

function runFrame(): void {
    const pending = frames;
    frames = [];
    pending.forEach(callback => callback(0));
}

function setScrollY(value: number): void {
    document.documentElement.scrollTop = value;
}

function setViewport(width: number, height: number): void {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
}

function mockLayout(): void {
    const offsetHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get');
    offsetHeight.mockImplementation(function (this: HTMLElement) {
        if (this.id === 'content') return CONTENT_HEIGHT;
        return parseInt(this.style.height, 10) || 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
        this: HTMLElement
    ) {
        return ['home', 'work', 'about', 'contact'].indexOf(this.id) * 1000;
    });
}

function collectFrames(scroll: ScrollHandle): ScrollFrame[] {
    const collected: ScrollFrame[] = [];
    scroll.onFrame(frame => collected.push(frame));
    return collected;
}

function fills(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('#scroll-bar .scroll-segment__fill')];
}

describe('initScroll', () => {
    let scrollTo: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        document.body.innerHTML = `
            <div class="FakeScroll"></div>
            <div id="scroll-wrapper">
                <div id="content">
                    <div id="home"></div><div id="work"></div>
                    <div id="about"></div><div id="contact"></div>
                </div>
            </div>
            <button data-nav="home"></button><button data-nav="work"></button>
            <button data-nav="about"></button><button data-nav="contact"></button>
            <div id="scroll-bar">
                <span class="scroll-segment"><span class="scroll-segment__fill"></span></span>
                <span class="scroll-segment"><span class="scroll-segment__fill"></span></span>
                <span class="scroll-segment"><span class="scroll-segment__fill"></span></span>
                <span class="scroll-segment"><span class="scroll-segment__fill"></span></span>
            </div>
        `;
        frames = [];
        scrollTo = vi.fn();
        setViewport(VIEWPORT.width, VIEWPORT.height);
        setScrollY(0);
        history.replaceState(null, '', '/');
        mockLayout();
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
            frames.push(callback)
        );
        vi.stubGlobal('scrollTo', scrollTo);
        Object.defineProperty(document, 'fonts', {
            configurable: true,
            value: { load: () => new Promise(() => {}) },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('works with nobody subscribed: moves the content and the progress bar', () => {
        initScroll();
        setScrollY(1000);
        runFrame();

        const content = document.getElementById('content')!;
        expect(content.style.transform).toBe('translateY(-160px)');
        // Home is the first segment: 160 px of its 600 px (its anchor is the work anchor, 600).
        expect(fills()[0].style.transform).toBe(`scaleY(${160 / 600})`);
        expect(fills()[1].style.transform).toBe('scaleY(0)');
    });

    it('fills the progress bar one segment per section: passed full, current partly, the rest empty', () => {
        initScroll();
        setScrollY(1500);
        for (let i = 0; i < 100; i++) runFrame();

        // The bar follows the eased position: Home is passed (full), Work is current (1500 is 0.9 of the way
        // from its anchor, 600, to About's, 1600), and About and Contact are still empty.
        const shares = fills().map(fill => parseFloat(fill.style.transform.slice('scaleY('.length, -1)));
        expect(shares[0]).toBe(1);
        expect(shares[1]).toBeCloseTo(0.9, 2);
        expect(shares[2]).toBe(0);
        expect(shares[3]).toBe(0);
    });

    it('hands every frame the smoothed scroll and the anchors of the sections', () => {
        const scroll = initScroll();
        const frames = collectFrames(scroll);
        setScrollY(1000);
        runFrame();

        const last = frames[frames.length - 1];
        expect(last.scrollY).toBeCloseTo(160);
        // Desktop: a section is active from its offsetTop minus half the viewport (800 / 2 = 400).
        expect(last.anchors).toEqual([-400, 600, 1600, 2600]);
        expect(last.native).toBe(false);
    });

    it('sizes the fake scroll after the content', () => {
        initScroll();

        const fakeScroll = document.querySelector<HTMLElement>('.FakeScroll')!;
        expect(fakeScroll.style.height).toBe(`${CONTENT_HEIGHT}px`);
    });

    it('reports eased progress and settles once the position catches up', () => {
        const reported = collectFrames(initScroll());
        setScrollY(3200);
        runFrame();
        expect(reported.at(-1)!.scrollY).toBeCloseTo(3200 * 0.16);
        expect(reported.at(-1)!.settled).toBe(false);

        for (let i = 0; i < 100; i++) runFrame();
        expect(reported.at(-1)!.scrollY).toBeCloseTo(3200);
        expect(reported.at(-1)!.settled).toBe(true);
    });

    it('reports one unsettled frame when the page height changes while still', () => {
        const scroll = initScroll();
        runFrame();
        const reported = collectFrames(scroll);
        runFrame();
        expect(reported.at(-1)!.settled).toBe(true);

        setViewport(VIEWPORT.width, 700);
        window.dispatchEvent(new Event('resize'));
        runFrame();
        expect(reported.at(-1)!.settled).toBe(false);

        runFrame();
        expect(reported.at(-1)!.settled).toBe(true);
    });

    it('scrolls to the section of the nav button, within the scrollable range', () => {
        initScroll();

        document.querySelector<HTMLElement>('[data-nav="work"]')!.click();
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 1000, behavior: 'smooth' });

        vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(9000);
        document.querySelector<HTMLElement>('[data-nav="contact"]')!.click();
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 3200, behavior: 'smooth' });
    });

    it('marks the section under the middle of the viewport as active', () => {
        initScroll();
        const home = document.querySelector('[data-nav="home"]')!;
        const about = document.querySelector('[data-nav="about"]')!;
        expect(home.getAttribute('aria-current')).toBe('page');

        setScrollY(1700);
        window.dispatchEvent(new Event('scroll'));

        expect(about.getAttribute('aria-current')).toBe('page');
        expect(about.classList.contains('is-active')).toBe(true);
        expect(home.hasAttribute('aria-current')).toBe(false);
    });

    describe('start position', () => {
        const contentTransform = () => document.getElementById('content')!.style.transform;

        // Unlike the stub, the real scrollTo moves the page.
        function followScrollTo(): void {
            scrollTo.mockImplementation((position: number | ScrollToOptions) => {
                setScrollY(typeof position === 'number' ? position : position.top!);
            });
        }

        beforeEach(followScrollTo);

        it('jumps to the section in the hash, already settled and without easing', () => {
            history.replaceState(null, '', '#about');
            const reported = collectFrames(initScroll());

            expect(scrollTo).toHaveBeenCalledWith({ top: 2000, behavior: 'instant' });
            expect(contentTransform()).toBe('translateY(-2000px)');
            expect(document.querySelector('[data-nav="about"]')!.getAttribute('aria-current')).toBe(
                'page'
            );

            runFrame();
            expect(contentTransform()).toBe('translateY(-2000px)');
            expect(reported.at(-1)!.scrollY).toBeCloseTo(2000);
        });

        it('starts at the top without a hash, or with one that is not a section', () => {
            initScroll();
            expect(contentTransform()).toBe('translateY(0px)');

            history.replaceState(null, '', '#nope');
            setScrollY(500);
            initScroll();
            expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
            expect(contentTransform()).toBe('translateY(0px)');
        });

        it('goes back to the hash section on a page restored from the bfcache', () => {
            history.replaceState(null, '', '#work');
            initScroll();
            setScrollY(2500);

            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));

            expect(contentTransform()).toBe('translateY(-1000px)');
        });
    });

    describe('URL hash', () => {
        function scrollTo(y: number): void {
            setScrollY(y);
            window.dispatchEvent(new Event('scroll'));
        }

        it('follows the active section, and goes away at Home', () => {
            initScroll();
            expect(location.hash).toBe('');

            scrollTo(1700);
            expect(location.hash).toBe('#about');

            scrollTo(700);
            expect(location.hash).toBe('#work');

            scrollTo(0);
            expect(location.hash).toBe('');
            expect(location.href.endsWith('#')).toBe(false);
        });

        it('adds nothing to the history', () => {
            initScroll();
            const entries = history.length;
            const pushState = vi.spyOn(history, 'pushState');

            scrollTo(1700);
            scrollTo(700);

            expect(history.length).toBe(entries);
            expect(pushState).not.toHaveBeenCalled();
        });

        it('keeps the query string at Home', () => {
            history.replaceState(null, '', '?ref=mail#work');
            initScroll();

            scrollTo(0);

            expect(location.search).toBe('?ref=mail');
            expect(location.hash).toBe('');
        });
    });

    it('on the phone, the section the page lands on stays active even when it is short', () => {
        setViewport(390, 844);
        // Work is 400 px tall, so About starts 400 px below it: the middle of the screen is past About.
        const tops: Record<string, number> = { home: 0, work: 1000, about: 1400, contact: 1800 };
        vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
            return tops[this.id] ?? 0;
        });
        const canvas = document.createElement('div');
        canvas.id = 'canvas-container';
        canvas.getBoundingClientRect = () => ({ bottom: 333 }) as DOMRect;
        document.body.append(canvas);
        Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 3000 });
        try {
            initScroll();
            setScrollY(1000);
            window.dispatchEvent(new Event('scroll'));

            expect(document.querySelector('[data-nav="work"]')!.getAttribute('aria-current')).toBe('page');
            expect(document.querySelector('[data-nav="about"]')!.hasAttribute('aria-current')).toBe(false);
        } finally {
            delete (document.documentElement as unknown as Record<string, unknown>).scrollHeight;
        }
    });

    it('leaves the content alone on the native layout', () => {
        setViewport(390, 844);
        initScroll();
        setScrollY(500);
        runFrame();

        const wrapper = document.getElementById('scroll-wrapper')!;
        expect(wrapper.style.position).toBe('relative');
        expect(document.getElementById('content')!.style.transform).toBe('');
        expect(document.querySelector<HTMLElement>('.FakeScroll')!.style.height).toBe('0px');
    });
});
