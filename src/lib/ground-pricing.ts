import { supabase } from '@/lib/supabase';

export type GroundOwnershipType = 'public' | 'private';

export interface GroundPricingFields {
  is_paid?: boolean | null;
  ownership_type?: GroundOwnershipType | string | null;
  hourly_rate_npr?: number | null;
}

export interface NormalizedGroundPricing {
  isPaid: boolean;
  ownershipType: GroundOwnershipType;
  hourlyRateNpr: number | null;
}

/**
 * Normalizes Free (public) vs Paid (private) ground pricing fields with safe defaults.
 */
export function normalizeGroundPricing(row?: GroundPricingFields | null): NormalizedGroundPricing {
  const rawOwnership = row?.ownership_type === 'private' ? 'private' : 'public';
  const isPaid = typeof row?.is_paid === 'boolean' ? row.is_paid : rawOwnership === 'private';
  const ownershipType: GroundOwnershipType = isPaid ? 'private' : rawOwnership;
  const rawRate = row?.hourly_rate_npr;
  const hourlyRateNpr =
    isPaid && typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate > 0
      ? Math.round(rawRate)
      : null;

  return { isPaid, ownershipType, hourlyRateNpr };
}

/**
 * Formats a concise badge label for Free vs Paid grounds.
 */
export function formatGroundPriceBadge(row?: GroundPricingFields | null): string {
  const { isPaid, hourlyRateNpr } = normalizeGroundPricing(row);
  if (!isPaid) return 'Free · Public';
  if (hourlyRateNpr) return `Paid · NPR ${hourlyRateNpr.toLocaleString()}/hr`;
  return 'Paid · Private';
}

/**
 * Formats a short pill label ('Free' or 'NPR 1,500/hr' / 'Paid').
 */
export function formatGroundPriceShort(row?: GroundPricingFields | null): string {
  const { isPaid, hourlyRateNpr } = normalizeGroundPricing(row);
  if (!isPaid) return 'Free';
  if (hourlyRateNpr) return `NPR ${hourlyRateNpr.toLocaleString()}/hr`;
  return 'Paid';
}

/**
 * Detects whether a Supabase/PostgREST error indicates missing pricing columns
 * (e.g., when the hosted DB has not yet applied the latest migration).
 */
export function isMissingPricingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = String((error as { code?: unknown }).code ?? '');
  const message = String((error as { message?: unknown }).message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    message.includes('is_paid') ||
    message.includes('ownership_type') ||
    message.includes('hourly_rate_npr')
  );
}

/**
 * Selects grounds with pricing columns, automatically falling back to base columns
 * if the remote database has not yet applied the pricing migration.
 */
export async function selectGroundsWithPricing<T extends object = GroundPricingFields & { id: string }>(options?: {
  id?: string;
  search?: string;
  limit?: number;
  orderByVerifiedAsc?: boolean;
}): Promise<T[]> {
  const buildQuery = (columns: string) => {
    let q = supabase.from('grounds').select(columns);
    if (options?.id) {
      q = q.eq('id', options.id);
    }
    if (options?.search) {
      const safe = options.search.replace(/[%_]/g, '');
      q = q.or(`name.ilike.%${safe}%,area_label.ilike.%${safe}%`);
    }
    if (typeof options?.orderByVerifiedAsc === 'boolean') {
      q = q.order('verified', { ascending: options.orderByVerifiedAsc });
    }
    q = q.order('name', { ascending: true });
    if (options?.limit) {
      q = q.limit(options.limit);
    }
    return q;
  };

  const fullColumns = 'id, name, area_label, lat, lng, verified, created_at, is_paid, ownership_type, hourly_rate_npr';
  const baseColumns = 'id, name, area_label, lat, lng, verified, created_at';

  const { data, error } = await buildQuery(fullColumns);
  if (!error) {
    return (data ?? []) as unknown as T[];
  }
  if (!isMissingPricingColumnError(error)) {
    throw error;
  }

  const fallback = await buildQuery(baseColumns);
  if (fallback.error) throw fallback.error;
  return (fallback.data ?? []) as unknown as T[];
}
