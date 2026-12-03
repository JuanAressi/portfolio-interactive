// The numbers and the chart of `npm run camera:measure`. Pure: samples in, figures out.

const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Degrees between two unit directions. */
function angle(a, b) {
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
}

function summary(series) {
    if (series.length === 0) return { max: 0, p95: 0, peakChange: 0 };
    const sorted = [...series].sort((a, b) => a - b);
    let peakChange = 0;
    for (let i = 1; i < series.length; i++) peakChange = Math.max(peakChange, Math.abs(series[i] - series[i - 1]));
    return { max: sorted[sorted.length - 1], p95: sorted[Math.ceil(sorted.length * 0.95) - 1], peakChange };
}

/** `frames`: one `{ time, position, direction }` per animation frame. Speeds are per frame. */
export function cameraStats(frames) {
    const linearSeries = [];
    const angularSeries = [];
    const frameMs = [];
    for (let i = 1; i < frames.length; i++) {
        linearSeries.push(length(frames[i].position, frames[i - 1].position));
        angularSeries.push(angle(frames[i].direction, frames[i - 1].direction));
        frameMs.push(frames[i].time - frames[i - 1].time);
    }
    return {
        frames: linearSeries.length,
        frameMs: summary(frameMs),
        linear: { ...summary(linearSeries), series: linearSeries.map(value => Number(value.toFixed(6))) },
        angular: { ...summary(angularSeries), series: angularSeries.map(value => Number(value.toFixed(5))) },
    };
}

const WIDTH = 520;
const HEIGHT = 120;
const PAD = 28;

function panel(x, y, label, before, after) {
    const top = Math.max(...before, ...after, 1e-9);
    const count = Math.max(before.length, after.length, 2);
    const path = series =>
        series
            .map((value, i) => `${i === 0 ? 'M' : 'L'}${(x + (i / (count - 1)) * WIDTH).toFixed(1)} ${(y + HEIGHT - (value / top) * HEIGHT).toFixed(1)}`)
            .join(' ');
    return [
        `<text x="${x}" y="${y - 8}" fill="#cbd5e1" font-size="12">${label} (max ${top.toPrecision(3)})</text>`,
        `<rect x="${x}" y="${y}" width="${WIDTH}" height="${HEIGHT}" fill="none" stroke="#334155"/>`,
        `<path d="${path(before)}" fill="none" stroke="#fb7185" stroke-width="1.2"/>`,
        `<path d="${path(after)}" fill="none" stroke="#38bdf8" stroke-width="1.6"/>`,
    ].join('');
}

/** One row per scenario: linear and angular speed per frame, before (rose) and after (blue). */
export function speedChartSvg(charts) {
    const rowHeight = HEIGHT + 64;
    const width = WIDTH * 2 + PAD * 3;
    const height = charts.length * rowHeight + 40;
    const rows = charts.map((chart, index) => {
        const y = 40 + index * rowHeight;
        return [
            `<text x="${PAD}" y="${y + 8}" fill="#f1f5f9" font-size="14" font-weight="700">${chart.title.replace('→', 'to')}</text>`,
            panel(PAD, y + 34, 'linear, units/frame', chart.before.linear.series, chart.after.linear.series),
            panel(PAD * 2 + WIDTH, y + 34, 'angular, °/frame', chart.before.angular.series, chart.after.angular.series),
        ].join('');
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="sans-serif"><rect width="100%" height="100%" fill="#070b10"/><text x="${PAD}" y="22" fill="#fb7185" font-size="13">before</text><text x="${PAD + 60}" y="22" fill="#38bdf8" font-size="13">after</text>${rows.join('')}</svg>`;
}
