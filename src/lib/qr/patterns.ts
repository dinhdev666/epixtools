export interface AlignmentOrigin {
  row: number;
  col: number;
}

/**
 * Standard QR alignment-pattern center coordinates for a symbol version.
 * Version 1 has none; later versions use evenly spaced coordinates from 6
 * toward the bottom-right corner, with version 32 as the spec's one exception.
 */
export function alignmentCenters(version: number): number[] {
  if (version <= 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const centers = [6];
  for (let index = count - 2; index >= 1; index -= 1) {
    centers.push(size - 7 - index * step);
  }
  centers.push(size - 7);
  return centers;
}

/** Alignment pattern centers that do not collide with the three finder patterns. */
export function alignmentPatternOrigins(version: number, moduleCount: number): AlignmentOrigin[] {
  const centers = alignmentCenters(version);
  const last = moduleCount - 7;
  const origins: AlignmentOrigin[] = [];
  for (const row of centers) {
    for (const col of centers) {
      if ((row === 6 && col === 6) || (row === 6 && col === last) || (row === last && col === 6)) {
        continue;
      }
      origins.push({ row, col });
    }
  }
  return origins;
}

/** True when a module belongs to the solid 5×5 body of an alignment pattern. */
export function isInAlignmentBody(
  row: number,
  col: number,
  origins: readonly AlignmentOrigin[],
): boolean {
  return origins.some(
    (origin) => Math.abs(row - origin.row) <= 2 && Math.abs(col - origin.col) <= 2,
  );
}
