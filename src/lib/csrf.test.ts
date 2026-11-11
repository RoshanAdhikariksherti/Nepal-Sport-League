import { generateCsrfToken, getCsrfToken, rotateCsrfToken, getCsrfProtectionHeaders, verifyCsrfHeaders } from './csrf';

describe('CSRF Protection', () => {
  it('generates a valid hex token of at least 32 characters', () => {
    const token = generateCsrfToken();
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(/^[0-9a-f]+$/i.test(token)).toBe(true);
  });

  it('reuses the session token and rotates on demand', () => {
    const token1 = getCsrfToken();
    const token2 = getCsrfToken();
    expect(token1).toBe(token2);

    const rotated = rotateCsrfToken();
    expect(rotated).not.toBe(token1);
    expect(rotated.length).toBeGreaterThanOrEqual(32);
  });

  it('generates anti-forgery headers', () => {
    const headers = getCsrfProtectionHeaders();
    expect(headers['X-CSRF-Token']).toBeDefined();
    expect(headers['X-Requested-With']).toBe('XMLHttpRequest');
  });

  it('verifies valid and rejects invalid CSRF headers', () => {
    const validHeaders = {
      'x-csrf-token': 'a'.repeat(32),
      'x-requested-with': 'XMLHttpRequest',
    };
    expect(verifyCsrfHeaders(validHeaders)).toBe(true);

    const missingToken = {
      'x-requested-with': 'XMLHttpRequest',
    };
    expect(verifyCsrfHeaders(missingToken)).toBe(false);

    const missingRequestedWith = {
      'x-csrf-token': 'a'.repeat(32),
    };
    expect(verifyCsrfHeaders(missingRequestedWith)).toBe(false);

    const tooShortToken = {
      'x-csrf-token': 'short',
      'x-requested-with': 'XMLHttpRequest',
    };
    expect(verifyCsrfHeaders(tooShortToken)).toBe(false);
  });
});
