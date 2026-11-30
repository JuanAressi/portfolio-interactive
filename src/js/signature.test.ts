import { describe, expect, it, vi } from 'vitest';
import { SIGNATURE_PREFIX, logSignature, signatureLine } from './signature.ts';

describe('console signature', () => {
    it('names the author and links to the how-it-is-made page in each language', () => {
        expect(signatureLine('es').path).toBe('/como-esta-hecho/');
        expect(signatureLine('en').path).toBe('/en/how-its-made/');
        expect(signatureLine('es').message.startsWith(SIGNATURE_PREFIX)).toBe(true);
        expect(signatureLine('en').message.startsWith(SIGNATURE_PREFIX)).toBe(true);
    });

    it('has no emoji in either language', () => {
        for (const language of ['es', 'en']) {
            expect(signatureLine(language).message).not.toMatch(/\p{Extended_Pictographic}/u);
        }
    });

    it('writes one console.info with the absolute link, not a warning or an error', () => {
        const info = vi.spyOn(console, 'info').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});

        logSignature('en', 'https://example.com', '/');

        expect(info).toHaveBeenCalledTimes(1);
        expect(info.mock.calls[0][1]).toBe('https://example.com/en/how-its-made/');
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        vi.restoreAllMocks();
    });
});
