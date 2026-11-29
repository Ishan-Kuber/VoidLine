/** Procedural pixel-art placeholders, used until real PNGs are provided. */

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** Deterministic PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Nearest-neighbour upscale so low-res art stays crisp. */
function upscale(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const out = canvas(w, h)
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(src, 0, 0, w, h)
  return out
}

type Palette = Record<string, string>

// Left half of a 16x16 ship (mirrored). Facing up.
const SHIP_HALF = [
  '......oh',
  '......oh',
  '.....ohh',
  '.....ohc',
  '....ohcc',
  '....ohmh',
  '...ohmmm',
  '..ohhmmd',
  '.ohhmmad',
  'ohhmmmad',
  'ohmmmaad',
  'ohdmmmdd',
  'od.ommdd',
  'o...odde',
  '....oodd',
  '.....oee',
]

const PLAYER_PALETTE: Palette = {
  o: '#08121f', h: '#c9f4ff', m: '#4aa8d8', d: '#1d5688', c: '#ffd36b', a: '#ff6a3d', e: '#ffb347',
}
const ENEMY_PALETTE: Palette = {
  o: '#1c0a10', h: '#ffd6cc', m: '#e05a4c', d: '#8a2630', c: '#7bf0ff', a: '#ffd36b', e: '#ff7ad9',
}

import { SHIP_ART } from './shipArt.ts'
import type { ShipClassId } from '../../shared/ships.ts'

export function paintHalfPattern(rows: readonly string[], palette: Palette): HTMLCanvasElement {
  const halfW = rows[0]!.length
  const c = canvas(halfW * 2, rows.length)
  const ctx = c.getContext('2d')!
  rows.forEach((row, y) => {
    for (let x = 0; x < halfW; x++) {
      const color = palette[row[x]!]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x, y, 1, 1)
      ctx.fillRect(halfW * 2 - 1 - x, y, 1, 1)
    }
  })
  return c
}

export function makeShip(enemy: boolean, size = 128, classId: ShipClassId = 'drifter'): HTMLCanvasElement {
  const art = SHIP_ART[classId]
  if (!art) return upscale(paintHalfPattern(SHIP_HALF, enemy ? ENEMY_PALETTE : PLAYER_PALETTE), size, size)
  
  if (!enemy) {
    return upscale(paintHalfPattern(art.rows, art.palette), size, size)
  }

  // Generate distinct hostile variant: hue-shifted with hostile red/crimson accents
  const normal = upscale(paintHalfPattern(art.rows, art.palette), size, size)
  return tintCopy(normal, size, size, 140)
}

export function makeRock(seed: number, size = 96): HTMLCanvasElement {
  const px = 24
  const rng = mulberry32(seed * 7919 + 13)
  const c = canvas(px, px)
  const ctx = c.getContext('2d')!
  const tones = ['#2b2631', '#484052', '#6c6477', '#9a91a6']
  const outline = '#15121a'
  const p = [rng() * 6.28, rng() * 6.28, rng() * 6.28]
  const R = 10.4
  const radiusAt = (t: number): number =>
    R * (1 + 0.1 * Math.sin(2 * t + p[0]!) + 0.08 * Math.sin(3 * t + p[1]!) + 0.05 * Math.sin(5 * t + p[2]!))
  const craters = Array.from({ length: 4 }, () => ({
    x: 12 + (rng() - 0.5) * 12,
    y: 12 + (rng() - 0.5) * 12,
    r: 1.2 + rng() * 1.8,
  }))
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const dx = x + 0.5 - 12
      const dy = y + 0.5 - 12
      const d = Math.hypot(dx, dy)
      const r = radiusAt(Math.atan2(dy, dx))
      if (d > r) continue
      if (d > r - 1.1) {
        ctx.fillStyle = outline
      } else {
        const light = -(dx * 0.6 + dy * 0.75) / (r || 1)
        let t = Math.floor((light + 1) * 1.6 + rng() * 0.9)
        if (craters.some((cr) => Math.hypot(x - cr.x, y - cr.y) < cr.r)) t -= 1
        ctx.fillStyle = tones[Math.max(0, Math.min(3, t))]!
      }
      ctx.fillRect(x, y, 1, 1)
    }
  }
  return upscale(c, size, size)
}

