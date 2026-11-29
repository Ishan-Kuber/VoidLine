/** Tunable gameplay values for asteroid physics, global asteroid events and emotes. */

export const ASTEROID_BALANCE = {
  /** Per-second velocity damping. Low, so bumped asteroids keep drifting like an RCS-off ship. */
  drag: 0.12,
  maxSpeed: 260,
  /** Speed above which an asteroid counts as "moving" for quake tracking. */
  movingSpeed: 10,
  /** Chance that a destroyed normal asteroid splits instead of breaking apart. */
  splitChance: 0.5,
  /** Impact speed at which an asteroid-to-asteroid hit forces a one-time split. */
  splitMinImpact: 160,
  miniRadiusScale: 0.6,
  miniMinRadius: 12,
  miniSpeedMin: 60,
  miniSpeedMax: 140,
  /** Speed given to shower asteroids that could not split (fallback). */
  shoveSpeed: 80,
  /** Multiplier for fragment separation speed while the asteroid shower is active. */
  showerSplitSpeedMultiplier: 2.2,
  /** Multiplier applied to asteroid-to-asteroid collision impulses during a shower. */
  showerCollisionImpulseMultiplier: 1.8,
  /** Higher speed ceiling while the shower is active, allowing amplified momentum to persist. */
  showerMaxSpeed: 440,
  /** Share of the original asteroid's core value a mini drops when destroyed. */
  miniCoreFraction: 0.3,
  /** Cores dropped by the original asteroid when it splits. */
  splitCoreDrop: 1,
  /** Hard cap on live asteroids, so splitting cannot flood the map. */
  maxAsteroids: 160,
} as const

export const QUAKE_BALANCE = {
  /** Globally moving asteroids needed to trigger a quake. */
  movingThreshold: 18,
  /** The count must fall below threshold * rearmRatio before another quake can trigger. */
  rearmRatio: 0.7,
  /** Minimum seconds between quakes. */
  cooldown: 25,
  /** Seconds the quake warning stays up. */
  duration: 4,
  /** Every Nth quake is an asteroid shower. */
  showerEvery: 3,
  showerCountdown: 2,
  showerShake: 2,
  showerSelectFraction: 0.5,
  showerSplitFraction: 0.5,
} as const

export const EMOTE_BALANCE = {
  /** Seconds between emotes from the same pilot. */
  cooldown: 3,
  /** Seconds an emote stays above the ship. */
  duration: 3,
} as const
