import type { Language } from './i18n';

const NE: Record<string, string> = {
  beginner: 'सुरुवाती',
  intermediate: 'मध्यम',
  pro: 'पेशेवर',
  any: 'कुनै पनि',
};

/** Localized display label for a backend skill enum (beginner/intermediate/pro/any). */
export function skillLabel(skill: string | null | undefined, language: Language): string {
  if (!skill) return '';
  const cap = skill.charAt(0).toUpperCase() + skill.slice(1);
  return language === 'ne' ? (NE[skill.toLowerCase()] ?? cap) : cap;
}
