import { emoteIcon } from '../../shared/emotes.ts'
import type {
  AsteroidSnapshot,
  PickupSnapshot,
  PlayerSnapshot,
  ProjectileSnapshot,
} from '../../shared/types.ts'
import { ASTEROID_VARIANTS, type AssetManager } from '../assets/AssetManager.ts'
import { BACKGROUND_LAYERS, SPRITE_CONFIG } from '../config/assets.ts'
import { SHIP_CLASSES, type ShipClassId } from '../../shared/ships.ts'
import type { Camera } from '../core/Camera.ts'
import { Background } from './Background.ts'
import type { Effects } from './Effects.ts'
import type { WorldSize } from '../../shared/math.ts'

export interface ShipView {
  x: number
  y: number
  angle: number
  shield: number
  maxShield: number
  invulnerable: boolean
  /** Emote id shown above the ship, or null. */
  emote?: string | null
  classId?: ShipClassId
}

export interface RenderFrame {
  /** Seconds, for animation. */
  time: number
  selfId: string | null
  self: ShipView | null
  players: PlayerSnapshot[]
  projectiles: ProjectileSnapshot[]
  asteroids: AsteroidSnapshot[]
  pickups: PickupSnapshot[]
  effects: Effects
  /** Cursor position (CSS px) or null to hide the crosshair. */
  crosshair: { x: number; y: number } | null
}

/** Canvas 2D renderer. World content is projected through the wrap-aware camera. */
export class Renderer {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly assets: AssetManager
  private readonly background = new Background()
  private dpr = 1

