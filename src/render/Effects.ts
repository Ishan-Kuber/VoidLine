import { forwardVec, rightVec } from '../../shared/math.ts'
import type { FxEvent } from '../../shared/types.ts'
import type { Camera } from '../core/Camera.ts'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
}

interface Ring {
  x: number
  y: number
  life: number
  maxLife: number
  radius: number
  color: string
}

const MAX_PARTICLES = 700
const rand = (a: number, b: number): number => a + Math.random() * (b - a)

/** Lightweight pixel-style particle effects (hits, explosions, pickups, thrusters). */
export class Effects {
  private particles: Particle[] = []
  private rings: Ring[] = []

  clear(): void {
    this.particles = []
    this.rings = []
  }

  private burst(x: number, y: number, n: number, speed: [number, number], life: [number, number], size: [number, number], colors: string[]): void {
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2
      const s = rand(speed[0], speed[1])
      const l = rand(life[0], life[1])
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, maxLife: l,
        size: rand(size[0], size[1]), color: colors[Math.floor(Math.random() * colors.length)]!,
      })
    }
  }

  apply(e: FxEvent): void {
    switch (e.type) {
      case 'hit':
        if (e.target === 'shield') this.burst(e.x, e.y, 7, [60, 200], [0.15, 0.35], [2, 4], ['#4de3ff', '#c9f7ff'])
        else if (e.target === 'hull') this.burst(e.x, e.y, 9, [80, 240], [0.2, 0.45], [2, 4], ['#ff9a3c', '#ffd36b', '#ff5470'])
        else this.burst(e.x, e.y, 5, [40, 150], [0.2, 0.4], [2, 3], ['#9a91a6', '#cfc8d8'])
        break
      case 'explosion':
        this.burst(e.x, e.y, Math.round(26 * e.size), [60, 320 * Math.max(0.7, e.size / 1.5)], [0.4, 1], [3, 7], ['#ffb347', '#ff6a3d', '#ffe9a8', '#ffffff'])
        this.burst(e.x, e.y, Math.round(12 * e.size), [20, 120], [0.8, 1.4], [3, 6], ['#3a3442', '#58506a'])
        this.rings.push({ x: e.x, y: e.y, life: 0.5, maxLife: 0.5, radius: 50 * e.size + 30, color: '255,200,120' })
        break
      case 'pickup':
        this.burst(e.x, e.y, 8, [30, 110], [0.3, 0.6], [2, 3], ['#59e6ff', '#c4fcff'])
        break
    }
  }

  /** Engine exhaust opposite to the applied thrust (local ship). */
  thrust(
    x: number,
    y: number,
    angle: number,
    fwd: number,
    side: number,
    vx: number,
    vy: number,
    colors: readonly [string, string] = ['#ffb347', '#ff6a3d'],
  ): void {
    const f = forwardVec(angle)
    const r = rightVec(angle)
    let tx = f.x * fwd + r.x * side
    let ty = f.y * fwd + r.y * side
    const len = Math.hypot(tx, ty) || 1
    tx /= len
    ty /= len
    for (let i = 0; i < 2 && this.particles.length < MAX_PARTICLES; i++) {
      const l = rand(0.2, 0.38)
      this.particles.push({
        x: x - tx * 26 + rand(-3, 3), y: y - ty * 26 + rand(-3, 3),
        vx: vx * 0.3 - tx * rand(90, 170), vy: vy * 0.3 - ty * rand(90, 170),
        life: l, maxLife: l, size: rand(3, 5), color: Math.random() > 0.5 ? colors[0] : colors[1],
      })
    }
  }

  update(dt: number): void {
    const damp = Math.exp(-2.5 * dt)
    for (const p of this.particles) {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= damp
      p.vy *= damp
    }
    this.particles = this.particles.filter((p) => p.life > 0)
    for (const r of this.rings) r.life -= dt
    this.rings = this.rings.filter((r) => r.life > 0)
  }

  draw(ctx: CanvasRenderingContext2D, cam: Camera): void {
    for (const r of this.rings) {
      const k = 1 - r.life / r.maxLife
      ctx.strokeStyle = `rgba(${r.color},${(1 - k) * 0.6})`
      ctx.lineWidth = 3 * cam.zoom
      ctx.beginPath()
      ctx.arc(cam.sx(r.x), cam.sy(r.y), r.radius * k * cam.zoom, 0, Math.PI * 2)
      ctx.stroke()
    }
    for (const p of this.particles) {
      const sx = cam.sx(p.x)
      const sy = cam.sy(p.y)
      if (!cam.visible(sx, sy, 10)) continue
      const s = Math.max(1, Math.round(p.size * cam.zoom))
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
      ctx.fillStyle = p.color
      ctx.fillRect(Math.round(sx - s / 2), Math.round(sy - s / 2), s, s)
    }
    ctx.globalAlpha = 1
  }
}
