// Shared rating vocabulary so every surface (community meter, profile badges,
// counters) shows the same label and colour for the same vote.
export type Rating = 1 | 2 | 3;

export const RATING_LABELS: Record<Rating, string> = {
  1: "Timepass",
  2: "Good",
  3: "Perfect",
};

export const RATING_COLORS: Record<Rating, string> = {
  1: "hsl(0 84% 60%)", // red
  2: "hsl(142 71% 45%)", // green
  3: "hsl(270 80% 60%)", // purple
};

export function ratingOf(value: number): Rating {
  return value === 2 || value === 3 ? (value as Rating) : 1;
}

export function ratingColor(value: number): string {
  return RATING_COLORS[ratingOf(value)];
}

export function ratingLabel(value: number): string {
  return RATING_LABELS[ratingOf(value)];
}

export const RATINGS = [1, 2, 3] as const;

export function ratingDistribution(counts: Record<Rating, number>) {
  const total = counts[1] + counts[2] + counts[3];
  const highest = Math.max(counts[1], counts[2], counts[3]);
  const leaders = RATINGS.filter((rating) => highest > 0 && counts[rating] === highest);
  let offset = 0;
  const segments = RATINGS.map((rating) => {
    const count = counts[rating];
    const share = total ? count / total : 0;
    const start = offset;
    offset += share;
    return { rating, count, start, share };
  });
  return { total, segments, leaders };
}

// A very small share still represents real votes. Reserve 100% for unanimity.
export function votePercent(share: number) {
  const percent = Math.round(share * 100);
  if (percent === 0 && share > 0) return "<1%";
  if (percent === 100 && share < 1) return ">99%";
  return `${percent}%`;
}
