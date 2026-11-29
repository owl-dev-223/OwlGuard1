/**
 * World / grid settings — edit here to change playfield layout & look.
 * Units are meters unless noted.
 */
export const world = {
  /** Square world edge length (m). */
  size: 200,

  /** Each grid cell is this many meters on a side. */
  metersPerCell: 1,

  /** Draw a solid major line every N cells (e.g. 10 → every 10 m). */
  majorEvery: 10,

  /** Screen scale: how many CSS pixels represent 1 meter. */
  pixelsPerMeter: 40,

  /** Player disc radius in meters. */
  playerRadiusM: 0.45,

  background: "#ffffff",

  grid: {
    /** Dashed 1 m cell lines. */
    color: "#1a3a6c",
    lineWidth: 1,
    dash: [4, 4],

    /**
     * Solid major lines (every majorEvery cells).
     * Keep these clearly darker/thicker than minors — thin anti-aliased
     * strokes wash out on white and stop reading as “solid every 10 m”.
     */
    majorColor: "#061428",
    majorLineWidth: 3,
  },
};
