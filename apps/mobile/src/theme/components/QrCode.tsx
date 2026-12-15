import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { palettes, radius } from '../tokens';

/**
 * Our QR content (`bg1:` + 43 characters) encodes at version 4 (33 modules) with error
 * correction M. Sizing the quiet zone for 29 modules keeps it above four modules with margin.
 */
const QUIET_MODULES = 4;
const MIN_MODULES = 29;

type Props = { value: string; size: number; accessibilityLabel: string; testID?: string };

/**
 * The customer's code: always near-black on a white tile with a four-module quiet zone, in light
 * and dark mode alike, because scanners and phone cameras expect dark modules on a light ground.
 */
export function QrCode({ value, size, accessibilityLabel, testID }: Props) {
  const quietZone = Math.ceil((size * QUIET_MODULES) / MIN_MODULES);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{ width: size, height: size, borderRadius: radius.md, overflow: 'hidden', backgroundColor: palettes.light.surface }}
    >
      <QRCode
        testID={testID}
        value={value}
        size={size}
        quietZone={quietZone}
        ecl="M"
        color={palettes.light.text}
        backgroundColor={palettes.light.surface}
      />
    </View>
  );
}
