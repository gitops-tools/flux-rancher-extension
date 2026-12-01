import fs from 'fs';
import path from 'path';
import { pages } from '../product';

// The shell store imports its own YAML at load time, which jest cannot parse. Stub it.
jest.mock('@shell/assets/translations/en-us.yaml', () => ({}), { virtual: true });

// Loaded with requireActual rather than `import` so the package build's type check does not follow
// them: shell's store is TypeScript that imports YAML, and js-yaml ships no types.
const yaml = jest.requireActual<{ load(src: string): unknown }>('js-yaml');
const { getters: i18nGetters } = jest.requireActual<{ getters: unknown }>('@shell/store/i18n');

const translations = yaml.load(fs.readFileSync(path.join(__dirname, '../l10n/en-us.yaml'), 'utf8')) as Record<string, unknown>;

/** Flatten `{ a: { b: 'x' } }` to `['a.b', ...]`. */
const leaves = (obj: Record<string, unknown>, prefix = ''): string[] => Object.entries(obj).flatMap(([k, v]) => {
  return typeof v === 'object' && v !== null ? leaves(v as Record<string, unknown>, `${ prefix }${ k }.`) : [`${ prefix }${ k }`];
});

// The real shell getter, against our translations only.
type GetterFactory = (state: unknown, getters: unknown, rootState: unknown) => (key: string, args?: Record<string, unknown>) => unknown;

const t = (key: string, args?: Record<string, unknown>) => (i18nGetters as { t: GetterFactory }).t({
  selected: 'en-us', default: 'en-us', translations: { 'en-us': translations }
}, {}, {})(key, args);

describe('translations', () => {
  it('resolves every key through the shell getter', () => {
    const args = {
      version: 'v1', controllers: 'c', method: 'm', fingerprint: 'f'
    };
    const bad = leaves(translations).filter((key) => {
      try {
        return typeof t(key, args) !== 'string';
      } catch {
        return true;
      }
    });

    expect(bad).toStrictEqual([]);
  });

  it('defines a label for every table column', () => {
    const keys = pages.flatMap((p) => ('listConfig' in p ? p.listConfig?.localHeaders || [] : []))
      .map((h) => (h as { labelKey?: string }).labelKey)
      .filter((k) => k?.startsWith('flux.')) as string[];

    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((k) => typeof t(k) !== 'string')).toStrictEqual([]);
  });
});
