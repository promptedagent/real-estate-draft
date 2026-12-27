import type { Lang, Localized, Money } from '../config/types.ts';
import { useApp } from '../state/store.ts';
import { copy, type Copy } from './copy.ts';

export const LOCALE: Record<Lang, string> = { en: 'en-GB', tr: 'tr-TR' };

export interface Texts {
  lang: Lang;
  t: Copy;
  /** Picks the current language out of a config text. */
  say: (text: Localized) => string;
  area: (squareMetres: number) => string;
  money: (value: Money) => string;
}

export function textsFor(lang: Lang): Texts {
  const locale = LOCALE[lang];
  return {
    lang,
    t: copy[lang],
    say: (text) => text[lang],
    area: (value) => `${new Intl.NumberFormat(locale).format(value)} m²`,
    money: ({ amount, currency }) => new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0, currencyDisplay: 'narrowSymbol' }).format(amount),
  };
}

export const useTexts = (): Texts => textsFor(useApp((s) => s.lang));
