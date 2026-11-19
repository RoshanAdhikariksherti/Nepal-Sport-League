export function normalizeNepalMobile(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > 32 || !/^\+?[0-9]+(?:[ -][0-9]+)*$/.test(value)) return null;
  const compact = value.replace(/[ -]/g, '');
  if (/^9\d{9}$/.test(compact)) return `+977${compact}`;
  if (/^\+?9779\d{9}$/.test(compact)) return `+${compact.replace(/^\+/, '')}`;
  return null;
}