  constructor(canvas: HTMLCanvasElement, assets: AssetManager) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })!
    this.assets = assets
  }

  async init(world: WorldSize): Promise<void> {
    await this.background.init(BACKGROUND_LAYERS, world)
  }

  async setWorld(world: WorldSize): Promise<void> {
    await this.background.init(BACKGROUND_LAYERS, world)
  }

  resize(cam: Camera): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = window.innerWidth
    const h = window.innerHeight
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`
    cam.resize(w, h)
  }

  /** Backdrop only (lobby screen). */
  renderBackdrop(cam: Camera): void {
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.background.draw(ctx, cam.x, cam.y, cam.viewW, cam.viewH, cam.zoom)
  }

  render(cam: Camera, f: RenderFrame): void {
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.background.draw(ctx, cam.x, cam.y, cam.viewW, cam.viewH, cam.zoom)
    ctx.imageSmoothingEnabled = false

    this.drawPickups(ctx, cam, f)
    this.drawAsteroids(ctx, cam, f)
    this.drawProjectiles(ctx, cam, f)
    for (const p of f.players) this.drawShip(ctx, cam, p.x, p.y, p.angle, p, false, f.time)
    if (f.self) this.drawShip(ctx, cam, f.self.x, f.self.y, f.self.angle, f.self, true, f.time)
    f.effects.draw(ctx, cam)
    if (f.crosshair) this.drawCrosshair(ctx, f.crosshair.x, f.crosshair.y)
  }

  private sprite(
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    sx: number,
    sy: number,
    w: number,
    h: number,
    angle: number,
    alpha = 1,
  ): void {
    ctx.save()
    ctx.globalAlpha = alpha
    // Snap to device pixels so pixel art doesn't shimmer.
    ctx.translate(Math.round(sx * this.dpr) / this.dpr, Math.round(sy * this.dpr) / this.dpr)
    ctx.rotate(angle)
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    ctx.restore()
  }

  private glow(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number, alpha: number, color: string): void {
    // Tint the white glow sprite by drawing additive coloured disc via gradient.
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, size / 2)
    g.addColorStop(0, color.replace('A', String(alpha)))
    g.addColorStop(1, color.replace('A', '0'))
    ctx.fillStyle = g
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillRect(sx - size / 2, sy - size / 2, size, size)
    ctx.globalCompositeOperation = 'source-over'
  }

  private drawPickups(ctx: CanvasRenderingContext2D, cam: Camera, f: RenderFrame): void {
    const core = this.assets.get('core')
    const size = SPRITE_CONFIG.core.worldSize * cam.zoom
    for (const p of f.pickups) {
      const sx = cam.sx(p.x)
      const sy = cam.sy(p.y)
      if (!cam.visible(sx, sy, 30)) continue
      const bob = Math.sin(f.time * 4 + p.id) * 2 * cam.zoom
      this.glow(ctx, sx, sy + bob, size * 2.4, 0.35, 'rgba(77,227,255,A)')
      ctx.imageSmoothingEnabled = false
      this.sprite(ctx, core, sx, sy + bob, size, size, Math.sin(f.time * 2 + p.id) * 0.25)
    }
  }

  private drawAsteroids(ctx: CanvasRenderingContext2D, cam: Camera, f: RenderFrame): void {
    for (const a of f.asteroids) {
      // Shower-selected asteroids shake in place.
      const shake = a.shaking ? Math.sin(f.time * 70 + a.id) * 2.5 * cam.zoom : 0
      const sx = cam.sx(a.x) + shake
      const sy = cam.sy(a.y) + shake * 0.6
      if (!cam.visible(sx, sy, a.radius * 1.3)) continue
      const img = this.assets.get(`asteroid${a.id % ASTEROID_VARIANTS}`)
      const d = a.radius * 2 * SPRITE_CONFIG.asteroidScale * cam.zoom
      const spin = (a.id % 2 ? 1 : -1) * f.time * (0.04 + (a.id % 5) * 0.012) + a.id * 1.7
      ctx.imageSmoothingEnabled = false
      this.sprite(ctx, img, sx, sy, d, d, spin)
      if (a.hp < a.maxHp) {
        const w = a.radius * 1.4 * cam.zoom
        const y = sy + a.radius * 1.1 * cam.zoom
        ctx.fillStyle = 'rgba(0,0,0,0.55)'
        ctx.fillRect(sx - w / 2 - 1, y - 1, w + 2, 5)
        ctx.fillStyle = '#ffc857'
        ctx.fillRect(sx - w / 2, y, w * (a.hp / a.maxHp), 3)
      }
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, cam: Camera, f: RenderFrame): void {
    const mine = this.assets.get('laser')
    const theirs = this.assets.get('laserEnemy')
    for (const p of f.projectiles) {
      const sx = cam.sx(p.x)
      const sy = cam.sy(p.y)
      if (!cam.visible(sx, sy, 50)) continue
      const own = p.owner === f.selfId
      const shipDef = p.classId ? SHIP_CLASSES[p.classId] : undefined
      const scale = shipDef?.weapon.size ?? 1
      const w = SPRITE_CONFIG.laser.worldWidth * scale * cam.zoom
      const h = SPRITE_CONFIG.laser.worldHeight * scale * cam.zoom
      const glowColor = own ? 'rgba(77,227,255,A)' : 'rgba(255,61,110,A)'

      this.glow(ctx, sx, sy, h * 1.6, 0.45, glowColor)
      ctx.imageSmoothingEnabled = false
      this.sprite(ctx, own ? mine : theirs, sx, sy, w, h, p.angle)
    }
  }

  private drawShip(
    ctx: CanvasRenderingContext2D,
    cam: Camera,
    x: number,
    y: number,
    angle: number,
    v: ShipView & { name?: string; hull?: number; maxHull?: number; emote?: string | null; classId?: ShipClassId },
    self: boolean,
    time: number,
  ): void {
    const sx = cam.sx(x)
    const sy = cam.sy(y)
    const classId = v.classId ?? 'scout'
    const shipDef = SHIP_CLASSES[classId]
    const hitRadius = shipDef?.hitRadius ?? 28
    const tier = shipDef?.tier ?? 1
    // Visual sprite scale is proportional to collision hit radius, scaled up 10% per tier upgrade beyond Tier 1
    const tierScale = 1 + (tier - 1) * 0.1
    const size = (hitRadius * 2.28 * tierScale) * cam.zoom
    if (!cam.visible(sx, sy, size)) return

    const accent = shipDef?.accent ?? '#4de3ff'

    // Shield bubble.
    if (v.maxShield > 0 && v.shield > 0) {
      ctx.strokeStyle = accent
      ctx.globalAlpha = 0.15 + 0.45 * (v.shield / v.maxShield)
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(sx, sy, size * 0.58, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    const blink = v.invulnerable ? (Math.floor(time * 10) % 2 ? 0.35 : 0.85) : 1
    ctx.imageSmoothingEnabled = false
    const assetKey = self ? `ship_${classId}` : `shipEnemy_${classId}`
    let img: CanvasImageSource
    try {
      img = this.assets.get(assetKey)
    } catch {
      img = this.assets.get(self ? 'ship' : 'shipEnemy')
    }
    this.sprite(ctx, img, sx, sy, size, size, angle, blink)

    if (!self && v.name !== undefined) {
      const bw = Math.max(46, hitRadius * 1.5) * cam.zoom
      const by = sy - size * 0.75
      ctx.fillStyle = 'rgba(0,0,0,0.6)'
      ctx.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, 9)
      ctx.fillStyle = accent
      ctx.fillRect(sx - bw / 2, by, bw * (v.maxShield ? v.shield / v.maxShield : 0), 3)
      ctx.fillStyle = '#5dff9d'
      const coresVal = (v as { cores?: number }).cores ?? (v.hull ?? 0)
      const maxCoresVal = (v as { maxCores?: number }).maxCores ?? (v.maxHull || 1)
      ctx.fillRect(sx - bw / 2, by + 4, bw * Math.min(1, Math.max(0, coresVal / maxCoresVal)), 3)
      ctx.font = `${Math.max(10, Math.round(11 * cam.zoom))}px ui-monospace, Consolas, monospace`
      ctx.textAlign = 'center'
      ctx.fillStyle = '#ff9db0'
      ctx.fillText(v.name, sx, by - 5)
    }
    if (v.emote) {
      const r = Math.max(11, 14 * cam.zoom)
      const by = sy - size * 0.95
      ctx.beginPath()
      ctx.arc(sx, by, r, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(8,12,24,0.85)'
      ctx.fill()
      ctx.strokeStyle = '#4de3ff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.font = `${Math.round(r * 1.1)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(emoteIcon(v.emote), sx, by)
      ctx.textBaseline = 'alphabetic'
    }
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save()
    ctx.strokeStyle = 'rgba(77,227,255,0.95)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x, y, 9, 0, Math.PI * 2)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ctx.moveTo(x + dx * 5, y + dy * 5)
      ctx.lineTo(x + dx * 15, y + dy * 15)
    }
    ctx.stroke()
    ctx.fillStyle = '#e8fdff'
    ctx.fillRect(x - 1, y - 1, 2, 2)
    ctx.restore()
  }
}
