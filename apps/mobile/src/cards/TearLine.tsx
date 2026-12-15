import { StyleSheet, View } from 'react-native';

const NOTCH = 18;

/** A ticket's perforation: a dashed line with a round notch cut from each edge, in the page's `ground`. */
export function TearLine({ color, ground }: { color: string; ground: string }) {
  return (
    <View style={styles.tear} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.notch, styles.notchLeft, { backgroundColor: ground }]} />
      <View style={styles.dashClip}>
        <View style={[styles.dash, { borderColor: color }]} />
      </View>
      <View style={[styles.notch, styles.notchRight, { backgroundColor: ground }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  tear: { height: NOTCH, justifyContent: 'center' },
  notch: { position: 'absolute', top: 0, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2 },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  dashClip: { height: 1.5, marginHorizontal: NOTCH / 2 + 6, overflow: 'hidden' },
  dash: { height: 6, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 1 },
});
