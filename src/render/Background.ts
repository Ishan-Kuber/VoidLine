import type { WorldSize } from '../../shared/math.ts'
import { loadImage } from '../assets/AssetManager.ts'
import { makeNebulaTile, makeStarTile } from '../assets/placeholders.ts'
import type { BackgroundLayerConfig } from '../config/assets.ts'

interface Layer {
  cfg: BackgroundLayerConfig
  img: CanvasImageSource
  /** Tile size in world units, snapped so the loop is seamless across the world wrap. */
  tileW: number
  tileH: number
}

const mod = (v: number, m: number): number => ((v % m) + m) % m

/**
 * Multi-layer parallax backdrop. Each layer's tile size is snapped so that
 * (world size * parallax) is an exact multiple of the tile, which means the
 * backdrop does not jump when the ship crosses the toroidal world seam.
 */
export class Background {
  private layers: Layer[] = []

  async init(configs: BackgroundLayerConfig[], world: WorldSize): Promise<void> {
    this.layers = []
    for (const cfg of configs) {
      let img: CanvasImageSource | null = null
      if (cfg.src) {
        try {
          img = await loadImage(cfg.src)
        } catch {
          img = null
        }
      }
      img ??=
        cfg.kind === 'nebula'
          ? makeNebulaTile(cfg.seed, cfg.hues ?? [220])
          : makeStarTile(cfg.seed, cfg.density ?? 100, cfg.starSize ?? 1)
      const kx = Math.max(1, Math.round((world.width * cfg.parallax) / cfg.tile))
      const ky = Math.max(1, Math.round((world.height * cfg.parallax) / cfg.tile))
      this.layers.push({ cfg, img, tileW: (world.width * cfg.parallax) / kx, tileH: (world.height * cfg.parallax) / ky })
    }
  }

  draw(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number, zoom: number): void {
    const g = ctx.createLinearGradient(0, 0, 0, viewH)
    g.addColorStop(0, '#03040b')
    g.addColorStop(1, '#070918')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, viewW, viewH)

    for (const l of this.layers) {
      const tw = l.tileW * zoom
      const th = l.tileH * zoom
      const ox = mod(viewW / 2 - camX * l.cfg.parallax * zoom, tw)
      const oy = mod(viewH / 2 - camY * l.cfg.parallax * zoom, th)
      ctx.imageSmoothingEnabled = l.cfg.smooth
      ctx.globalAlpha = l.cfg.opacity
      ctx.globalCompositeOperation = l.cfg.kind === 'nebula' ? 'lighter' : 'source-over'
      // Integer tile edges, no overlap (overlap would double-brighten the additive nebula layers).
      for (let x = ox - tw; x < viewW; x += tw) {
        const x0 = Math.round(x)
        const w = Math.round(x + tw) - x0
        for (let y = oy - th; y < viewH; y += th) {
          const y0 = Math.round(y)
          ctx.drawImage(l.img, x0, y0, w, Math.round(y + th) - y0)
        }
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}
