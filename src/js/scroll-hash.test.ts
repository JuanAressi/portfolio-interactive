import { describe, expect, it } from 'vitest';
import { sectionFromHash } from './scroll.ts';

describe('sectionFromHash', () => {
    it('reads the sections of the page', () => {
        expect(sectionFromHash('#projects')).toBe('projects');
        expect(sectionFromHash('#contact')).toBe('contact');
        expect(sectionFromHash('#home')).toBe('home');
    });

    it('sends the old #work link to Projects (T11)', () => {
        expect(sectionFromHash('#work')).toBe('projects');
    });

    it('gives null for an empty hash, an unknown one, or an inherited property name', () => {
        expect(sectionFromHash('')).toBeNull();
        expect(sectionFromHash('#')).toBeNull();
        expect(sectionFromHash('#nope')).toBeNull();
        expect(sectionFromHash('#constructor')).toBeNull();
        expect(sectionFromHash('#__proto__')).toBeNull();
    });
});
