// Keyboard moves in the thumbnail panel (M18, SPEC 6.2, D53): with a thumbnail focused, the
// arrow keys go to the previous or next page and Home/End to the first or last, like a click
// on that thumbnail; with Shift they grow or shrink the selected range instead.

export type ThumbMove = "prev" | "next" | "first" | "last";

type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">;

/** The move a key makes in the panel, or null for keys the panel leaves alone. */
export function thumbMove(e: KeyLike): ThumbMove | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case "ArrowUp":
    case "ArrowLeft":
      return "prev";
    case "ArrowDown":
    case "ArrowRight":
      return "next";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}

/** Index of the page the move lands on from `from`, among `count` pages; stops at the ends. */
export function thumbTarget(from: number, move: ThumbMove, count: number): number {
  const last = count - 1;
  const at = Math.min(Math.max(from, 0), last);
  switch (move) {
    case "prev":
      return Math.max(at - 1, 0);
    case "next":
      return Math.min(at + 1, last);
    case "first":
      return 0;
    case "last":
      return last;
  }
}
