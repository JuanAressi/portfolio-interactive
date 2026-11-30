// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PROJECTS, getProject, type Project } from '../data/projects.ts';
import {
    CAPTURE_SPEED,
    captureScroll,
    createProjectScreen,
    renderProjectScreen,
    type ProjectScreenView,
} from './project-screen.ts';

const sofigior = getProject('sofigior') as Project;
const voryn = getProject('voryn') as Project;

function view(overrides: Partial<ProjectScreenView> = {}): ProjectScreenView {
    return {
        project: sofigior,
        layout: 'desktop',
        site: true,
        exploring: false,
        reducedMotion: false,
        frameTitle: 'The project website',
        ...overrides,
    };
}

const frameOf = (root: HTMLElement) => root.querySelector<HTMLIFrameElement>('.project-screen__frame')!;
const imageOf = (root: HTMLElement) => root.querySelector<HTMLImageElement>('.project-screen__image')!;

describe('createProjectScreen', () => {
    it('is hidden from assistive technology, holds a capture, and no frame until the site is shown', () => {
        const root = createProjectScreen();
        expect(root.getAttribute('aria-hidden')).toBe('true');
        expect(root.querySelector('.project-screen__capture img')).not.toBeNull();
        expect(root.querySelector('iframe')).toBeNull();
    });
});

describe('renderProjectScreen', () => {
    it('shows the live site, with no src until it is on the monitor, and inert', () => {
        const root = createProjectScreen();
        renderProjectScreen(root, view({ site: false }));
        expect(frameOf(root)).toBeNull();
        expect(root.querySelector<HTMLElement>('.project-screen__site')!.hidden).toBe(true);

        // Shown: the frame is made now, and it is removed again when the site is not shown.
        renderProjectScreen(root, view({ site: true }));
        expect(frameOf(root).getAttribute('src')).toBe(sofigior.url);
        expect(frameOf(root).hasAttribute('inert')).toBe(true);
        expect(frameOf(root).title).toBe('The project website');
        renderProjectScreen(root, view({ site: false }));
        expect(frameOf(root)).toBeNull();
    });

    it('is interactive only while exploring, and sandboxed', () => {
        const root = createProjectScreen();
        renderProjectScreen(root, view({ exploring: true }));
        expect(frameOf(root).hasAttribute('inert')).toBe(false);
        expect(frameOf(root).tabIndex).toBe(0);
        expect(root.getAttribute('aria-hidden')).toBe('false');
        expect(frameOf(root).getAttribute('sandbox')).toBe(
            'allow-scripts allow-same-origin allow-forms allow-popups'
        );
    });

    it('shows the capture of the project when there is no site, scrolling', () => {
        const root = createProjectScreen();
        renderProjectScreen(root, view({ project: voryn, site: false }));
        expect(root.querySelector<HTMLElement>('.project-screen__capture')!.hidden).toBe(false);
        expect(imageOf(root).getAttribute('src')).toBe(voryn.captures.desktop.long.src);
        expect(imageOf(root).dataset.motion).toBe('scroll');
        expect(imageOf(root).style.getPropertyValue('--scroll-distance')).toMatch(/^-\d+px$/);
    });

    it('shows the static hero with reduced motion', () => {
        const root = createProjectScreen();
        renderProjectScreen(root, view({ project: voryn, site: false, reducedMotion: true }));
        expect(imageOf(root).getAttribute('src')).toBe(voryn.captures.desktop.hero.src);
        expect(imageOf(root).dataset.motion).toBe('none');
    });

    it('takes the phone capture on the native layout', () => {
        const root = createProjectScreen();
        renderProjectScreen(root, view({ project: voryn, site: false, layout: 'native' }));
        expect(imageOf(root).getAttribute('src')).toBe(voryn.captures.mobile.long.src);
        expect(imageOf(root).style.width).toBe(`${captureScroll(voryn.captures.mobile.long, 'native').width}px`);
    });

    it('writes nothing again while the view is the same, so the iframe does not reload', () => {
        const root = createProjectScreen();
        renderProjectScreen(root, view());
        const frame = frameOf(root);
        frame.setAttribute('src', 'about:blank');
        renderProjectScreen(root, view());
        expect(frame.getAttribute('src')).toBe('about:blank');
    });

    it('draws every project', () => {
        const root = createProjectScreen();
        for (const project of PROJECTS) {
            renderProjectScreen(root, view({ project, site: false }));
            expect(root.dataset.project).toBe(project.slug);
        }
    });
});

describe('captureScroll', () => {
    it('scrolls the capture by its height less the card, at the constant speed', () => {
        const { width, distance, seconds } = captureScroll({ width: 1000, height: 3000 }, 'desktop');
        expect(width).toBe(1280);
        expect(distance).toBe(Math.round(1280 * 3 - 677));
        expect(seconds).toBeCloseTo(distance / CAPTURE_SPEED, 6);
    });

    it('never scrolls a capture shorter than the card', () => {
        expect(captureScroll({ width: 1280, height: 300 }, 'desktop').distance).toBe(0);
    });
});
