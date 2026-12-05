/**
 * Control / movement settings — edit here to balance feel.
 * Accel and speeds are meters / seconds (m/s² and m/s).
 * Forward 1.5 m/s covers one 1 m cell in 0.667 s, so 10 cells take 6.67 s.
 */
export const controls = {
  accel: {
    forward: 18,
    back: 14,
    strafe: 16,
  },

  maxSpeed: {
    forward: 1.5,
    back: 0.6,
    strafe: 0.8,
  },

  /** Velocity decay when no input (m/s²). Higher = snappier stop. */
  friction: 22,

  /** Keyboard bindings (lowercase key values from KeyboardEvent.key). */
  keys: {
    forward: "w",
    back: "s",
    left: "a",
    right: "d",
  },
};
