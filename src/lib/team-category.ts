export type TeamGenderCategory = 'men' | 'women' | 'coed';

export function formatCategoryTag(category: TeamGenderCategory, existingAbout?: string | null): string {
  const cleanAbout = (existingAbout || '')
    .replace(/\[Category:\s*(Men|Women|Co-ed)\]\s*/gi, '')
    .trim();

  const label = category === 'women' ? 'Women' : category === 'men' ? 'Men' : 'Co-ed';
  const prefix = `[Category: ${label}]`;
  return cleanAbout ? `${prefix} ${cleanAbout}` : prefix;
}

export function parseTeamGender(about?: string | null): TeamGenderCategory | null {
  if (!about) return null;
  if (/\[Category:\s*Women\]/i.test(about)) return 'women';
  if (/\[Category:\s*Men\]/i.test(about)) return 'men';
  if (/\[Category:\s*Co-ed\]/i.test(about)) return 'coed';
  return null;
}

export function getCategoryLabel(category: TeamGenderCategory | null): string {
  switch (category) {
    case 'women':
      return "Women's Team";
    case 'men':
      return "Men's Team";
    case 'coed':
      return 'Co-ed / Open';
    default:
      return 'Open Team';
  }
}

export function cleanTeamAbout(about?: string | null): string {
  if (!about) return '';
  return about.replace(/\[Category:\s*(Men|Women|Co-ed)\]\s*/gi, '').trim();
}
