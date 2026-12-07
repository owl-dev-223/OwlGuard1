/**
 * World / grid settings — edit here to change playfield layout & look.
 * Units are meters unless noted.
 */
export const world = {
  /** Square world edge length (m). */
  size: 200,

  /**
   * Active map folder under maps/. The image is centered on this world.
   * White / transparent is walkable; dark pixels are walls.
   */
  map: "Test1",

  /** Each grid cell is this many meters on a side. */
  metersPerCell: 1,

  /** Draw a solid major line every N cells (e.g. 10 → every 10 m). */
  majorEvery: 10,

  /**
   * Closest horizontal view, and the view on load (m).
   * 24 → ~12 one-meter cells left and ~12 right of a centered player.
   * Zoom never goes tighter than this. Height follows the aspect ratio.
   */
  viewWidthMeters: 24,

  /**
   * Farthest zoom: meters of world on the left of a centered player,
   * and the same amount on the right. 100 → 200 m across.
   */
  maxViewHalfWidthMeters: 100,

  /**
   * Reference zoom speed: meters of horizontal view width per second.
   * Zoom-out reaches this with the cursor on the screen edge.
   * Halfway to the edge holds the current zoom.
   */
  zoomSpeed: 24,

  /**
   * Zoom-out speed just outside the halfway line, as a fraction of zoomSpeed.
   * Rises to zoomSpeed at the screen edge.
   */
  zoomOutMinFactor: 0.125,

  /**
   * Zoom-in speed just inside the halfway line, as a fraction of zoomSpeed.
   */
  zoomInMinFactor: 0.25,

  /**
   * Zoom-in speed with the cursor on the player, as a multiple of zoomSpeed.
   */
  zoomInMaxFactor: 4,

  /**
   * Player disc radius in meters. This is also the collision radius.
   * 0.34 m (0.68 m across) fits Test1's south door, which is 0.87 m wide.
   */
  playerRadiusM: 0.34,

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
