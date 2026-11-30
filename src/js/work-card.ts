import type { JobPreview } from './jobs-data.ts';
import { getLangCode } from './jobs-data.ts';
import { createTechIconSvg, techTitlesLabel } from './tech-icons.ts';

// Aspect matches monitor glass aperture (~screenWidth / apertureHeight), not 16:9.
const CARD_WIDTH = 960;
const CARD_HEIGHT = 508;

const TECHS_LABEL: Record<'en' | 'es', string> = {
    en: 'Technologies used',
    es: 'Tecnologías utilizadas',
};

// The screen saver at rest (T8): rows of the line motif. Each row lights up for a moment, one after
// the other, every 4 s (global.css). Its colors are the section palette's gradients.
const SAVER_ROWS: Array<{ gradient: string; items: Array<'bar' | 'square' | 'dot'> }> = [
    { gradient: 'blue', items: ['bar', 'square', 'bar', 'dot'] },
    { gradient: 'green', items: ['dot', 'bar', 'square', 'bar'] },
    { gradient: 'orange', items: ['square', 'bar', 'dot'] },
    { gradient: 'pink', items: ['bar', 'dot', 'square', 'bar', 'dot'] },
    { gradient: 'blue', items: ['dot', 'square', 'bar'] },
    { gradient: 'green', items: ['bar', 'square', 'dot', 'bar'] },
];

function saverMarkup(): string {
    const rows = SAVER_ROWS.map(
        (row, index) =>
            `<div class="monitor-saver__row" style="--row: ${index}; --row-gradient: var(--gradient-${row.gradient});">` +
            row.items.map(kind => `<span class="monitor-saver__item monitor-saver__item--${kind}"></span>`).join('') +
            '</div>'
    );
    return `<div class="monitor-saver" aria-hidden="true">${rows.join('')}</div>`;
}

/**
 * Build a monitor preview DOM node (fixed 960×508 for CSS3D scale math).
 *
 * Zones: header → outcome → bullets → tech rail
 */
export function createMonitorJobCard(): HTMLElement {
    const root = document.createElement('article');
    root.className = 'monitor-job-card monitor-job-card--monitor';
    root.setAttribute('data-work-card', 'monitor');
    root.setAttribute('role', 'region');
    root.style.width = `${CARD_WIDTH}px`;
    root.style.height = `${CARD_HEIGHT}px`;
    root.style.pointerEvents = 'none';

    root.innerHTML = `
      <div class="monitor-job-card__header">
        <p class="monitor-job-card__company" data-work-field="company"></p>
        <h3 class="monitor-job-card__role" data-work-field="role"></h3>
        <p class="monitor-job-card__years" data-work-field="years"></p>
      </div>
      <p class="monitor-job-card__outcome" data-work-field="outcome"></p>
      <ul class="monitor-job-card__bullets" data-work-field="bullets"></ul>
      <div class="monitor-job-card__techs-section" data-work-field="techs-section">
        <p class="monitor-job-card__techs-label" data-work-field="techs-label"></p>
        <ul class="monitor-job-card__techs" data-work-field="techs"></ul>
      </div>
      ${saverMarkup()}
    `;

    setMonitorJobIdle(root);
    return root;
}

function fillBullets(list: HTMLUListElement, bullets: string[]): void {
    list.replaceChildren(
        ...bullets.map(text => {
            const li = document.createElement('li');
            li.textContent = text;
            return li;
        })
    );
}

function fillTechs(list: HTMLUListElement, techs: JobPreview['techs']): void {
    const nodes: HTMLLIElement[] = [];
    for (const slug of techs) {
        const svg = createTechIconSvg(slug);
        if (!svg) continue;
        const li = document.createElement('li');
        li.className = 'monitor-job-card__tech';
        li.appendChild(svg);
        nodes.push(li);
    }
    list.replaceChildren(...nodes);
    if (nodes.length > 0) {
        list.setAttribute('aria-label', techTitlesLabel(techs));
    } else {
        list.removeAttribute('aria-label');
    }
}

export function applyMonitorJob(root: HTMLElement, data: JobPreview): void {
    const company = root.querySelector('[data-work-field="company"]');
    const role = root.querySelector('[data-work-field="role"]');
    const years = root.querySelector('[data-work-field="years"]');
    const outcome = root.querySelector('[data-work-field="outcome"]');
    const bullets = root.querySelector<HTMLUListElement>('[data-work-field="bullets"]');
    const techsSection = root.querySelector('[data-work-field="techs-section"]');
    const techsLabel = root.querySelector('[data-work-field="techs-label"]');
    const techs = root.querySelector<HTMLUListElement>('[data-work-field="techs"]');

    if (company) company.textContent = data.company;
    if (role) role.textContent = data.role;
    if (years) years.textContent = data.years;
    if (outcome) outcome.textContent = data.outcome;
    if (bullets) fillBullets(bullets, data.bullets);
    if (techsLabel) techsLabel.textContent = TECHS_LABEL[getLangCode()];
    techsSection?.classList.toggle('monitor-job-card__techs-section--empty', data.techs.length === 0);
    if (techs) fillTechs(techs, data.techs);

    root.classList.toggle('monitor-job-card--empty-body', !data.outcome && data.bullets.length === 0);
    root.setAttribute('aria-label', `${data.company}: ${data.role}`);
    root.dataset.activeJob = data.id;
    root.style.opacity = '1';
    root.removeAttribute('data-idle');
}

export function setMonitorJobIdle(root: HTMLElement): void {
    const company = root.querySelector('[data-work-field="company"]');
    const role = root.querySelector('[data-work-field="role"]');
    const years = root.querySelector('[data-work-field="years"]');
    const outcome = root.querySelector('[data-work-field="outcome"]');
    const bullets = root.querySelector<HTMLUListElement>('[data-work-field="bullets"]');
    const techsSection = root.querySelector('[data-work-field="techs-section"]');
    const techsLabel = root.querySelector('[data-work-field="techs-label"]');
    const techs = root.querySelector<HTMLUListElement>('[data-work-field="techs"]');

    if (company) company.textContent = '';
    if (role) role.textContent = '';
    if (years) years.textContent = '';
    if (outcome) outcome.textContent = '';
    if (bullets) bullets.replaceChildren();
    if (techsLabel) techsLabel.textContent = '';
    techsSection?.classList.add('monitor-job-card__techs-section--empty');
    if (techs) {
        techs.replaceChildren();
        techs.removeAttribute('aria-label');
    }
    root.classList.remove('monitor-job-card--empty-body');
    root.removeAttribute('aria-label');
    delete root.dataset.activeJob;
    // At rest the screen shows its screen saver (T8), so the card stays visible.
    root.style.opacity = '1';
    root.setAttribute('data-idle', 'true');
}

export const WORK_CARD_MONITOR_SIZE = { width: CARD_WIDTH, height: CARD_HEIGHT };
