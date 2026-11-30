import { describe, expect, it } from 'vitest';
import { PROJECTS, getProject, isProjectSlug, nextProject, projectPath } from './projects.ts';

describe('projects', () => {
    it('has the two client projects, with unique slugs', () => {
        expect(PROJECTS.map(project => project.slug)).toEqual(['voryn', 'sofigior']);
    });

    for (const project of PROJECTS) {
        describe(project.slug, () => {
            it('has its text in both languages', () => {
                for (const locale of ['es', 'en'] as const) {
                    expect(project.description[locale].trim()).not.toBe('');
                    expect(project.highlights[locale].length).toBeGreaterThan(0);
                    expect(project.tags[locale].length).toBeGreaterThan(0);
                }
            });

            it('has a hex color and an https url', () => {
                expect(project.color).toMatch(/^#[0-9a-f]{6}$/i);
                expect(project.url).toMatch(/^https:\/\//);
            });

            it('has the captures of both viewports, with their natural sizes', () => {
                for (const viewport of ['desktop', 'mobile'] as const) {
                    for (const kind of ['hero', 'long'] as const) {
                        const capture = project.captures[viewport][kind];
                        expect(capture.src).toMatch(/\.webp/);
                        expect(capture.width).toBeGreaterThan(0);
                        expect(capture.height).toBeGreaterThan(0);
                    }
                }
            });
        });
    }

    it('embeds SofiGior and not Voryn (its frame-ancestors CSP blocks the embed)', () => {
        expect(getProject('sofigior')!.embeddable).toBe(true);
        expect(getProject('voryn')!.embeddable).toBe(false);
    });

    it('names the project pages per language', () => {
        expect(projectPath('es', 'voryn')).toMatch(/\/trabajos\/voryn\/$/);
        expect(projectPath('en', 'sofigior')).toMatch(/\/en\/work\/sofigior\/$/);
    });

    it('leads each project to the next one, and the last to the first', () => {
        expect(nextProject('voryn').slug).toBe('sofigior');
        expect(nextProject('sofigior').slug).toBe('voryn');
    });

    it('recognizes the slugs', () => {
        expect(isProjectSlug('voryn')).toBe(true);
        expect(isProjectSlug('work')).toBe(false);
        expect(isProjectSlug(undefined)).toBe(false);
    });
});
