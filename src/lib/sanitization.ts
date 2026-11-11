/**
 * Security & Input Sanitization Library
 *
 * Provides deep sanitization beyond standard schema validation to prevent:
 * - Cross-Site Scripting (XSS) in rich text, messages, names, and bio
 * - JavaScript URI scheme attacks (javascript:, data:, vbscript:)
 * - Zero-width character attacks & Unicode homoglyph spoofing
 * - SQL wildcards / injection probes in client-side search filters
 * - Unprintable control characters
 */

// Characters used for homoglyph / invisible spoofing and RTL override exploits
const ZERO_WIDTH_AND_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\uFEFF\u202A-\u202E\u2066-\u2069]/g;

// HTML entities map
const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
  '`': '&#x60;',
};

/**
 * Escapes HTML control characters to prevent HTML/XSS injection.
 */
export function escapeHtml(input: string): string {
  if (!input) return '';
  return input.replace(/[&<>"'`/]/g, (char) => HTML_ENTITIES[char] || char);
}

/**
 * Strips script tags, HTML tags, and dangerous executable markup.
 */
export function stripHtml(input: string): string {
  if (!input) return '';
  return input
    // Remove script tags and their inner content
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    // Remove style tags and their inner content
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    // Remove remaining HTML tags
    .replace(/<\/?[a-z][a-z0-9]*\b[^>]*>/gi, '')
    // Remove inline event handlers (e.g. onload=, onclick=)
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
    // Remove standalone event attributes
    .replace(/on\w+\s*=\s*[^>\s]+/gi, '');
}

/**
 * Strips zero-width characters, unprintable control characters,
 * normalizes Unicode to NFC form, and collapses whitespace.
 */
export function sanitizeText(
  input: string,
  options: { stripMarkup?: boolean; escape?: boolean; maxLength?: number } = {},
): string {
  if (!input || typeof input !== 'string') return '';

  let sanitized = input;

  // 1. Strip zero-width & control characters
  sanitized = sanitized.replace(ZERO_WIDTH_AND_CONTROL_CHARS, '');

  // 2. Unicode normalization (canonical decomposition followed by canonical composition)
  try {
    sanitized = sanitized.normalize('NFC');
  } catch {
    // Older engines
  }

  // 3. Strip HTML markup if requested
  if (options.stripMarkup ?? true) {
    sanitized = stripHtml(sanitized);
  }

  // 4. Escape HTML entities if requested
  if (options.escape) {
    sanitized = escapeHtml(sanitized);
  }

  // 5. Trim and collapse excessive internal whitespace (keeps single spaces and single newlines)
  sanitized = sanitized
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // 6. Enforce max length if specified
  if (options.maxLength && sanitized.length > options.maxLength) {
    sanitized = sanitized.slice(0, options.maxLength);
  }

  return sanitized;
}

/**
 * Validates and sanitizes a URL, blocking dangerous schemes such as javascript:, data:, vbscript:.
 * Only allows http: and https: protocols.
 */
export function sanitizeUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    // Relative URLs or malformed
    if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('\\')) {
      return trimmed;
    }
    return null;
  }
}

/**
 * Normalizes phone numbers to standard E.164 or digits.
 * Removes all characters except leading '+' and digits.
 */
export function sanitizePhoneNumber(phone: string): string {
  if (!phone || typeof phone !== 'string') return '';
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Sanitizes search queries to prevent SQL LIKE wildcards (% and _) and statement delimiters (;).
 */
export function sanitizeSearchQuery(query: string): string {
  if (!query || typeof query !== 'string') return '';
  return query
    .replace(ZERO_WIDTH_AND_CONTROL_CHARS, '')
    .replace(/[%_;'"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

/**
 * Sanitizes usernames/slugs to lowercase alphanumeric, dashes, and underscores.
 */
export function sanitizeUsername(username: string): string {
  if (!username || typeof username !== 'string') return '';
  return username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 30);
}
