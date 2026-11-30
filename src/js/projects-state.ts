// What the Work section is doing: which project is selected, whether the section is the one in view,
// and whether the visitor is browsing the selected site on the monitor (T9). The page's cards and
// the scene both read it, and neither imports the other. No three.js here, so the page works before
// the scene arrives.
import { PROJECTS, getProject, type ProjectSlug } from '../data/projects.ts';

export interface ProjectsState {
    selected: ProjectSlug;
    /** The Work section is the one in view. The monitor shows the project only then. */
    sectionActive: boolean;
    /** The visitor is browsing the selected site (desktop, embeddable projects). */
    exploring: boolean;
}

export type ProjectsListener = (state: Readonly<ProjectsState>) => void;

export interface ProjectsStore {
    get(): Readonly<ProjectsState>;
    subscribe(listener: ProjectsListener): () => void;
    select(slug: ProjectSlug): void;
    setSectionActive(active: boolean): void;
    /** Starts browsing the selected site. Ignored unless the site can be embedded and is on the monitor. */
    explore(): void;
    /** Stops browsing: the camera goes back to the section's view. */
    exit(): void;
}

export function createProjectsStore(initial?: Partial<ProjectsState>): ProjectsStore {
    let state: ProjectsState = {
        selected: PROJECTS[0].slug,
        sectionActive: false,
        exploring: false,
        ...initial,
    };
    const listeners = new Set<ProjectsListener>();

    function update(patch: Partial<ProjectsState>): void {
        const next = { ...state, ...patch };
        const changed = (Object.keys(next) as Array<keyof ProjectsState>).some(key => next[key] !== state[key]);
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
        select(slug) {
            if (!getProject(slug)) return;
            // Another project is another site: browsing the previous one ends with the change.
            update({ selected: slug, exploring: false });
        },
        setSectionActive(active) {
            update({ sectionActive: active, exploring: active ? state.exploring : false });
        },
        explore() {
            const project = getProject(state.selected);
            if (!state.sectionActive || !project?.embeddable) return;
            update({ exploring: true });
        },
        exit() {
            update({ exploring: false });
        },
    };
}

/** The store of the page: the cards and the scene share it. */
export const projectsStore = createProjectsStore();
