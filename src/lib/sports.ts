import { friendlyError } from '@/lib/errors';
import { useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export type Sport = {
  id: number;
  slug: string;
  name: string;
  min_team_size: number;
  max_team_size: number;
  default_team_size: number;
};

let cachedSports: Sport[] | null = null;
let pendingRequest: Promise<Sport[]> | null = null;

export async function loadSports(refresh = false): Promise<Sport[]> {
  if (!isSupabaseConfigured) return [];
  if (refresh) cachedSports = null;
  if (cachedSports) return cachedSports;
  if (pendingRequest) return pendingRequest;

  pendingRequest = (async () => {
    const { data, error } = await supabase
      .from('sports')
      .select('id, slug, name, min_team_size, max_team_size, default_team_size')
      .order('name');
    if (error) throw error;
    cachedSports = (data ?? []) as Sport[];
    return cachedSports;
  })().finally(() => { pendingRequest = null; });

  return pendingRequest;
}

export function sportName(sports: Sport[], id: number): string {
  return sports.find((sport) => sport.id === id)?.name ?? 'Unknown sport';
}

export function useSports() {
  const [sports, setSports] = useState<Sport[]>(cachedSports ?? []);
  const [isLoading, setIsLoading] = useState(!cachedSports && isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadSports().then((catalog) => {
      if (active) setSports(catalog);
    }).catch((cause: unknown) => {
      if (active) setError(friendlyError(cause));
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, []);

  return { sports, isLoading, error };
}
