import { describe, expect, it, vi } from 'vitest';
import { createExperienceStore } from './experience-state.ts';

describe('experience store', () => {
    it('starts on the first job, outside the section', () => {
        const store = createExperienceStore();
        expect(store.get()).toEqual({ selected: 'persiscal', sectionActive: false });
    });

    it('tells its subscribers once per change, and not for a change to the same value', () => {
        const store = createExperienceStore();
        const listener = vi.fn();
        store.subscribe(listener);

        store.select('ignitix');
        store.select('ignitix');
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener.mock.calls[0][0].selected).toBe('ignitix');
    });

    it('ignores an unknown job', () => {
        const store = createExperienceStore();
        store.select('nope');
        store.select(null);
        store.select(undefined);
        expect(store.get().selected).toBe('persiscal');
    });

    it('follows the section in view', () => {
        const store = createExperienceStore();
        const listener = vi.fn();
        store.subscribe(listener);

        store.setSectionActive(true);
        expect(store.get().sectionActive).toBe(true);
        store.setSectionActive(true);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('stops notifying after unsubscribe', () => {
        const store = createExperienceStore();
        const listener = vi.fn();
        const unsubscribe = store.subscribe(listener);
        unsubscribe();
        store.select('secco');
        expect(listener).not.toHaveBeenCalled();
    });
});
