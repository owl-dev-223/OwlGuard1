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

  /**
   * Left Shift sprint, forward only.
   * While held, forward speed ramps to sprintSpeed at sprintAccel.
   * After release it falls back to maxSpeed.forward at sprintDecel.
   * sprintSteer cuts speed that still points along the old heading,
   * so a hard mouse turn does not skate. It matches the walk turn:
   * 1.5 m/s at 18 m/s² and 6 m/s at 72 m/s² both clear in ~0.08 s.
   * sprintSpeed is m/s. The others are m/s².
   */
  sprintSpeed: 6,
  sprintAccel: 4,
  sprintDecel: 10,
  sprintSteer: 72,

  /** Keyboard bindings (lowercase key values from KeyboardEvent.key). */
  keys: {
    forward: "w",
    back: "s",
    left: "a",
    right: "d",
  },
};
