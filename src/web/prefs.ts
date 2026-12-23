import type { IncomingMessage } from 'node:http';
import type { Unit } from '../format.ts';

export type Prefs = {
  theme: 'system' | 'dark' | 'light';
  clock: 'locale' | '24' | '12';
  locale: string;
  unit: Unit;
};

export const THEMES: Prefs['theme'][] = ['system', 'dark', 'light'];
export const CLOCKS: Prefs['clock'][] = ['locale', '24', '12'];
export const UNITS: Unit[] = ['dhm', 'hm', 'm'];

export function oneOf<T extends string>(allowed: readonly T[], value: string | null | undefined): T | undefined {
  return allowed.find((a) => a === value);
}

/** Every value we store is plain ASCII, so nothing needs decoding. */
export function readCookies(req: IncomingMessage): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) out.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  return out;
}

function readLocale(header: string | undefined): string {
  const tag = header?.split(',')[0].split(';')[0].trim();
  try {
    return (tag && Intl.DateTimeFormat.supportedLocalesOf(tag)[0]) || 'en-US';
  } catch {
    return 'en-US';
  }
}

export function readPrefs(req: IncomingMessage, cookies = readCookies(req)): Prefs {
  return {
    theme: oneOf(THEMES, cookies.get('dhm_theme')) ?? 'system',
    clock: oneOf(CLOCKS, cookies.get('dhm_clock')) ?? 'locale',
    locale: readLocale(req.headers['accept-language']),
    unit: oneOf(UNITS, cookies.get('dhm_unit')) ?? 'dhm',
  };
}
