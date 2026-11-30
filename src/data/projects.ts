// The client projects shown in the Work section and on their own pages (T9, T9b). One entry per
// project; the text is in both languages and the captures are the optimized copies of
// assets-src/projects (`npm run captures:generate`), imported here so they are in the bundle.
import vorynDesktopHero from '../assets/projects/voryn/desktop/hero.webp?url';
import vorynDesktopLong from '../assets/projects/voryn/desktop/long.webp?url';
import vorynMobileHero from '../assets/projects/voryn/mobile/hero.webp?url';
import vorynMobileLong from '../assets/projects/voryn/mobile/long.webp?url';
import sofigiorDesktopHero from '../assets/projects/sofigior/desktop/hero.webp?url';
import sofigiorDesktopLong from '../assets/projects/sofigior/desktop/long.webp?url';
import sofigiorMobileHero from '../assets/projects/sofigior/mobile/hero.webp?url';
import sofigiorMobileLong from '../assets/projects/sofigior/mobile/long.webp?url';

export type ProjectSlug = 'voryn' | 'sofigior';
export type ProjectLocale = 'es' | 'en';
export type ProjectStatus = 'in-development' | 'live';
export type CaptureViewport = 'desktop' | 'mobile';

/** A capture file with its natural size, so the scroll distance can be computed without loading it. */
export interface Capture {
    src: string;
    width: number;
    height: number;
}

export interface ProjectCaptures {
    /** The top of the site, one screen tall. Shown whole when the motion is reduced. */
    hero: Capture;
    /** The whole page, stitched; it scrolls inside the monitor. */
    long: Capture;
}

export interface Project {
    slug: ProjectSlug;
    name: string;
    year: string;
    status: ProjectStatus;
    /** The project's color on the monitor and in its card (hex). */
    color: string;
    url: string;
    /** Whether the live site can be shown in an iframe on the monitor (headers allow it). */
    embeddable: boolean;
    description: Record<ProjectLocale, string>;
    /** "Qué hice" / "What I did". */
    highlights: Record<ProjectLocale, string[]>;
    tags: Record<ProjectLocale, string[]>;
    captures: Record<CaptureViewport, ProjectCaptures>;
}

export const PROJECTS: readonly Project[] = [
    {
        slug: 'voryn',
        name: 'Voryn',
        // The year the sites carry in their footers (© 2026); the brief did not give the launch year.
        year: '2026',
        status: 'in-development',
        color: '#38bdf8',
        url: 'https://voryn.com.ar',
        // Its Content-Security-Policy allows framing only from Tiendanube's own domains.
        embeddable: false,
        description: {
            es: 'Landing y tienda para una aspiradora antiácaros.',
            en: 'Landing page and store for an anti-mite vacuum.',
        },
        highlights: {
            es: [
                'Rebranding con identidad visual propia',
                'Animaciones y transiciones guiadas por el scroll',
                'Tema de Tiendanube editado a medida',
            ],
            en: [
                'Rebranding with its own visual identity',
                'Animations and transitions driven by the scroll',
                'A Tiendanube theme edited to measure',
            ],
        },
        tags: {
            es: ['TIENDANUBE', 'EN DESARROLLO'],
            en: ['TIENDANUBE', 'IN DEVELOPMENT'],
        },
        captures: {
            desktop: {
                hero: { src: vorynDesktopHero, width: 1440, height: 900 },
                long: { src: vorynDesktopLong, width: 1040, height: 7292 },
            },
            mobile: {
                hero: { src: vorynMobileHero, width: 780, height: 1688 },
                long: { src: vorynMobileLong, width: 386, height: 11837 },
            },
        },
    },
    {
        slug: 'sofigior',
        name: 'SofiGior',
        year: '2026',
        status: 'live',
        color: '#fb7185',
        url: 'https://sofigior.com',
        // Its response has no X-Frame-Options or frame-ancestors, and its HTML does not break out of frames.
        embeddable: true,
        description: {
            es: 'Sitio para una DJ de melodic techno, pensado para bookings.',
            en: 'Website for a melodic techno DJ, built for bookings.',
        },
        highlights: {
            es: [
                'Hero con parallax en WebGL',
                'Rutas por idioma en español, inglés y portugués',
                'Formulario de booking con mail propio del dominio',
            ],
            en: [
                'WebGL parallax hero',
                'Language routes in Spanish, English and Portuguese',
                'Booking form sent from the domain’s own email',
            ],
        },
        tags: {
            es: ['ASTRO', 'WEBGL', 'ES / EN / PT'],
            en: ['ASTRO', 'WEBGL', 'ES / EN / PT'],
        },
        captures: {
            desktop: {
                hero: { src: sofigiorDesktopHero, width: 1440, height: 900 },
                long: { src: sofigiorDesktopLong, width: 884, height: 8202 },
            },
            mobile: {
                hero: { src: sofigiorMobileHero, width: 780, height: 1688 },
                long: { src: sofigiorMobileLong, width: 322, height: 11837 },
            },
        },
    },
];

export function isProjectSlug(value: string | undefined): value is ProjectSlug {
    return PROJECTS.some(project => project.slug === value);
}

export function getProject(slug: string): Project | undefined {
    return PROJECTS.find(project => project.slug === slug);
}

/** The project after this one, in the order of PROJECTS; the last one leads to the first. */
export function nextProject(slug: ProjectSlug): Project {
    const index = PROJECTS.findIndex(project => project.slug === slug);
    return PROJECTS[(index + 1) % PROJECTS.length];
}

/** The project's own page (T9b): `/trabajos/<slug>/` in Spanish, `/en/work/<slug>/` in English. */
export function projectPath(locale: ProjectLocale, slug: ProjectSlug): string {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    return locale === 'en' ? `${base}/en/work/${slug}/` : `${base}/trabajos/${slug}/`;
}
