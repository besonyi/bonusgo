import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { StaffBusiness } from './context';

type Props = {
  businesses: StaffBusiness[];
  chosen: { businessId: string; locationId: string } | null;
  onChoose: (businessId: string, locationId: string) => void;
};

/** Where the user is working now: every location of every business they stamp for; one tap picks. */
export function PlaceChooser({ businesses, chosen, onChoose }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={{ gap: theme.spacing.xl }}>
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="title" accessibilityRole="header">
          {t('scan.place.title')}
        </Text>
        <Text color="textMuted">{t('scan.place.hint')}</Text>
      </View>
      {businesses.map((business) => (
        <View key={business.businessId} accessibilityRole="radiogroup" accessibilityLabel={business.businessName} style={{ gap: theme.spacing.sm }}>
          <Text variant="label" accessibilityRole="header">
            {business.businessName}
          </Text>
          {business.locations.map((location) => {
            const selected = chosen?.businessId === business.businessId && chosen.locationId === location.id;
            return (
              <Pressable
                key={location.id}
                accessibilityRole="radio"
                accessibilityLabel={`${business.businessName}, ${location.address}`}
                accessibilityState={{ checked: selected }}
                onPress={() => onChoose(business.businessId, location.id)}
                style={({ pressed }) => [
                  styles.row,
                  {
                    gap: theme.spacing.md,
                    padding: theme.spacing.lg,
                    borderRadius: theme.radius.md,
                    borderWidth: selected ? 1.5 : 1,
                    borderColor: selected ? colors.primary : colors.hairline,
                    backgroundColor: selected || pressed ? colors.primarySoft : colors.surface,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.hole,
                    selected ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.border },
                  ]}
                />
                <Text style={styles.address}>{location.address}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touchTarget + 12 },
  hole: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5 },
  address: { flex: 1 },
  pressed: { transform: [{ scale: 0.98 }] },
});
