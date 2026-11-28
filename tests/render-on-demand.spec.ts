import { expect, test, type Page, type Route } from '@playwright/test';

// What the room is made of: the model and its two lightmaps. It is drawn once they are all in.
const PIECES = ['**/room.*.glb', '**/room-base-*.webp', '**/room-monitor-*.webp'];
const IDLE_WINDOW_MS = 500;

// Keeps the WebGL calls but not their cost (a software frame takes seconds), and exposes how many
// draw calls the last rendered frame made. Each loaded mesh adds calls to that frame.
async function countDrawCalls(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const stats = { frame: 0, lastFrame: 0, total: 0 };
        Object.assign(window, { drawStats: stats });

        const countCall = () => {
            stats.frame += 1;
            stats.total += 1;
        };
        for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
            context.prototype.drawArrays = countCall;
            context.prototype.drawElements = countCall;
        }

        const closeFrame = () => {
            if (stats.frame > 0) stats.lastFrame = stats.frame;
            stats.frame = 0;
            requestAnimationFrame(closeFrame);
        };
        requestAnimationFrame(closeFrame);
    });
}

type DrawStats = { lastFrame: number; total: number };

function readDrawStats(page: Page): Promise<DrawStats> {
    return page.evaluate(() => {
        const { lastFrame, total } = (window as unknown as { drawStats: DrawStats }).drawStats;
        return { lastFrame, total };
    });
}

async function waitForIdleLoop(page: Page): Promise<DrawStats> {
    let previous = await readDrawStats(page);
    await expect(async () => {
        await page.waitForTimeout(IDLE_WINDOW_MS);
        const current = await readDrawStats(page);
        const isIdle = current.total === previous.total && current.total > 0;
        previous = current;
        expect(isIdle).toBe(true);
    }).toPass();
    return previous;
}

test('a room that loads while the loop is idle ends up rendered without any input', async ({
    page,
}) => {
    const heldRoutes = new Map<string, Route>();
    for (const piece of PIECES) await page.route(piece, route => heldRoutes.set(piece, route));

    await countDrawCalls(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expect.poll(() => heldRoutes.size).toBe(PIECES.length);

    const idle = await waitForIdleLoop(page);

    for (const piece of PIECES) await heldRoutes.get(piece)!.continue();

    await expect
        .poll(async () => (await readDrawStats(page)).lastFrame, 'the room was not drawn')
        .toBeGreaterThan(idle.lastFrame);
    await waitForIdleLoop(page);
});
