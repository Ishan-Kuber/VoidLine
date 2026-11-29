import { ASSET_FILES, SPRITE_CONFIG } from '../config/assets.ts'
import { makeCore, makeGlow, makeLaser, makeRock, makeShip, tintCopy } from './placeholders.ts'
import { SHIP_CLASS_IDS } from '../../shared/ships.ts'

export interface AssetEntry {
  key: string
  /** Optional PNG to try first. */
  src?: string
  /** Procedural fallback when `src` is absent or fails to load. */
  fallback: (assets: AssetManager) => CanvasImageSource
}

const LOAD_TIMEOUT_MS = 4000

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const timer = setTimeout(() => reject(new Error(`timeout: ${src}`)), LOAD_TIMEOUT_MS)
    img.onload = () => {
      clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      clearTimeout(timer)
      reject(new Error(`failed: ${src}`))
    }
    img.src = src
  })
}

/**
 * Loads image assets, transparently substituting procedural Canvas
 * placeholders for anything that is missing so gameplay is never blocked.
 */
export class AssetManager {
  private readonly images = new Map<string, CanvasImageSource>()
  private readonly fromFile = new Set<string>()

  async load(entries: AssetEntry[]): Promise<void> {
    for (const e of entries) {
      if (e.src) {
        try {
          this.images.set(e.key, await loadImage(e.src))
          this.fromFile.add(e.key)
          continue
        } catch {
          // fall through to placeholder
        }
      }
      this.images.set(e.key, e.fallback(this))
    }
  }

  get(key: string): CanvasImageSource {
    const img = this.images.get(key)
    if (!img) throw new Error(`Asset not loaded: ${key}`)
    return img
  }

  /** True when the asset came from a real file rather than a placeholder. */
  isFile(key: string): boolean {
    return this.fromFile.has(key)
  }
}

export const ASTEROID_VARIANTS = 4

export function gameAssetManifest(): AssetEntry[] {
  const s = SPRITE_CONFIG.ship.srcSize
  const { srcWidth: lw, srcHeight: lh } = SPRITE_CONFIG.laser
  const entries: AssetEntry[] = [
    { key: 'ship', src: ASSET_FILES.ship, fallback: () => makeShip(false, s, 'drifter') },
    {
      key: 'shipEnemy',
      src: ASSET_FILES.shipEnemy,
      fallback: (a) => (a.isFile('ship') ? tintCopy(a.get('ship'), s, s, 160) : makeShip(true, s, 'drifter')),
    },
    { key: 'laser', src: ASSET_FILES.laser, fallback: () => makeLaser(false, lw, lh) },
    {
      key: 'laserEnemy',
      src: ASSET_FILES.laserEnemy,
      fallback: (a) => (a.isFile('laser') ? tintCopy(a.get('laser'), lw, lh, 150) : makeLaser(true, lw, lh)),
    },
    { key: 'core', src: ASSET_FILES.core, fallback: () => makeCore() },
    { key: 'glow', fallback: () => makeGlow() },
  ]

  // Register all 15 ship classes with distinct player and enemy sprites
  for (const id of SHIP_CLASS_IDS) {
    const fileKey = `ship_${id}` as keyof typeof ASSET_FILES
    const src = ASSET_FILES[fileKey]
    entries.push({
      key: `ship_${id}`,
      src,
      fallback: () => makeShip(false, s, id),
    })
    entries.push({
      key: `shipEnemy_${id}`,
      fallback: (a) =>
        a.isFile(`ship_${id}`)
          ? tintCopy(a.get(`ship_${id}`), s, s, 140)
          : makeShip(true, s, id),
    })
  }

  for (let i = 0; i < ASTEROID_VARIANTS; i++) {
    entries.push({ key: `asteroid${i}`, src: ASSET_FILES.asteroid, fallback: () => makeRock(i + 1) })
  }
  return entries
}
