/**
 * Control / movement settings — edit here to balance feel.
 * Accel and speeds are meters / seconds (m/s² and m/s).
 */
export const controls = {
  accel: {
    forward: 18,
    back: 14,
    strafe: 16,
  },

  maxSpeed: {
    forward: 6,
    back: 4,
    strafe: 5,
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
