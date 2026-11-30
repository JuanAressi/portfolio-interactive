// Where the camera stands to browse a project's site (T9): far enough that the monitor's screen fills
// `fill` of the viewport, on the axis that fills first. Pure functions, no three.js: the scene passes
// the screen's size and the camera's lens.

/** Degrees to radians. */
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * The distance from a flat screen, facing the camera, at which it covers `fill` of the viewport in
 * both directions (the larger of the two distances, so nothing leaves the window).
 * @param width screen width, world units
 * @param height screen height, world units
 * @param verticalFovDeg the camera's vertical field of view, degrees
 * @param aspect the viewport's width over its height
 * @param fill the share of the viewport the screen should cover, 0..1
 */
export function exploreDistance(
    width: number,
    height: number,
    verticalFovDeg: number,
    aspect: number,
    fill = 0.9
): number {
    const halfHeightPerDistance = Math.tan(rad(verticalFovDeg) / 2);
    const halfWidthPerDistance = halfHeightPerDistance * aspect;
    // At distance d the window shows 2·d·halfPerDistance across; the screen must take `fill` of it.
    const forWidth = width / (2 * fill * halfWidthPerDistance);
    const forHeight = height / (2 * fill * halfHeightPerDistance);
    return Math.max(forWidth, forHeight);
}

/** The ease used between the scroll view and the browsing view: in and out. */
export function easeInOut(t: number): number {
    const clamped = Math.min(Math.max(t, 0), 1);
    return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}
