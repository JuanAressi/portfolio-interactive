import { afterFirstPaint, supportsWebGL2, wantsSaveData } from './scene-boot.ts';
import { initProjects } from './projects-dom.ts';
import { initExperience } from './experience-dom.ts';
import { initScroll } from './scroll.ts';
import { playEntranceGlitch } from './text-glitch.ts';

const scroll = initScroll();
initProjects(scroll);
initExperience(scroll);
playEntranceGlitch();

afterFirstPaint(() => {
    // Without WebGL or with Save-Data the poster stays and the scene is never downloaded.
    if (wantsSaveData() || !supportsWebGL2()) return;

    import('./scene.js')
        .then(({ startScene }) => startScene(scroll))
        .catch(error => {
            console.error('Error cargando la escena:', error);
        });
});
