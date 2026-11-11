import {
  escapeHtml,
  stripHtml,
  sanitizeText,
  sanitizeUrl,
  sanitizePhoneNumber,
  sanitizeSearchQuery,
  sanitizeUsername,
} from './sanitization';

describe('Sanitization Utilities', () => {
  describe('stripHtml and escapeHtml', () => {
    it('strips script tags and inner malicious content', () => {
      const malicious = 'Hello <script>alert("hacked")</script> World!';
      expect(stripHtml(malicious)).toBe('Hello  World!');
    });

    it('strips inline javascript event handlers', () => {
      const evil = '<img src="x" onerror="alert(1)">';
      expect(stripHtml(evil)).toBe('');
    });

    it('escapes html entities correctly', () => {
      expect(escapeHtml('<script>"hello" & \'bye\'</script>')).toBe(
        '&lt;script&gt;&quot;hello&quot; &amp; &#x27;bye&#x27;&lt;&#x2F;script&gt;',
      );
    });
  });

  describe('sanitizeText', () => {
    it('strips zero-width and invisible control characters', () => {
      const spoofed = 'Nepal\u200B\u200CSports\uFEFF';
      expect(sanitizeText(spoofed)).toBe('NepalSports');
    });

    it('removes HTML and trims excess whitespace', () => {
      const input = '   <b>Great</b>   match   tonight!   ';
      expect(sanitizeText(input)).toBe('Great match tonight!');
    });

    it('truncates to max length if provided', () => {
      const longText = 'a'.repeat(50);
      expect(sanitizeText(longText, { maxLength: 10 })).toBe('a'.repeat(10));
    });
  });

  describe('sanitizeUrl', () => {
    it('allows valid http and https urls', () => {
      expect(sanitizeUrl('https://nepalsportleague.com/logo.png')).toBe('https://nepalsportleague.com/logo.png');
      expect(sanitizeUrl('http://localhost:3000')).toBe('http://localhost:3000/');
    });

    it('blocks dangerous javascript:, data:, and vbscript: URIs', () => {
      expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeUrl('vbscript:msgbox("test")')).toBeNull();
    });

    it('allows safe relative paths', () => {
      expect(sanitizeUrl('/assets/avatar.png')).toBe('/assets/avatar.png');
      expect(sanitizeUrl('//evil.com')).toBeNull();
    });
  });

  describe('sanitizePhoneNumber', () => {
    it('preserves leading plus and removes punctuation/spaces', () => {
      expect(sanitizePhoneNumber('+977 (984) 123-4567')).toBe('+9779841234567');
      expect(sanitizePhoneNumber('9841 234 567')).toBe('9841234567');
    });
  });

  describe('sanitizeSearchQuery', () => {
    it('removes SQL wildcards and control characters', () => {
      expect(sanitizeSearchQuery("Kathmandu%'; DROP TABLE teams;--")).toBe('Kathmandu DROP TABLE teams--');
    });
  });

  describe('sanitizeUsername', () => {
    it('cleans usernames to safe characters', () => {
      expect(sanitizeUsername('Captain_Bikram-07!')).toBe('captain_bikram-07');
    });
  });
});
