/**
 * A starting grid for a room: up to 4 across and 2 down at this bay spacing,
 * only as many as leave every column inside, centered in the room. x and y are
 * the first column's distance from the left and top walls.
 */
export function gridThatFits(width: number, depth: number, spacing: number): { columns: number; rows: number; x: number; y: number } {
  const count = (span: number, most: number) => Math.max(1, Math.min(most, Math.ceil(span / spacing) - 1));
  const columns = count(width, 4);
  const rows = count(depth, 2);
  return { columns, rows, x: (width - (columns - 1) * spacing) / 2, y: (depth - (rows - 1) * spacing) / 2 };
}
