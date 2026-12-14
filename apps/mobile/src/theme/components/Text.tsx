import { Text as RNText, type TextProps } from 'react-native';
import type { Colors, TypographyVariant } from '../tokens';
import { useTheme } from '../useTheme';

type Props = TextProps & { variant?: TypographyVariant; color?: keyof Colors };

/** Themed text. Never truncates: no numberOfLines unless a caller asks, and it follows the system font size. */
export function Text({ variant = 'body', color = 'text', style, ...rest }: Props) {
  const theme = useTheme();
  return <RNText {...rest} style={[theme.typography[variant], { color: theme.colors[color] }, style]} />;
}
