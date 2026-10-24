import { useWindowDimensions } from 'react-native';
import type { ViewStyle } from 'react-native';

export const layout = {
  appMaxWidth: 920,
  wideMaxWidth: 880,
  contentMaxWidth: 760,
  formMaxWidth: 520,
  chatMaxWidth: 760,
  breakpoints: { tablet: 700, desktop: 1024 },
  gutter: 16,
  compactGutter: 12,
} as const;

export const screenColumn: ViewStyle = {
  width: '100%',
  maxWidth: layout.contentMaxWidth,
  alignSelf: 'center',
};

export const wideColumn: ViewStyle = {
  width: '100%',
  maxWidth: layout.wideMaxWidth,
  alignSelf: 'center',
};

export const formColumn: ViewStyle = {
  width: '100%',
  maxWidth: layout.formMaxWidth,
  alignSelf: 'center',
};

export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const isCompact = width < 360;
  const isTablet = width >= layout.breakpoints.tablet;
  const isDesktop = width >= layout.breakpoints.desktop;
  const columns = isDesktop ? 3 : isTablet ? 2 : 1;
  const gutter = isCompact ? layout.compactGutter : layout.gutter;
  return { width, height, isCompact, isTablet, isDesktop, columns, gutter };
}
