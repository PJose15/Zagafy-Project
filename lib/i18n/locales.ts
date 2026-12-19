export type AppLocale = 'en' | 'es';

/** Shipped UI locales, in selector display order. */
export const LOCALES: AppLocale[] = ['en', 'es'];

export const DEFAULT_LOCALE: AppLocale = 'en';

/** Native-name labels for the App Language selector. */
export const LOCALE_LABELS: Record<AppLocale, string> = {
  en: 'English',
  es: 'Español',
};

/** Coerce an arbitrary stored value to a shipped locale (falls back to default). */
export function normalizeLocale(value: string | undefined | null): AppLocale {
  return value === 'es' ? 'es' : 'en';
}
