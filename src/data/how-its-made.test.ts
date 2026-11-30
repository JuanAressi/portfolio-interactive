import { describe, expect, it } from 'vitest';
import { HOW_TEXT } from './how-its-made.ts';

// The two languages say the same things with the same placeholders: a number filled in one language is
// filled in the other too (the page reads the measurements in both).
const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

function leaves(tree: unknown, prefix = ''): Array<[string, string]> {
    if (typeof tree === 'string') return [[prefix, tree]];
    if (Array.isArray(tree)) return tree.flatMap((item, index) => leaves(item, `${prefix}.${index}`));
    if (tree && typeof tree === 'object') {
        return Object.entries(tree).flatMap(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key));
    }
    return [];
}

describe('How it is made text', () => {
    it('has the same keys in Spanish and English', () => {
        const es = leaves(HOW_TEXT.es).map(([key]) => key).sort();
        const en = leaves(HOW_TEXT.en).map(([key]) => key).sort();
        expect(en).toEqual(es);
    });

    it('has text for every key, in both languages', () => {
        for (const locale of ['es', 'en'] as const) {
            for (const [key, value] of leaves(HOW_TEXT[locale])) {
                expect(value.trim(), `${locale}.${key}`).not.toBe('');
            }
        }
    });

    it('uses the same placeholders in both languages', () => {
        const es = new Map(leaves(HOW_TEXT.es));
        for (const [key, value] of leaves(HOW_TEXT.en)) {
            expect(placeholders(value), key).toEqual(placeholders(es.get(key) ?? ''));
        }
    });
});
