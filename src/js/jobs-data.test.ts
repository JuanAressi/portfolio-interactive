import { describe, expect, it } from 'vitest';
import {
    EXPERIENCE_ORDER,
    getExperienceJobs,
    getJobPreview,
    isJobId,
} from './jobs-data.ts';

describe('Experience data', () => {
    it('lists the jobs in the order of EXPERIENCE_ORDER, in both languages', () => {
        for (const language of ['es', 'en'] as const) {
            const jobs = getExperienceJobs(language);
            expect(jobs.map(job => job.id)).toEqual([...EXPERIENCE_ORDER]);
        }
    });

    it('gives Persiscal the years it worked, not a present tense', () => {
        expect(getJobPreview('persiscal', 'es')?.years).toBe('Feb 2025 — Nov 2026');
        expect(getJobPreview('persiscal', 'en')?.years).toBe('Feb 2025 — Nov 2026');
    });

    it('has no present-tense years anywhere', () => {
        for (const language of ['es', 'en'] as const) {
            for (const job of getExperienceJobs(language)) {
                expect(job.years, `${job.id} (${language})`).not.toMatch(/Present|Actualidad|Actual/i);
            }
        }
    });

    it('recognises the job ids and rejects the rest', () => {
        expect(isJobId('secco')).toBe(true);
        expect(isJobId('work')).toBe(false);
        expect(isJobId(null)).toBe(false);
        expect(isJobId(undefined)).toBe(false);
    });
});
