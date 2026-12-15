/** Stamp progress as punched holes: up to 10 per row, 11 to 20 in two even rows. Decoration only. */
export function StampHoles({ count, filled }: { count: number; filled: number }) {
  const perRow = count <= 10 ? count : Math.ceil(count / 2);
  return (
    <div className="holes" style={{ '--per-row': perRow } as React.CSSProperties} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={i < filled ? 'hole hole-filled' : 'hole'} />
      ))}
    </div>
  );
}
