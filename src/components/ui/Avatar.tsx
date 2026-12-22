import { Image } from 'expo-image';
import { forwardRef, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@/theme/theme-context';

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

type AvatarProps = {
  name: string;
  size?: AvatarSize;
  imageUrl?: string | null;
  sport?: boolean;
  style?: StyleProp<ViewStyle>;
};

const SIZE_MAP: Record<AvatarSize, { w: number; h: number; font: number; radius: number }> = {
  sm: { w: 30, h: 30, font: 10.5, radius: 6 },
  md: { w: 40, h: 40, font: 13, radius: 9 },
  lg: { w: 56, h: 56, font: 18, radius: 12 },
  xl: { w: 84, h: 84, font: 27, radius: 16 },
};

/**
 * Avatar with initials fallback, matching the demo's `.avatar`. Supports an
 * optional image URL; if missing or failed, renders initials on a gradient.
 */
export const Avatar = forwardRef<View, AvatarProps>(function Avatar(
  { name, size = 'md', imageUrl, sport, style },
  ref,
) {
  const { colors } = useTheme();
  const token = SIZE_MAP[size];

  const initials = useMemo(() => {
    const parts = String(name || '?').trim().split(/\s+/);
    return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');
  }, [name]);

  // Mirror CachedImage's onError fallback: a broken URI shows the initials tile
  // instead of a blank square. Keyed by uri so a new image resets the error.
  const [errorUri, setErrorUri] = useState<string | null>(null);
  const hasError = errorUri != null && errorUri === imageUrl;

  if (imageUrl && !hasError) {
    return (
      <Image
        ref={ref as any}
        source={{ uri: imageUrl }}
        style={[
          styles.image,
          { width: token.w, height: token.h, borderRadius: token.radius },
          style,
        ]}
        contentFit="cover"
        // Signed URLs are stable for an hour, so the memory/disk cache turns a
        // repeated avatar into zero network work (important on metered data).
        cachePolicy="memory-disk"
        recyclingKey={imageUrl}
        placeholder="blurhash:/L6PZfSi_.AyE_3t7t7R**0o#DgR4"
        placeholderContentFit="cover"
        transition={200}
        accessibilityLabel={name}
        onError={() => setErrorUri(imageUrl)}
      />
    );
  }

  return (
    <View
      ref={ref}
      style={[
        styles.avatar,
        {
          width: token.w,
          height: token.h,
          borderRadius: token.radius,
          backgroundColor: sport ? colors.surfaceAlt : undefined,
        },
        style,
      ]}
    >
      <Text
        style={{
          color: sport ? colors.accent : colors.text,
          fontSize: token.font,
          fontWeight: '800',
          letterSpacing: 0.3,
        }}
      >
        {initials}
      </Text>
    </View>
  );
});

type IconTileProps = {
  icon: keyof typeof import('@expo/vector-icons').Ionicons.glyphMap;
  size?: 'sm' | 'md' | 'lg';
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Icon tile matching the demo's `.icon-tile` — a rounded square with a
 * centered icon on a subtle brand tint.
 */
export function IconTile({ icon, size = 'md', color, style }: IconTileProps) {
  const { colors } = useTheme();
  const themeColor = color ?? colors.primary;

  const dim = size === 'sm' ? 32 : size === 'lg' ? 52 : 42;
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 24 : 20;

  return (
      <View
        style={[
          styles.tile,
          {
            width: dim,
            height: dim,
            borderRadius: 8,
            backgroundColor: colors.primaryLight,
          },
          style,
        ]}
      >
        <Ionicons name={icon as any} size={iconSize} color={themeColor} />
      </View>
  );
}

const styles = StyleSheet.create({
  image: {},
  avatar: { alignItems: 'center', justifyContent: 'center' },
  tile: { alignItems: 'center', justifyContent: 'center' },
});
