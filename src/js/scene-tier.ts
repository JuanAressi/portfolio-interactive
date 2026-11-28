import { isNativeLayout } from './scroll.ts';

export interface SceneTier {
    pixelRatio: number;
    chair: boolean;
    /** Side of the lightmaps the room is drawn with. */
    lightmapSize: 1024 | 2048;
}

const MAX_PIXEL_RATIO = 1.5;

export function getSceneTier(): SceneTier {
    if (isNativeLayout()) {
        return { pixelRatio: 1, chair: false, lightmapSize: 1024 };
    }
    return {
        pixelRatio: Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO),
        chair: true,
        lightmapSize: 2048,
    };
}
