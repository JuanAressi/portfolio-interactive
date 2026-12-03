import { startScene } from './scene.js';
import type { ScrollHandle } from './scroll.ts';
import { isProjectSlug } from '../data/projects.ts';
import { projectsStore } from './projects-state.ts';

// The share images are taken at a camera pose (camera-poses.ts): a scroll that rests on a section. The home's share image is the Contact pose; a project's (T9b) is the Work
// section's pose, with that project on the monitor.
const SECTION_SCROLL = [0, 1, 2, 3, 4];
const CONTACT_SCROLL_Y = 4;
const PROJECTS_SCROLL_Y = 1;
const ABOUT_SCROLL_Y = 3;

// The page's project, when it is a project's share image.
const slug = document.body.dataset.project;
const project = isProjectSlug(slug) ? slug : undefined;
if (project) {
    projectsStore.select(project);
    projectsStore.setSectionActive(true);
}
// The How page (T12b) frames the About pose: the cube on the books, the scroll at its rest position.
const pose = document.body.dataset.pose;
const shareScrollY = project ? PROJECTS_SCROLL_Y : pose === 'about' ? ABOUT_SCROLL_Y : CONTACT_SCROLL_Y;

// A scroll that never moves. `settled` lets the scene stop drawing once the picture is complete.
const stillScroll: ScrollHandle = {
    onSection() {},
    activeSection: () => (project ? 'projects' : shareScrollY === ABOUT_SCROLL_Y ? 'about' : 'contact'),
    onFrame(listener) {
        const tick = (time: number) => {
            listener({ scrollY: shareScrollY, anchors: SECTION_SCROLL, stops: SECTION_SCROLL, time, native: false, settled: true });
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    },
};

// A project's share image shows its capture, never the live site.
startScene(stillScroll, { screen: project ? 'capture' : 'site' });
