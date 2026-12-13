import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getMsUntilNextNepalMidnight, getNepalTodayDate } from '@/lib/nepal-date';

const MIDNIGHT_ROLLOVER_BUFFER_MS = 50;

/**
 * Tracks today's calendar date in Asia/Kathmandu and refreshes it on screen focus,
 * app foregrounding, and Nepal midnight rollover without polling.
 */
export function useNepalTodayDate(): string {
  const [todayNepal, setTodayNepal] = useState<string>(() => getNepalTodayDate());

  const refreshToday = useCallback(() => {
    const next = getNepalTodayDate();
    setTodayNepal((prev) => (prev === next ? prev : next));
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshToday();
    }, [refreshToday]),
  );

  useEffect(() => {
    const subscription = AppState?.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        refreshToday();
      }
    });
    return () => {
      subscription?.remove?.();
    };
  }, [refreshToday]);

  useEffect(() => {
    const delayMs = Math.max(
      MIDNIGHT_ROLLOVER_BUFFER_MS,
      getMsUntilNextNepalMidnight() + MIDNIGHT_ROLLOVER_BUFFER_MS,
    );
    const timer = setTimeout(() => {
      refreshToday();
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [todayNepal, refreshToday]);

  return todayNepal;
}
