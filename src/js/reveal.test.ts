// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initReveal, revealMargins } from './reveal.ts';

class FakeObserver {
    static all: FakeObserver[] = [];
    observed: Element[] = [];
    constructor(
        public callback: IntersectionObserverCallback,
        public options?: IntersectionObserverInit
    ) {
        FakeObserver.all.push(this);
    }
    observe(element: Element) {
        this.observed.push(element);
    }
    disconnect() {
        this.observed = [];
    }
    report(entries: Array<[Element, boolean]>) {
        this.callback(
            entries.map(([target, isIntersecting]) => ({ target, isIntersecting }) as unknown as IntersectionObserverEntry),
            this as unknown as IntersectionObserver
        );
    }
}

let reduced = false;
let onReducedChange: () => void = () => {};

const $ = (id: string) => document.getElementById(id)!;
const concealed = (id: string) => $(id).classList.contains('is-concealed');
const delay = (id: string) => $(id).style.getPropertyValue('--reveal-delay');
const entry = () => FakeObserver.all[0];
const exit = () => FakeObserver.all[1];

beforeEach(() => {
    reduced = false;
    FakeObserver.all = [];
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    vi.stubGlobal('matchMedia', () => ({
        get matches() {
            return reduced;
        },
        addEventListener: (_: string, listener: () => void) => (onReducedChange = listener),
    }));
    document.body.innerHTML = `
        <div id="home"><h1 id="name" data-reveal>Name</h1></div>
        <section id="about"><h2 id="title" data-reveal>About</h2><p id="text" data-reveal>Text</p></section>`;
    document.documentElement.className = '';
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('reveal', () => {
    it('conceals the texts below the hero until they come into view; the hero starts as it is', () => {
        initReveal();
        expect(concealed('title')).toBe(true);
        expect(concealed('text')).toBe(true);
        expect(concealed('name')).toBe(false);
        expect(document.documentElement.classList.contains('reveal-ready')).toBe(true);
    });

    it('shows the ones that come into view one after another, in the order they read', () => {
        vi.spyOn(performance, 'now').mockReturnValue(1000);
        initReveal();
        entry().report([
            [$('text'), true],
            [$('title'), true],
        ]);
        expect(concealed('title')).toBe(false);
        expect(concealed('text')).toBe(false);
        expect(delay('title')).toBe('0ms');
        expect(delay('text')).toBe('70ms');
    });

    it('keeps the order of texts that arrive a frame apart, and lets a lone one start at once', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
        initReveal();
        entry().report([[$('title'), true]]);
        now.mockReturnValue(1016);
        entry().report([[$('text'), true]]);
        expect(delay('title')).toBe('0ms');
        expect(delay('text')).toBe('54ms');

        exit().report([[$('text'), false]]);
        now.mockReturnValue(3000);
        entry().report([[$('text'), true]]);
        expect(delay('text')).toBe('0ms');
    });

    it('conceals them again as they leave, the hero included, with no delay', () => {
        initReveal();
        entry().report([[$('title'), true]]);
        exit().report([
            [$('title'), false],
            [$('name'), false],
        ]);
        expect(concealed('title')).toBe(true);
        expect(concealed('name')).toBe(true);
        expect(delay('title')).toBe('0ms');
    });

    it('hides nothing with reduced motion, and stops hiding when it is turned on', () => {
        reduced = true;
        initReveal();
        expect(document.querySelectorAll('.is-concealed')).toHaveLength(0);
        expect(FakeObserver.all).toHaveLength(0);

        reduced = false;
        onReducedChange();
        expect(concealed('title')).toBe(true);

        reduced = true;
        onReducedChange();
        expect(document.querySelectorAll('.is-concealed')).toHaveLength(0);
        expect(document.documentElement.classList.contains('reveal-ready')).toBe(false);
    });

    it('leaves everything visible without IntersectionObserver', () => {
        vi.stubGlobal('IntersectionObserver', undefined);
        delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
        initReveal();
        expect(document.querySelectorAll('.is-concealed')).toHaveLength(0);
    });

    it('keeps the entry line further in than the exit line, wider than the 14 px of the rise', () => {
        const top = (margin: string) => -parseInt(margin, 10);
        const desktop = revealMargins(900, 0, 0, false);
        expect(top(desktop.entry) - top(desktop.exit)).toBeGreaterThan(14);
        expect(desktop.exit).toBe('-45px 0px -27px 0px');

        // On the phone the lines are inside what the window and the nav leave to read.
        const phone = revealMargins(844, 345, 92, true);
        expect(top(phone.exit)).toBeGreaterThan(345);
        expect(phone.exit.endsWith('-92px 0px')).toBe(true);
    });
});
