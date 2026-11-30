import { startScene } from './scene.js';
import type { ScrollHandle } from './scroll.ts';

// The share image is taken at the Contact section's camera (camera-poses.ts): a scroll past its
// anchor, with no band left to cross.
const SHARE_SCROLL_Y = 4;
const SHARE_ANCHORS = [0, 1, 2, 3, 4];

// A scroll that never moves. `settled` lets the scene stop drawing once the picture is complete.
const stillScroll: ScrollHandle = {
    onSection() {},
    activeSection: () => 'contact',
    onFrame(listener) {
        const tick = () => {
            listener({ scrollY: SHARE_SCROLL_Y, anchors: SHARE_ANCHORS, native: false, settled: true });
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    },
};

startScene(stillScroll);
