import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';
import { Text } from './Text';

/** "BonusGo" set in the system face, led by a punched hole: the mark a stamp leaves on a ticket. */
export function Wordmark() {
  const theme = useTheme();
  return (
    <View style={[styles.row, { gap: theme.spacing.sm }]} accessible accessibilityLabel="BonusGo">
      <View style={[styles.punch, { backgroundColor: theme.colors.primary }]} />
      <Text variant="wordmark">BonusGo</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  punch: { width: 14, height: 14, borderRadius: 7 },
});
