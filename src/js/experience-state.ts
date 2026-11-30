// What the Experience section is doing: which job is active and whether the section is the one in
// view (T10). The list's rows write to it, and the scene draws the active job on the monitor from the
// same store, so neither imports the other. No three.js here: the list works before the scene arrives.
import { EXPERIENCE_ORDER, isJobId, type JobId } from './jobs-data.ts';

export interface ExperienceState {
    /** The job the list has active: its card is on the monitor, and its detail opens on the phone. */
    selected: JobId;
    /** The Experience section is the one in view. The monitor shows the job only then. */
    sectionActive: boolean;
}

export type ExperienceListener = (state: Readonly<ExperienceState>) => void;

export interface ExperienceStore {
    get(): Readonly<ExperienceState>;
    subscribe(listener: ExperienceListener): () => void;
    select(id: string | null | undefined): void;
    setSectionActive(active: boolean): void;
}

export function createExperienceStore(initial?: Partial<ExperienceState>): ExperienceStore {
    let state: ExperienceState = {
        selected: EXPERIENCE_ORDER[0],
        sectionActive: false,
        ...initial,
    };
    const listeners = new Set<ExperienceListener>();

    function update(patch: Partial<ExperienceState>): void {
        const next = { ...state, ...patch };
        const changed = (Object.keys(next) as Array<keyof ExperienceState>).some(key => next[key] !== state[key]);
        if (!changed) return;
        state = next;
        for (const listener of listeners) listener(state);
    }

    return {
        get: () => state,
        subscribe(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        select(id) {
            if (!isJobId(id)) return;
            update({ selected: id });
        },
        setSectionActive(active) {
            update({ sectionActive: active });
        },
    };
}

/** The store of the page: the list and the scene share it. */
export const experienceStore = createExperienceStore();
