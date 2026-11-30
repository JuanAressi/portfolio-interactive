export const es = {
    meta: {
        title: 'Juan Aressi — Desarrollador full stack',
        description:
            'Ingeniero en Sistemas y desarrollador full stack de Argentina. Diseño y desarrollo sitios y sistemas web con movimiento e interacción.',
        role: 'Desarrollador full stack',
    },
    hero: {
        role: 'INGENIERO EN SISTEMAS · DESARROLLADOR FULL STACK',
        pitch: 'Diseño y desarrollo sitios y sistemas web con movimiento e interacción.',
        work: 'Ver trabajos',
        contact: 'Hablemos',
        scroll: 'SCROLL',
    },
    projects: {
        title: 'Trabajos',
        list: 'Proyectos',
        whatIDid: 'Qué hice',
        explore: 'Explorar el sitio',
        back: 'Volver',
        escHint: 'Esc para volver',
        visit: 'Visitar el sitio',
        caseStudy: 'Ver caso',
        statusDevelopment: 'En desarrollo',
        statusLive: 'En línea',
        siteFrame: 'Sitio web del proyecto',
        captureOf: 'Captura de',
        backToWork: 'Todos los trabajos',
        next: 'Siguiente proyecto',
        fullSite: 'Sitio completo',
    },
    experience: {
        title: 'Experiencia',
    },
    about: {
        title: 'Sobre mí',
        text: 'Soy Juan, Ingeniero en Sistemas de Rosario, Argentina. Hace más de cinco años que desarrollo productos web de punta a punta: desde sistemas en Laravel y Next.js hasta sitios con movimiento y 3D como este. Me gusta que lo técnico no se note: que todo cargue rápido, se entienda y se disfrute. Trabajo en español e inglés.',
    },
    contact: {
        title: '¿Tenés un proyecto?',
        text: 'Contame qué tenés en mente: un sitio, un sistema a medida o una propuesta de trabajo.',
        email: 'Escribime',
        github: 'GitHub',
        linkedin: 'LinkedIn',
        cv: 'Descargar CV',
    },
    footer: {
        rights: '© 2026 Juan Aressi',
        cubrama: 'Cofundador de Cubrama',
        how: 'Cómo está hecho',
    },
    navbar: {
        home: 'Inicio',
        projects: 'Trabajos',
        experience: 'Experiencia',
        about: 'Sobre mí',
        contact: 'Contacto',
        translate: 'Traducir',
    },
    notFound: {
        title: 'Esta página no existe',
        home: 'Ir al inicio',
    },
};

/** Spanish is the default locale, so its shape is the one every language has to match. */
export type Dictionary = typeof es;
