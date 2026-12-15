import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { BusinessBadge } from '@/cards/BusinessBadge';
import { Icon } from '@/theme/components/Icon';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { StaffBusiness } from './context';

type Props = {
  businesses: StaffBusiness[];
  chosen: { businessId: string; locationId: string } | null;
  onChoose: (businessId: string, locationId: string) => void;
};

/**
 * Where the user is working now: every location of every business they stamp for, as cards with the
 * shop's badge; one tap picks. The chosen one has a dark edge and a check.
 */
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
        <View key={business.businessId} accessibilityRole="radiogroup" accessibilityLabel={business.businessName} style={{ gap: theme.spacing.md }}>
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
                    borderRadius: theme.radius.lg,
                    borderWidth: 2,
                    borderColor: selected ? colors.inverse : colors.hairline,
                    backgroundColor: pressed ? colors.primarySoft : colors.surface,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <BusinessBadge name={business.businessName} inkColor="" />
                <View style={styles.copy}>
                  <Text variant="bodyStrong">{business.businessName}</Text>
                  <Text variant="caption" color="textMuted">
                    {location.address}
                  </Text>
                </View>
                <View
                  style={[
                    styles.hole,
                    selected ? { backgroundColor: colors.inverse, borderColor: colors.inverse } : { borderColor: colors.border },
                  ]}
                >
                  {selected ? <Icon name="check" color={colors.onInverse} size={14} /> : null}
                </View>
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
  copy: { flex: 1 },
  hole: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.98 }] },
});
