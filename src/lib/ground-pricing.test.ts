import {
  formatGroundPriceBadge,
  formatGroundPriceShort,
  isMissingPricingColumnError,
  normalizeGroundPricing,
} from './ground-pricing';

describe('ground-pricing', () => {
  describe('normalizeGroundPricing', () => {
    it('defaults missing values to free public ground', () => {
      expect(normalizeGroundPricing(undefined)).toEqual({
        isPaid: false,
        ownershipType: 'public',
        hourlyRateNpr: null,
      });
    });

    it('treats private ownership as paid even if is_paid is omitted', () => {
      expect(normalizeGroundPricing({ ownership_type: 'private', hourly_rate_npr: 1500 })).toEqual({
        isPaid: true,
        ownershipType: 'private',
        hourlyRateNpr: 1500,
      });
    });

    it('drops hourly rate when ground is free', () => {
      expect(normalizeGroundPricing({ is_paid: false, ownership_type: 'public', hourly_rate_npr: 1200 })).toEqual({
        isPaid: false,
        ownershipType: 'public',
        hourlyRateNpr: null,
      });
    });
  });

  describe('formatGroundPriceBadge and formatGroundPriceShort', () => {
    it('formats free public ground labels', () => {
      expect(formatGroundPriceBadge({ is_paid: false })).toBe('Free · Public');
      expect(formatGroundPriceShort({ is_paid: false })).toBe('Free');
    });

    it('formats paid ground labels with and without hourly rate', () => {
      expect(formatGroundPriceBadge({ is_paid: true, hourly_rate_npr: 2000 })).toBe('Paid · NPR 2,000/hr');
      expect(formatGroundPriceShort({ is_paid: true, hourly_rate_npr: 2000 })).toBe('NPR 2,000/hr');
      expect(formatGroundPriceBadge({ is_paid: true })).toBe('Paid · Private');
      expect(formatGroundPriceShort({ is_paid: true })).toBe('Paid');
    });
  });

  describe('isMissingPricingColumnError', () => {
    it('detects Postgres and PostgREST missing column errors', () => {
      expect(isMissingPricingColumnError({ code: '42703', message: 'column is_paid does not exist' })).toBe(true);
      expect(isMissingPricingColumnError({ code: 'PGRST204', message: 'Could not find hourly_rate_npr' })).toBe(true);
      expect(isMissingPricingColumnError({ code: '42501', message: 'permission denied' })).toBe(false);
    });
  });
});
