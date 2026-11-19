import { forwardRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ImageStyle, type ViewStyle } from 'react-native';
import { Image, type ImageProps } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';

export interface CachedImageProps extends Omit<ImageProps, 'source'> {
  source: string | { uri: string } | number | null | undefined;
  fallbackIcon?: keyof typeof Ionicons.glyphMap;
  fallbackStyle?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ImageStyle>;
  aspectRatio?: number;
  priority?: 'low' | 'normal' | 'high';
}

// Neutral lightweight blurhash rendered immediately with zero network overhead
const DEFAULT_BLURHASH = 'blurhash:/L6PZfSi_.AyE_3t7t7R**0o#DgR4';

/**
 * Standard cached image component built on expo-image with automatic memory-disk caching,
 * smooth transitions, progressive blurhash placeholders, accessible labels, and fallback
 * states on error or empty URL. Optimized for 2G networks and low-end Android memory constraints.
 */
export const CachedImage = forwardRef<View, CachedImageProps>(function CachedImage(
  {
    source,
    style,
    containerStyle,
    fallbackIcon = 'image-outline',
    fallbackStyle,
    contentFit = 'cover',
    transition = 200,
    cachePolicy = 'memory-disk',
    priority = 'normal',
    placeholder = DEFAULT_BLURHASH,
    accessibilityLabel,
    ...props
  },
  ref,
) {
  const { colors } = useTheme();
  const [hasError, setHasError] = useState(false);

  // Parse source into expo-image format
  const resolvedSource = typeof source === 'string'
    ? { uri: source }
    : source;

  const hasValidUri = resolvedSource && (typeof resolvedSource === 'number' || Boolean((resolvedSource as { uri?: string }).uri));

  if (!hasValidUri || hasError) {
    return (
      <View
        ref={ref}
        style={[
          styles.fallbackContainer,
          { backgroundColor: colors.surfaceAlt },
          style as StyleProp<ViewStyle>,
          fallbackStyle,
        ]}
      >
        <Ionicons name={fallbackIcon} size={24} color={colors.mutedText} />
      </View>
    );
  }

  const uri = typeof resolvedSource === 'object' && 'uri' in resolvedSource ? resolvedSource.uri : undefined;

  return (
    <Image
      ref={ref as any}
      source={resolvedSource}
      style={style}
      contentFit={contentFit}
      cachePolicy={cachePolicy}
      priority={priority}
      recyclingKey={uri}
      placeholder={placeholder}
      placeholderContentFit={contentFit}
      transition={transition}
      accessibilityLabel={accessibilityLabel}
      onError={() => setHasError(true)}
      {...props}
    />
  );
});

const styles = StyleSheet.create({
  fallbackContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 8,
  },
});
