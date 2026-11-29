/**
 * Central, configurable asset + sprite settings.
 *
 * Drop real PNGs into /public/assets using these file names and they replace
 * the procedural placeholders automatically (no code changes needed):
 *   ship_drifter.png  128x128, transparent, facing up
 *   ship_enemy.png    128x128 (optional; otherwise the player ship is hue-shifted)
 *   laser.png         16x48, transparent, facing up
 *   laser_enemy.png   16x48 (optional)
 *   asteroid.png      any square size
 *   core.png          any square size
 * Background layers can point at tiling images via `src` below.
 */

export const ASSET_FILES = {
  ship: '/assets/ships/scout.png',
  ship_drifter: '/assets/ships/drifter.png',
  ship_ranger: '/assets/ships/ranger.png',
  ship_scout: '/assets/ships/scout.png',
  ship_sentinel: '/assets/ships/sentinel.png',
  ship_vanguard: '/assets/ships/vanguard.png',
  ship_bulwark: '/assets/ships/bulwark.png',
  ship_swiftblade: '/assets/ships/swiftblade.png',
  ship_guardian: '/assets/ships/guardian.png',
  ship_striker: '/assets/ships/striker.png',
  ship_protector: '/assets/ships/protector.png',
  ship_zenith: '/assets/ships/zenith.png',
  ship_phoenix: '/assets/ships/phoenix.png',
  ship_titan: '/assets/ships/titan.png',
  ship_nova: '/assets/ships/nova.png',
  ship_apex: '/assets/ships/apex.png',
  shipEnemy: '/assets/ship_enemy.png',
  laser: '/assets/laser.png',
  laserEnemy: '/assets/laser_enemy.png',
  asteroid: '/assets/asteroid.png',
  core: '/assets/core.png',
} as const

/** On-screen sizes in WORLD units (the camera zoom scales them). */
export const SPRITE_CONFIG = {
  ship: { srcSize: 128, worldSize: 64 },
  laser: { srcWidth: 16, srcHeight: 48, worldWidth: 8, worldHeight: 24 },
  core: { worldSize: 26 },
  /** Asteroid sprite diameter = collision diameter * this factor. */
  asteroidScale: 1.12,
} as const

export interface BackgroundLayerConfig {
  id: string
  kind: 'nebula' | 'stars'
  /** Fraction of camera movement this layer follows (0 = fixed, 1 = moves with the world). */
  parallax: number
  /** Desired tile size in world units; snapped so the layer loops seamlessly with the world wrap. */
  tile: number
  opacity: number
  /** Smooth scaling for soft layers; crisp for pixel stars. */
  smooth: boolean
  /** Optional tiling image to use instead of the procedural layer. */
  src?: string
  // procedural options
  seed: number
  density?: number
  starSize?: number
  hues?: number[]
}

export const BACKGROUND_LAYERS: BackgroundLayerConfig[] = [
  { id: 'nebula-far', kind: 'nebula', parallax: 0.125, tile: 1000, opacity: 0.9, smooth: true, seed: 11, hues: [262, 215, 190] },
  { id: 'stars-far', kind: 'stars', parallax: 0.25, tile: 1000, opacity: 0.7, smooth: false, seed: 21, density: 170, starSize: 1 },
  { id: 'nebula-near', kind: 'nebula', parallax: 0.375, tile: 760, opacity: 0.55, smooth: true, seed: 37, hues: [320, 280, 200] },
  { id: 'stars-mid', kind: 'stars', parallax: 0.5, tile: 1000, opacity: 0.85, smooth: false, seed: 43, density: 90, starSize: 2 },
  { id: 'stars-near', kind: 'stars', parallax: 0.8, tile: 1000, opacity: 1, smooth: false, seed: 57, density: 36, starSize: 3 },
]
