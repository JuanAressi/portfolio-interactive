// Runs the browser suite on Firefox and WebKit too (T-QA). The projects exist only when CROSS_BROWSER is set
// (playwright.config.ts), so the default run and CI stay on Chromium. Set through the environment of this
// process, so it works the same on Windows and on Linux, and reaches the workers.
import { spawn } from 'node:child_process';

const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, CROSS_BROWSER: '1' },
});
child.on('exit', code => process.exit(code ?? 1));
