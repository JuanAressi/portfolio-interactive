import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { loadBakedRoom } from './baked-room.ts';
import { setupBlueTint, createHemisphereLight, createSpotLights, createWindowLight } from './lighting.ts';
import { createMonitor } from './monitor.js';
import { sectionCameraPose } from './camera-poses.ts';
import { getSceneTier } from './scene-tier.ts';
import { createQualityController } from './quality.ts';
import { readRendererName } from './scene-boot.ts';
import { setRoomExposure } from './baked-room.ts';
import {
    MONITOR_GLOW_INTENSITY,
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

// Where a page tints the room with the color of what the monitor shows (T9).
export { setMonitorLight };

export function startScene(scroll) {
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

        setMonitorLight(MONITOR_WHITE, active ? MONITOR_GLOW_INTENSITY : 0, {
            duration: GLOW_FADE_MS,
        });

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

    function bindCompanyHoverPreview() {
        const workSection = document.getElementById('work');
        if (!workSection) return;

        workSection.querySelectorAll('.company-item[data-job-id]').forEach(item => {
            item.setAttribute('tabindex', '0');
            item.addEventListener('mouseenter', () => {
                showJobOnMonitor(item.getAttribute('data-job-id'));
            });
            item.addEventListener('focusin', () => {
                showJobOnMonitor(item.getAttribute('data-job-id'));
            });
        });

        workSection.addEventListener('mouseleave', () => {
            clearMonitorJob();
        });
        workSection.addEventListener('focusout', event => {
            const next = event.relatedTarget;
            if (next instanceof Node && workSection.contains(next)) return;
            clearMonitorJob();
        });
    }

    mountCss3dWorkCard();
    bindCompanyHoverPreview();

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
    let idleFrames = 0;
    const IDLE_SKIP_AFTER = 8;

    // The camera is still while a section is in view and travels only in the transition band
    // between two sections, tied to the scroll (camera-poses.ts). Reduced motion jumps instead.
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function updateCameraPosition(frame) {
        sectionCameraPose(
            frame.scrollY,
            frame.anchors,
            window.innerHeight,
            frame.native ? 'native' : 'desktop',
            reducedMotion.matches,
            camera.position,
            lookAtTarget
        );
        camera.lookAt(lookAtTarget);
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
        lastScrollFrame = { scrollY: frame.scrollY, settled: frame.settled, anchors: [...frame.anchors] };
        updateCameraPosition(frame);

        const isIdle = frame.settled;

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
            if (cssObject) {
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
