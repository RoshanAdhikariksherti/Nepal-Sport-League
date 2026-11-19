// Client-side validation is for UX only. The database re-validates everything.
import { z } from 'zod';
import { sanitizeText, sanitizePhoneNumber, sanitizeUrl } from './sanitization';

// reject control + bidi-override characters (same set the database rejects)
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩﻿]/;

export const cleanText = (min: number, max: number) =>
  z.string()
    .trim()
    .refine((v) => !BAD.test(v), 'Invalid characters')
    .transform((v) => sanitizeText(v, { stripMarkup: true, maxLength: max }))
    .refine((v) => v.length >= min && v.length <= max, `Length must be between ${min} and ${max} characters`);

export const optText = (max: number) => cleanText(0, max).optional().or(z.literal(''));

export const safeUrl = () =>
  z.string()
    .nullable()
    .optional()
    .refine((val) => !val || sanitizeUrl(val) !== null, 'Invalid or unsafe URL protocol');

export const safePhone = () =>
  z.string()
    .transform((v) => sanitizePhoneNumber(v))
    .pipe(
      z.string().min(8, 'Phone number too short').max(16, 'Phone number too long')
    );

export const createTeamSchema = z.object({
  name: cleanText(3, 40), sportId: z.number().int().positive(), homeArea: cleanText(2, 60),
  about: optText(280), teamSize: z.number().int().min(2).max(15),
});
export const challengeSchema = z.object({
  groundName: cleanText(2, 80), startsAt: z.date().min(new Date(Date.now() + 3600_000)),
  playersPerSide: z.number().int().min(2).max(22), skill: z.enum(['beginner', 'intermediate', 'pro']), notes: optText(200),
});
export const groundSchema = z.object({
  name: cleanText(2, 80), area: optText(60),
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
});
export const ratingSchema = z.object({
  skill: z.number().int().min(1).max(5), teamwork: z.number().int().min(1).max(5),
  punctuality: z.number().int().min(1).max(5), sportsmanship: z.number().int().min(1).max(5), comment: optText(280),
});
export const messageSchema = z.object({ body: cleanText(1, 2000) });
export const passwordSchema = z.string().min(10).max(72)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p), 'Use upper, lower case and a number');
