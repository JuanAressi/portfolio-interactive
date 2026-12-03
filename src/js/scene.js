import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { loadBakedRoom } from './baked-room.ts';
import { setupBlueTint, createHemisphereLight, createSpotLights, createWindowLight } from './lighting.ts';
import { createMonitor } from './monitor.js';
import { sectionCameraPose } from './camera-poses.ts';
import { createCameraDamper } from './camera-damping.ts';
import { getSceneTier } from './scene-tier.ts';
import { createQualityController } from './quality.ts';
import { readRendererName } from './scene-boot.ts';
import { setRoomExposure } from './baked-room.ts';
import {
    MONITOR_GLOW_INTENSITY,
    MONITOR_IDLE_INTENSITY,
    MONITOR_PROJECT_INTENSITY,
    MONITOR_WHITE,
    onMonitorLightChange,
    setMonitorLight,
} from './monitor-light.ts';
import {
    WORK_CARD_MONITOR_SIZE,
    createMonitorJobCard,
    applyMonitorJob,
    setMonitorJobIdle,
} from './work-card.ts';
import { getJobPreview, getLangCode, isDenseJobPreview } from './jobs-data.ts';
import { getProject } from '../data/projects.ts';
import { projectsStore } from './projects-state.ts';
import { experienceStore } from './experience-state.ts';
import { SCREEN_CARD, createProjectScreen, renderProjectScreen } from './project-screen.ts';
import { easeInOut, exploreDistance } from './project-explore.ts';
import { dictionaries } from '../i18n/index.ts';

// How long the Work section's changes take on the monitor and in the room (T9).
const PROJECT_LIGHT_MS = 400;
// Browsing a site: the camera travels to the screen in this time (none with reduced motion).
const EXPLORE_MS = 900;
// The share of the window the screen covers while browsing (T9).
const EXPLORE_FILL = 0.9;

// Where a page tints the room with the color of what the monitor shows (T9).
export { setMonitorLight };

