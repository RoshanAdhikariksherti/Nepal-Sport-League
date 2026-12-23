/**
 * UI component library for Nepal Sport League.
 *
 * All components are theme-aware via `useTheme()` and support light/dark
 * switching. Import from here rather than individual files.
 */

export { Button } from './Button';
export type { ButtonVariant, ButtonSize } from './Button';

export { Card, CardHead, SectionTitle, Divider } from './Card';

export { Pill } from './Pill';
export type { PillVariant } from './Pill';

export { IconButton } from './IconButton';
export type { IconButtonSize, IconButtonVariant } from './IconButton';

export { StatusPill } from './StatusPill';
export type { StatusTone } from './StatusPill';

export { Avatar, IconTile } from './Avatar';

export { Chip, ChipGroup, Segmented, Tabs } from './Chip';

export { Field, Input, TextArea, SwitchRow } from './Form';

export { MetricCard, StatInline, KeyValue } from './Metric';

export { EmptyState, ErrorState, Skeleton } from './Feedback';

export { VirtualizedList, MemoListRow } from './VirtualizedList';
export type { ListSpec } from './VirtualizedList';

export { StarRating, Progress, BarLine } from './Rating';

export { PageHead, ScreenHeader, ListRow } from './PageHead';

export { BackButton } from './BackButton';

export { Scoreboard } from './Scoreboard';

export { Hero } from './Hero';

export { Screen } from './Screen';

export { ThemedBackground } from './ThemedBackground';

export { ToastProvider, useToast, showToast } from './Toast';

export { ConfirmProvider, useConfirm, showConfirm } from './ConfirmDialog';
export type { ConfirmOptions, ConfirmContextValue } from './ConfirmDialog';
export { ActionSheetProvider, useActionSheet, showActionSheet } from './ActionSheet';
export type { ActionSheetConfig, ActionSheetOption, ActionSheetContextValue } from './ActionSheet';

export { Select } from './Select';
export type { SelectOption, SelectProps } from './Select';

export { CachedImage } from './CachedImage';
export type { CachedImageProps } from './CachedImage';

export { RateLimitFeedback } from './RateLimitFeedback';
export type { RateLimitFeedbackProps } from './RateLimitFeedback';

export { LazyBoundary, withLazy } from '../LazyBoundary';

