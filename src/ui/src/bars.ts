// Heights of the live frequency bars (NowPlaying.tsx), kept free of React so the tests can use it.

/** Bar heights for `count` bars from the host's 24 bands (the loudest band of each group, at least .08), as CSS values. */
export function barLevels(bands: number[], count: number): string[] {
  const per = 24 / count;
  return Array.from({ length: count }, (_, i) => {
    const group = bands.slice(Math.floor(i * per), Math.floor((i + 1) * per));
    return Math.max(.08, group.length ? Math.max(...group) : 0).toFixed(3);
  });
}
