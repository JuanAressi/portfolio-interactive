// The technical signature: one line in the browser console on load, with the name and the link to the
// page that tells how the site is made (T11). It is console.info, so the tests' console check (errors and
// warnings) never sees it, and no emoji.
export const SIGNATURE_PREFIX = 'Juan Aressi ·';

/** The text of the signature for a page language, and the path of its "how it's made" page. */
export function signatureLine(language: string): { message: string; path: string } {
    if (language === 'en') {
        return {
            message: `${SIGNATURE_PREFIX} Systems Engineer. This site is built with Astro, Three.js and Cloudflare Workers. How it's made:`,
            path: '/en/how-its-made/',
        };
    }
    return {
        message: `${SIGNATURE_PREFIX} Ingeniero en Sistemas. Este sitio está hecho con Astro, Three.js y Cloudflare Workers. Cómo está hecho:`,
        path: '/como-esta-hecho/',
    };
}

/** Writes the signature to the console (once per page load). */
export function logSignature(language: string, origin: string, basePath: string): void {
    const { message, path } = signatureLine(language);
    const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
    console.info(message, `${origin}${base}${path.replace(/^\//, '')}`);
}
