import { describe, expect, it, vi } from 'vitest';
import { createProjectsStore } from './projects-state.ts';

describe('projects store', () => {
    it('starts on the first project, outside the section, not browsing', () => {
        const store = createProjectsStore();
        expect(store.get()).toEqual({ selected: 'voryn', sectionActive: false, exploring: false });
    });

    it('tells its subscribers once per change, and not for a change to the same value', () => {
        const store = createProjectsStore();
        const listener = vi.fn();
        store.subscribe(listener);

        store.select('sofigior');
        store.select('sofigior');
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener.mock.calls[0][0].selected).toBe('sofigior');
    });

    it('ignores an unknown project', () => {
        const store = createProjectsStore();
        store.select('nope' as never);
        expect(store.get().selected).toBe('voryn');
    });

    it('explores only the selected project, only in the section, and only when it can be embedded', () => {
        const store = createProjectsStore();
        store.explore();
        expect(store.get().exploring).toBe(false);

        store.setSectionActive(true);
        store.select('voryn');
        store.explore();
        expect(store.get().exploring).toBe(false);

        store.select('sofigior');
        store.explore();
        expect(store.get().exploring).toBe(true);
    });

    it('stops exploring when another project is selected, or when the section is left', () => {
        const store = createProjectsStore({ sectionActive: true, selected: 'sofigior' });
        store.explore();
        store.select('voryn');
        expect(store.get().exploring).toBe(false);

        store.select('sofigior');
        store.explore();
        store.setSectionActive(false);
        expect(store.get()).toEqual({ selected: 'sofigior', sectionActive: false, exploring: false });
    });

    it('stops listening once unsubscribed', () => {
        const store = createProjectsStore();
        const listener = vi.fn();
        const unsubscribe = store.subscribe(listener);
        unsubscribe();
        store.select('sofigior');
        expect(listener).not.toHaveBeenCalled();
    });
});
