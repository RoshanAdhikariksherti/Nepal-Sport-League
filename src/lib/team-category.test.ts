import {
  formatCategoryTag,
  parseTeamGender,
  getCategoryLabel,
  cleanTeamAbout,
} from './team-category';

describe('team-category helpers', () => {
  it('formats category tags with and without about text', () => {
    expect(formatCategoryTag('women')).toBe('[Category: Women]');
    expect(formatCategoryTag('men', 'Local football club')).toBe('[Category: Men] Local football club');
    expect(formatCategoryTag('coed', '[Category: Men] Overwriting existing')).toBe('[Category: Co-ed] Overwriting existing');
  });

  it('parses team gender category correctly', () => {
    expect(parseTeamGender('[Category: Women] Premier squad')).toBe('women');
    expect(parseTeamGender('[Category: Men] Veterans')).toBe('men');
    expect(parseTeamGender('[Category: Co-ed] Weekend games')).toBe('coed');
    expect(parseTeamGender('No category mentioned')).toBeNull();
    expect(parseTeamGender(null)).toBeNull();
  });

  it('cleans team about text from category prefixes', () => {
    expect(cleanTeamAbout('[Category: Women] Hello world')).toBe('Hello world');
    expect(cleanTeamAbout('Just a regular bio')).toBe('Just a regular bio');
    expect(cleanTeamAbout(null)).toBe('');
  });

  it('provides user-friendly labels', () => {
    expect(getCategoryLabel('women')).toBe("Women's Team");
    expect(getCategoryLabel('men')).toBe("Men's Team");
    expect(getCategoryLabel('coed')).toBe('Co-ed / Open');
    expect(getCategoryLabel(null)).toBe('Open Team');
  });
});
