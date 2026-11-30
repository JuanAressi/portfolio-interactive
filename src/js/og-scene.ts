import { startScene } from './scene.js';
import type { ScrollHandle } from './scroll.ts';
import { isProjectSlug } from '../data/projects.ts';
import { projectsStore } from './projects-state.ts';

// The share images are taken at a camera pose (camera-poses.ts): a scroll at the anchor of a section, with
// no band left to cross. The home's share image is the Contact pose; a project's (T9b) is the Work
// section's pose, with that project on the monitor.
const ANCHORS = [0, 1, 2, 3, 4];
const CONTACT_SCROLL_Y = 4;
const PROJECTS_SCROLL_Y = 1;

// The page's project, when it is a project's share image.
const slug = document.body.dataset.project;
const project = isProjectSlug(slug) ? slug : undefined;
if (project) {
    projectsStore.select(project);
    projectsStore.setSectionActive(true);
}
const shareScrollY = project ? PROJECTS_SCROLL_Y : CONTACT_SCROLL_Y;

// A scroll that never moves. `settled` lets the scene stop drawing once the picture is complete.
const stillScroll: ScrollHandle = {
    onSection() {},
    activeSection: () => (project ? 'projects' : 'contact'),
    onFrame(listener) {
        const tick = () => {
            listener({ scrollY: shareScrollY, anchors: ANCHORS, native: false, settled: true });
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    },
};

// A project's share image shows its capture, never the live site.
startScene(stillScroll, { screen: project ? 'capture' : 'site' });
