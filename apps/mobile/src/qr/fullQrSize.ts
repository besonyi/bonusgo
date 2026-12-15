/** Largest side of the full-screen code; beyond this a scanner gains nothing. */
const QR_MAX = 360;
/** Room left on each side of the code, inside the screen edge (screen padding plus card padding). */
export const QR_SIDE = 24;

/**
 * The full-screen code's side: as large as the screen allows, the same rule as before the
 * restyle (width less 24 a side, at most 360, at most 60% of the height), so staff scan it as easily.
 */
export function fullQrSize(width: number, height: number): number {
  return Math.floor(Math.min(QR_MAX, width - 2 * QR_SIDE, height * 0.6));
}
