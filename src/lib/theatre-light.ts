// Progress runs from the lobby (0) to the feature (1). Fade ceiling lamps
// first, then the sconces. Interpolate in perceived brightness, not watts.
export function houseLevels(progress: number) {
  const fade = (start: number, end: number) => {
    const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    return (1 - t * t * (3 - 2 * t)) ** 2;
  };
  return {
    overhead: fade(0, 0.78),
    walls: fade(0.12, 1),
    ambient: 0.035 + 0.965 * fade(0, 1),
  };
}

export const SAMPLE_WIDTH = 12;
export const SAMPLE_HEIGHT = 6;

// Approximate linear light before averaging. A bright patch of sky should
// contribute more light than a dark wall, and black frames should cast none.
export function screenHalf(pixels: Uint8ClampedArray, side: 0 | 1) {
  let r = 0,
    g = 0,
    b = 0;
  const half = SAMPLE_WIDTH / 2;
  for (let y = 0; y < SAMPLE_HEIGHT; y++) {
    for (let x = side * half; x < (side + 1) * half; x++) {
      const i = (y * SAMPLE_WIDTH + x) * 4;
      r += pixels[i] ** 2;
      g += pixels[i + 1] ** 2;
      b += pixels[i + 2] ** 2;
    }
  }
  const scale = 1 / (half * SAMPLE_HEIGHT * 255 ** 2);
  return [r * scale, g * scale, b * scale] as const;
}
