// The contrast of the page's text over what is really behind it. Shared by `npm run contrast:measure`
// (real GPU) and tests/contrast.spec.ts.
//
// For a state of the page, three screenshots: `behind`, with the text transparent (its shadow, if it
// has one, stays: it is part of what the glyph is read against); `bare`, the same without shadows (the
// scene alone); and `mask`, the text in magenta without shadows, which says where the glyphs are
// whatever their color. The figure is the WCAG ratio between the text's color and the worst pixel
// behind its glyphs.
import sharp from 'sharp';

export const MIN_RATIO = 4.5;

const channel = value => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export function contrastRatio(a, b) {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}

/** `color` (r, g, b, alpha 0..1) as it lands on `background`. */
export const composite = ([r, g, b, a], background) => [r, g, b].map((value, i) => value * a + background[i] * (1 - a));

/** A glyph pixel in the magenta capture: mostly covered by the letter, whatever is under it. */
export const isGlyph = (r, g, b) => r > 150 && b > 150 && g < 110;

/**
 * The worst ratio of a run of text. `rects` are its boxes in px, `color` its computed color; the
 * images are raw RGB(A) buffers of the same size. Null when no glyph of it can be seen.
 */
export function worstRatio({ rects, color }, behind, bare, mask) {
    let worst = null;
    let worstBare = null;
    let pixels = 0;
    for (const rect of rects) {
        const left = Math.max(Math.floor(rect.x), 0);
        const right = Math.min(Math.ceil(rect.x + rect.width), mask.width);
        const top = Math.max(Math.floor(rect.y), 0);
        const bottom = Math.min(Math.ceil(rect.y + rect.height), mask.height);
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
                const at = (y * mask.width + x) * mask.channels;
                if (!isGlyph(mask.data[at], mask.data[at + 1], mask.data[at + 2])) continue;
                pixels += 1;
                const under = [behind.data[at], behind.data[at + 1], behind.data[at + 2]];
                const scene = [bare.data[at], bare.data[at + 1], bare.data[at + 2]];
                const ratio = contrastRatio(composite(color, under), under);
                const bareRatio = contrastRatio(composite(color, scene), scene);
                if (worst === null || ratio < worst) worst = ratio;
                if (worstBare === null || bareRatio < worstBare) worstBare = bareRatio;
            }
        }
    }
    return worst === null ? null : { ratio: worst, bareRatio: worstBare, pixels };
}

/** The runs of text of `selector` that are in the viewport: their boxes and their color. */
function collectText(selector) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const rgba = css => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = css;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
    };

    const runs = [];
    for (const root of document.querySelectorAll(selector)) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const text = node.textContent.trim();
            const element = node.parentElement;
            if (!text || !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const rects = [...range.getClientRects()]
                .filter(r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)
                .map(r => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
            if (rects.length === 0) continue;
            runs.push({ text: text.slice(0, 48), rects, color: rgba(getComputedStyle(element).color) });
        }
    }
    return runs;
}

const HIDE = 'color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important;';
const CAPTURES = {
    behind: `{ ${HIDE} }`,
    bare: `{ ${HIDE} text-shadow: none !important; }`,
    mask: '{ color: #ff00ff !important; -webkit-text-fill-color: #ff00ff !important; text-decoration-color: transparent !important; text-shadow: none !important; }',
};

async function capture(page, selector, rules) {
    const within = selector
        .split(',')
        .flatMap(part => [part.trim(), `${part.trim()} *`])
        .join(', ');
    const style = await page.addStyleTag({ content: `${within} ${rules} *, *::before, *::after { transition: none !important; }` });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const png = await page.screenshot();
    await style.evaluate(element => element.remove());
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, channels: info.channels };
}

/**
 * The worst ratio of every run of text of `selector` as the page is now. The page must be still
 * (reduced motion, the camera settled) and at device scale factor 1.
 */
export async function measureContrast(page, selector) {
    const runs = await page.evaluate(collectText, selector);
    const behind = await capture(page, selector, CAPTURES.behind);
    const bare = await capture(page, selector, CAPTURES.bare);
    const mask = await capture(page, selector, CAPTURES.mask);
    return runs
        .map(run => {
            const result = worstRatio(run, behind, bare, mask);
            return result && { text: run.text, ...result };
        })
        .filter(Boolean);
}