// `screen`: 'capture' keeps the live site off the monitor (the share images show the capture, T9b).
export function startScene(scroll, { screen = 'site' } = {}) {
    // The scene is drawn in #canvas-container: the whole window on desktop, the top window on the
    // phone (T7). Its size is the container's, and a ResizeObserver follows it.
    const canvasContainer = document.getElementById('canvas-container');
    const viewSize = () => ({
        width: canvasContainer.clientWidth || window.innerWidth,
        height: canvasContainer.clientHeight || window.innerHeight,
    });
    const initialView = viewSize();

    // Scene configuration.
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
        75,
        initialView.width / initialView.height,
        0.1,
        1000
    );

    // Renderers: WebGL + CSS3D (job preview on the monitor).
    // The tier is read before the renderer: antialias is fixed when the renderer is created.
    const rendererName = readRendererName();
    let tier = getSceneTier(rendererName);
    const renderer = new THREE.WebGLRenderer({ antialias: tier.settings.antialias });
    // The pixel ratio follows the frame time within the tier's range (quality.ts).
    let quality = createQualityController(tier.settings);
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(initialView.width, initialView.height);
    // No real-time shadows: what is static is lit by its lightmaps.

    const cssRenderer = new CSS3DRenderer();
    cssRenderer.setSize(initialView.width, initialView.height);
    cssRenderer.domElement.id = 'css3d-root';

    // Both inside the container, so the window clips them; the CSS sets their place.
    canvasContainer.append(renderer.domElement, cssRenderer.domElement);

    // Camera.
    camera.position.set(0.52, 1.028, 1 - 2.17 - 0.256);
    camera.lookAt(1.62, 0.988, -2.43);
    camera.zoom = 1;

    // The bake exports the scene as it is made (static-source.js) instead of loading the result.
    const debugMode = new URLSearchParams(location.search).get('debug');
    const isBake = debugMode === 'bake';

    // Monitor.
    const monitor = createMonitor(1.12, 0.988, -2.43);
    monitor.scale.set(1.15, 1.15, 1.15);
    scene.add(monitor);

    let cssWorkCard = null;
    let cssObject = null;
    let cssProjectCard = null;
    let cssProjectObject = null;
    let activeJobId = null;

    // The loop stops drawing while idle, so anything that changes the picture without scroll or
    // mouse input has to ask for a render.
    let pendingRenderFrames = 0;

    function requestRender() {
        pendingRenderFrames = 2;
    }

    // Screen power-on glow: same 350ms window as the CSS3D card's opacity fade
    // (.monitor-job-card transition in styles.css), driven off the same show/clear hooks. The
    // light it gives the room is the monitor lightmap (monitor-light.ts), not a real light.
    const SCREEN_IDLE_COLOR = new THREE.Color(0x141414);
    const SCREEN_ACTIVE_COLOR = new THREE.Color(0xf5f5f0);
    const GLOW_FADE_MS = 350;
    let glowAnimFrame = null;

    function setScreenGlow(active) {
        const screen = monitor.userData.screen;
        if (!screen) return;

        if (glowAnimFrame !== null) cancelAnimationFrame(glowAnimFrame);

        const startColor = screen.material.color.clone();
        const targetColor = active ? SCREEN_ACTIVE_COLOR : SCREEN_IDLE_COLOR;
        const start = performance.now();

        syncMonitorLight(GLOW_FADE_MS);

        function tick(now) {
            const t = Math.min((now - start) / GLOW_FADE_MS, 1);
            screen.material.color.copy(startColor).lerp(targetColor, t);
            requestRender();
            if (t < 1) {
                glowAnimFrame = requestAnimationFrame(tick);
            } else {
                glowAnimFrame = null;
            }
        }
        glowAnimFrame = requestAnimationFrame(tick);
    }

    // The light the screen gives the room (T9): the project's color while the Work section is in view;
    // otherwise the job's glow when one is on the screen, or a low neutral light at rest (the screen saver).
    let lightKey = null;
    function syncMonitorLight(duration = PROJECT_LIGHT_MS) {
        const state = projectsStore.get();
        if (state.sectionActive) {
            setMonitorLight(getProject(state.selected).color, MONITOR_PROJECT_INTENSITY, { duration });
        } else {
            const intensity = activeJobId ? MONITOR_GLOW_INTENSITY : MONITOR_IDLE_INTENSITY;
            setMonitorLight(MONITOR_WHITE, intensity, { duration });
        }
    }

    // The light changes with the section and the selected project, not with the explore state.
    function updateLightFor(state) {
        const key = `${state.sectionActive}|${state.selected}`;
        if (key === lightKey) return;
        lightKey = key;
        syncMonitorLight();
    }

    // The Work section's screen (T9): the same place as the job card, shown in its place while the section
    // is in view. Both are CSS3D objects; only one is displayed.
    function mountProjectScreen() {
        const bezelGroup = monitor.userData.bezelGroup;
        const screen = monitor.userData.screen;
        const screenSize = bezelGroup?.userData.screenSize;
        if (!bezelGroup || !screen || !screenSize || cssProjectObject) return;

        cssProjectCard = createProjectScreen();
        cssProjectObject = new CSS3DObject(cssProjectCard);
        // The renderer shows or hides each object by its `visible` (it writes the element's display itself).
        cssProjectObject.visible = false;
        cssProjectObject.position.copy(screen.position);
        cssProjectObject.position.z -= 0.004;
        cssProjectObject.scale.set(screenSize.width / SCREEN_CARD.width, screenSize.height / SCREEN_CARD.height, 1);
        bezelGroup.add(cssProjectObject);
    }

    let showingProject = null;
    // Draws the Work section's screen for the store's state; cheap when nothing changed.
    function syncProjectScreen(native) {
        if (!cssProjectCard || !cssWorkCard) return;
        const state = projectsStore.get();
        if (state.sectionActive !== showingProject) {
            showingProject = state.sectionActive;
            cssProjectObject.visible = showingProject;
            cssObject.visible = !showingProject;
            requestRender();
        }
        if (!showingProject) return;

        const project = getProject(state.selected);
        renderProjectScreen(cssProjectCard, {
            project,
            layout: native ? 'native' : 'desktop',
            // The live site is for the desktop only: the phone shows the capture (T9).
            site: !native && project.embeddable && screen === 'site',
            exploring: state.exploring,
            reducedMotion: reducedMotion.matches,
            frameTitle: dictionaries[document.documentElement.lang === 'en' ? 'en' : 'es'].projects.siteFrame,
        });
    }

    function mountCss3dWorkCard() {
        const bezelGroup = monitor.userData.bezelGroup;
        const screen = monitor.userData.screen;
        const screenSize = bezelGroup?.userData.screenSize;
        if (!bezelGroup || !screen || !screenSize || cssObject) return;

        cssWorkCard = createMonitorJobCard();
        cssObject = new CSS3DObject(cssWorkCard);
        cssObject.position.copy(screen.position);
        // Nudge slightly into the chassis so CSS compositing doesn't read as above the glass.
        cssObject.position.z -= 0.004;
        cssObject.scale.set(
            screenSize.width / WORK_CARD_MONITOR_SIZE.width,
            screenSize.height / WORK_CARD_MONITOR_SIZE.height,
            1
        );
        bezelGroup.add(cssObject);
        requestRender();
    }

    // hover → dense gate → apply (or idle). Pending employers stay blank.
    function showJobOnMonitor(jobId) {
        if (!cssWorkCard || !jobId) return;
        const job = getJobPreview(jobId, getLangCode());
        if (!job || !isDenseJobPreview(job)) {
            clearMonitorJob();
            return;
        }
        activeJobId = jobId;
        applyMonitorJob(cssWorkCard, job);
        setScreenGlow(true);
        requestRender();
    }

    function clearMonitorJob() {
        if (!cssWorkCard) return;
        activeJobId = null;
        setMonitorJobIdle(cssWorkCard);
        setScreenGlow(false);
        requestRender();
    }

    // The Experience list (T10): the monitor shows the active job while the section is in view, and the
    // screen saver otherwise. The list's rows write the store; this only draws what it says.
    function syncMonitorJob() {
        const state = experienceStore.get();
        const want = state.sectionActive ? state.selected : null;
        if (want === activeJobId) return;
        if (want) showJobOnMonitor(want);
        else clearMonitorJob();
    }

    mountCss3dWorkCard();
    mountProjectScreen();
    experienceStore.subscribe(syncMonitorJob);
    syncMonitorJob();
    // The page's Work controls write to the store; the scene redraws from it (T9).
    projectsStore.subscribe(state => {
        updateLightFor(state);
        requestRender();
    });
    updateLightFor(projectsStore.get());
    syncMonitorLight(0);

    // The static scene: the baked room, or its source when the bake asks for it.
    let chair = null;
    let staticSource = null;

    // The chair is the one piece the mobile tier skips, so it can show up mid-session when the
    // viewport crosses the breakpoint. It stays in memory and is only hidden.
    function syncChair() {
        if (!chair) return;
        chair.visible = tier.chair;
        requestRender();
    }

    if (isBake) {
        import('./static-source.js').then(({ buildStaticSource }) => {
            staticSource = buildStaticSource({ scene, onChange: requestRender });
        });
    } else {
        setRoomExposure(tier.exposure);
        loadBakedRoom(tier.settings.lightmapSize)
            .then(room => {
                scene.add(room.group);
                chair = room.chair;
                syncChair();
            })
            .catch(error => {
                console.error('Error cargando el cuarto:', error);
            });
    }

    function updateTier() {
        tier = getSceneTier(rendererName);
        quality = createQualityController(tier.settings);
        renderer.setPixelRatio(quality.pixelRatio);
        setRoomExposure(tier.exposure);
        syncChair();
    }

    // Blue tint.
    const blueTint = setupBlueTint(renderer);
    scene.background = blueTint;

    // Hemisphere light.
    const hemiLight = createHemisphereLight();
    scene.add(hemiLight);

    // The lights are for the monitor, the one thing that is not baked (the bake takes them from
    // here too). None casts a shadow: the static scene has them in its lightmaps.
    const { spotLight, spotLight2, target, target2 } = createSpotLights({ shadows: false });
    scene.add(spotLight);
    scene.add(spotLight2);
    scene.add(target);
    scene.add(target2);
    scene.add(createWindowLight({ shadows: false }));

    // The light of the screen is its lightmap; the real one is only there for the bake to read.
    if (!isBake) monitor.userData.bezelGroup?.userData.glowLight?.removeFromParent();
    onMonitorLightChange(requestRender);

    const lookAtTarget = new THREE.Vector3();
    const poseTarget = { position: new THREE.Vector3(), lookAt: new THREE.Vector3() };
    const damper = createCameraDamper();
    let dampedLayout = null;
    let lastFrameAt = null;
    let idleFrames = 0;
    const IDLE_SKIP_AFTER = 8;

    // The camera follows the scroll from one section's pose to the next (camera-poses.ts) on a
    // damped spring (camera-damping.ts). Reduced motion jumps at each section instead.
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Browsing a project's site (T9): the camera leaves the scroll's view for the screen's, and comes
    // back when browsing ends. `blend` is 0 for the scroll's view and 1 for the screen's.
    const explore = {
        want: 0,
        blend: 0,
        from: 0,
        startedAt: 0,
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
    };

    // Where the browsing view stands: on the side the camera is on now, far enough for the screen to
    // cover EXPLORE_FILL of the window.
    function prepareExploreView() {
        const screen = monitor.userData.screen;
        const box = new THREE.Box3().setFromObject(screen, true);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const side = new THREE.Vector3().copy(camera.position).sub(center).normalize();
        const distance = exploreDistance(size.x, size.y, camera.fov, camera.aspect, EXPLORE_FILL);
        explore.lookAt.copy(center);
        explore.position.copy(center).addScaledVector(side, distance);
    }

    function updateExploreBlend() {
        const want = projectsStore.get().exploring ? 1 : 0;
        const now = performance.now();
        if (want !== explore.want) {
            if (want === 1) prepareExploreView();
            explore.want = want;
            explore.from = explore.blend;
            explore.startedAt = now;
        }
        const duration = reducedMotion.matches ? 0 : EXPLORE_MS;
        const t = duration === 0 ? 1 : (now - explore.startedAt) / duration;
        const previous = explore.blend;
        explore.blend = t >= 1 ? want : explore.from + (want - explore.from) * easeInOut(t);
        // A frame is drawn for every step of the travel, and for its last one.
        if (explore.blend !== previous) requestRender();
    }

    /** Moves the camera for this frame; returns true once it is on the pose the scroll asks for. */
    function updateCameraPosition(frame) {
        const layout = frame.native ? 'native' : 'desktop';
        sectionCameraPose(frame.scrollY, frame, layout, reducedMotion.matches, poseTarget.position, poseTarget.lookAt);

        const seconds = lastFrameAt === null ? 0 : (frame.time - lastFrameAt) / 1000;
        lastFrameAt = frame.time;
        let arrived = true;
        // No move to damp with reduced motion, nor from one layout's poses to the other's.
        if (reducedMotion.matches || layout !== dampedLayout) {
            damper.snap(poseTarget.position, poseTarget.lookAt);
            dampedLayout = layout;
        } else {
            arrived = damper.step(poseTarget.position, poseTarget.lookAt, seconds);
        }
        camera.position.copy(damper.position);
        lookAtTarget.copy(damper.lookAt);

        updateExploreBlend();
        if (explore.blend > 0) {
            camera.position.lerp(explore.position, explore.blend);
            lookAtTarget.lerp(explore.lookAt, explore.blend);
        }
        camera.lookAt(lookAtTarget);
        return arrived;
    }

    // Frame times of the rendered frames feed the quality controller. A gap longer than this is
    // not one frame after another: the loop was idle, or the tab was in the background.
    const MAX_FRAME_GAP_MS = 100;
    let lastRenderAt = null;

    function sampleFrame() {
        const now = performance.now();
        if (lastRenderAt !== null && now - lastRenderAt < MAX_FRAME_GAP_MS) {
            const next = quality.sample(now - lastRenderAt, now);
            if (next !== null) {
                renderer.setPixelRatio(next);
                requestRender();
            }
        }
        lastRenderAt = now;
    }

    // The last frame of the scroll, for the diagnostics (window.__perf.scroll()).
    let lastScrollFrame = null;
    scroll.onFrame(frame => {
        const arrived = updateCameraPosition(frame);
        // `settled` is the scroll's and the camera's: the picture no longer moves.
        lastScrollFrame = {
            scrollY: frame.scrollY,
            settled: frame.settled && arrived,
            anchors: [...frame.anchors],
            stops: [...frame.stops],
        };
        syncProjectScreen(frame.native);

        const isIdle = frame.settled && arrived && explore.blend === explore.want;

        if (isIdle) {
            idleFrames += 1;
        } else {
            idleFrames = 0;
        }

        const shouldRender =
            idleFrames < IDLE_SKIP_AFTER || pendingRenderFrames > 0 || Boolean(activeJobId);
        if (!shouldRender) {
            lastRenderAt = null;
        } else {
            sampleFrame();
            renderer.render(scene, camera);
            // The canvas starts hidden (global.css): the first frame is what fades it in, and it
            // takes the poster away with it.
            renderer.domElement.classList.add('is-rendered');
            canvasContainer.classList.add('is-rendered');
            if (cssObject || cssProjectObject) {
                cssRenderer.render(scene, camera);
            }
            if (pendingRenderFrames > 0) pendingRenderFrames -= 1;
        }
    });

    // Any change of the container's size: the window, the layout breakpoint, the phone rotating.
    new ResizeObserver(() => {
        const { width, height } = viewSize();
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        updateTier();
        renderer.setSize(width, height);
        cssRenderer.setSize(width, height);
        requestRender();
    }).observe(canvasContainer);

    // Diagnostics (window.__perf) and the bake's export only exist on request; a normal visit
    // never loads them.
    if (debugMode === 'perf') {
        import('./perf-debug.ts').then(({ installPerfDebug }) =>
            installPerfDebug({ renderer, scene, camera, parts: { monitor }, scrollFrame: () => lastScrollFrame })
        );
    }
    if (isBake) {
        import('./bake-export.ts').then(({ installBakeExport }) =>
            installBakeExport({ scene, camera, ready: () => staticSource?.loaded })
        );
    }
}