export function makeCore(size = 64): HTMLCanvasElement {
  const px = 16
  const c = canvas(px, px)
  const ctx = c.getContext('2d')!
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5)
      if (d > 7) continue
      let col: string
      if (d > 6) col = '#0a3947'
      else if (x < 8 && y < 8) col = '#c4fcff'
      else if (x >= 8 && y < 8) col = '#59e6ff'
      else if (x < 8) col = '#2bb5d8'
      else col = '#1a7fa6'
      ctx.fillStyle = col
      ctx.fillRect(x, y, 1, 1)
    }
  }
  return upscale(c, size, size)
}

export function makeLaser(enemy: boolean, w = 16, h = 48): HTMLCanvasElement {
  const px = canvas(4, 12)
  const ctx = px.getContext('2d')!
  const glow = enemy ? '#ff3d6e' : '#3ad7ff'
  const core = enemy ? '#ffe3ea' : '#eafdff'
  for (let y = 0; y < 12; y++) {
    const tip = y === 0 || y === 11
    if (!tip) {
      ctx.fillStyle = glow
      ctx.fillRect(0, y, 1, 1)
      ctx.fillRect(3, y, 1, 1)
    }
    ctx.fillStyle = tip ? glow : core
    ctx.fillRect(1, y, 2, 1)
  }
  return upscale(px, w, h)
}

/** Soft radial glow used for additive lighting effects. */
export function makeGlow(size = 64): HTMLCanvasElement {
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.28)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return c
}

/** Hue-shifted copy of a loaded image (for tinting a real ship PNG as the enemy). */
export function tintCopy(img: CanvasImageSource, w: number, h: number, hueDeg: number): HTMLCanvasElement {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.filter = `hue-rotate(${hueDeg}deg) saturate(1.2)`
  ctx.drawImage(img, 0, 0, w, h)
  return c
}

// ---------------------------------------------------------------- background tiles

export function makeStarTile(seed: number, density: number, starSize: number, size = 512): HTMLCanvasElement {
  const rng = mulberry32(seed)
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const tints = ['#ffffff', '#cfe3ff', '#ffe9c7', '#bfd0ff']
  for (let i = 0; i < density; i++) {
    const x = Math.floor(rng() * size)
    const y = Math.floor(rng() * size)
    const s = starSize + (rng() > 0.85 ? 1 : 0)
    const alpha = 0.35 + rng() * 0.65
    ctx.globalAlpha = alpha
    ctx.fillStyle = tints[Math.floor(rng() * tints.length)]!
    ctx.fillRect(x, y, s, s)
    if (starSize >= 3 && rng() > 0.6) {
      ctx.globalAlpha = alpha * 0.5
      ctx.fillRect(x - 2, y + 1, 7, 1)
      ctx.fillRect(x + 1, y - 2, 1, 7)
    }
  }
  return c
}

export function makeNebulaTile(seed: number, hues: number[], size = 512): HTMLCanvasElement {
  const rng = mulberry32(seed)
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const blobs = 9
  for (let i = 0; i < blobs; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 90 + rng() * 150
    const hue = hues[Math.floor(rng() * hues.length)]!
    const alpha = 0.1 + rng() * 0.16
    // Draw wrapped copies so the tile is seamless.
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
        g.addColorStop(0, `hsla(${hue},80%,55%,${alpha})`)
        g.addColorStop(0.5, `hsla(${hue},70%,35%,${alpha * 0.45})`)
        g.addColorStop(1, `hsla(${hue},60%,20%,0)`)
        ctx.fillStyle = g
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2)
      }
    }
  }
  return c
}
