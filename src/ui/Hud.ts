import { nextUpgradeCost, coreCapacityForTier } from '../../shared/progression.ts'
import type { WorldSize } from '../../shared/math.ts'
import { MAX_STAT_LEVEL, maxStatLevelForTier, STAT_DEFS, STAT_KEYS, type StatKey } from '../../shared/stats.ts'
import { SHIP_CLASSES, type ShipClassId } from '../../shared/ships.ts'
import { SHIP_ART } from '../assets/shipArt.ts'
import { paintHalfPattern } from '../assets/placeholders.ts'
import { ASSET_FILES } from '../config/assets.ts'
import type { AsteroidRadarBlip, DeathInfo, FeedMessage, LobbyState, RadarBlip, SelfSnapshot } from '../../shared/types.ts'

export interface HudState {
  self: SelfSnapshot | null
  lobby: LobbyState | null
  ping: number
  connected: boolean
  radar: RadarBlip[]
  asteroids: AsteroidRadarBlip[]
  pose: { x: number; y: number; angle: number } | null
  world: WorldSize
  death: DeathInfo | null
  rcsEnabled: boolean
}

export interface HudCallbacks {
  onUpgrade: (stat: StatKey) => void
  onEvolve: (classId: ShipClassId) => void
  onRespawn: () => void
  onLeave: () => void
  onToggleRcs: () => void
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const MAP = 148

/** HTML/CSS heads-up display: vitals, tier/cores, upgrades, minimap, leaderboard, feed, death screen. */
export class Hud {
  private readonly root: HTMLElement
  private readonly q: <T extends HTMLElement>(sel: string) => T
  private readonly mapCtx: CanvasRenderingContext2D
  private readonly cache = new Map<string, string>()
  private readonly rows = new Map<StatKey, HTMLButtonElement>()
  private readonly cb: HudCallbacks
  private toastTimer = 0

  constructor(root: HTMLElement, cb: HudCallbacks) {
    this.root = root
    this.cb = cb
    root.innerHTML = `
      <div class="hud-tl panel"><div class="tier" id="h-tier"></div>
        <div class="stat-line"><span>CORES</span><b id="h-cores">0</b></div>
        <div class="stat-line"><span>KILLS</span><b id="h-kills">0</b></div>
        <div class="stat-line"><span>SCORE</span><b id="h-score">0</b></div></div>
      <div class="hud-tc panel"><span id="h-players">PILOTS 0</span><span id="h-ping">— ms</span>
        <button class="btn-small interactive" id="h-leave">LEAVE</button></div>
      <div class="hud-rcs interactive">
        <button id="h-rcs" class="rcs-button" type="button" aria-pressed="false" title="Toggle reaction control system (R)">
          <span class="rcs-indicator" aria-hidden="true"></span>
          <span id="h-rcs-label">RCS: OFF</span>
          <span class="rcs-shortcut">R</span>
        </button>
      </div>
      <div class="hud-tr">
        <canvas id="h-map" width="${MAP}" height="${MAP}" class="panel"></canvas>
        <div class="panel board"><div class="board-title">LEADERBOARD</div><div id="h-board"></div></div>
      </div>
      <div class="hud-feed" id="h-feed"></div>
      <div class="hud-bars">
        <div class="bar shield"><i id="b-shield"></i><span id="t-shield"></span><em>SHIELD</em></div>
        <div class="bar cores"><i id="b-cores"></i><span id="t-cores"></span><em>CORES</em></div>
        <div class="bar energy"><i id="b-energy"></i><span id="t-energy"></span><em>ENERGY</em></div>
      </div>
      <div class="hud-upgrades panel interactive">
        <div class="up-title"><span>UPGRADES</span><span class="up-hint">press 1–8</span></div>
        <div id="h-ups"></div>
      </div>
      <div class="toast" id="h-toast"></div>
      <div class="hud-evolve hidden interactive" id="h-evolve">
        <div class="evolve-container panel">
          <div class="evolve-header">
            <div class="evolve-badge">EVOLUTION READY</div>
            <div class="evolve-title">CHOOSE YOUR SHIP CLASS</div>
            <div class="evolve-subtitle">Select one of two branching hulls for the next tier. Press [E] or [F]</div>
          </div>
          <div class="evolve-cards" id="e-cards"></div>
        </div>
      </div>
      <div class="conn-banner hidden" id="h-conn">CONNECTION LOST — RECONNECTING…</div>
      <div class="death hidden interactive" id="h-death">
        <div class="death-card panel">
          <div class="death-title">SHIP DESTROYED</div>
          <div class="death-by" id="d-by"></div>
          <div class="death-stats" id="d-stats"></div>
          <button class="btn-primary" id="d-respawn">REDEPLOY</button>
          <div class="death-note" id="d-note">You were eliminated. (Enter)</div>
        </div>
      </div>`
    this.q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!
    this.mapCtx = this.q<HTMLCanvasElement>('#h-map').getContext('2d')!

    const ups = this.q('#h-ups')
    STAT_KEYS.forEach((key, i) => {
      const row = document.createElement('button')
      row.className = 'up-row'
      row.dataset.stat = key
      row.type = 'button'
      row.innerHTML = `<span class="up-key">${i + 1}</span>
        <span class="up-main"><span class="up-name">${STAT_DEFS[key].label}</span>
        <span class="up-pips">${'<i></i>'.repeat(MAX_STAT_LEVEL)}</span></span>
        <span class="up-cost"></span><span class="up-buy">+</span>`
      row.title = STAT_DEFS[key].description
      row.addEventListener('click', () => cb.onUpgrade(key))
      ups.appendChild(row)
      this.rows.set(key, row)
    })
    this.q('#d-respawn').addEventListener('click', cb.onRespawn)
    this.q('#h-leave').addEventListener('click', cb.onLeave)
    this.q<HTMLButtonElement>('#h-rcs').addEventListener('click', cb.onToggleRcs)
  }

  show(): void {
    this.root.classList.remove('hidden')
  }
  hide(): void {
    this.root.classList.add('hidden')
  }

  private set(id: string, value: string): void {
    if (this.cache.get(id) === value) return
    this.cache.set(id, value)
    this.q(id).textContent = value
  }

  toast(msg: string): void {
    const el = this.q('#h-toast')
    el.textContent = msg
    el.classList.add('show')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 1800)
  }

  addFeed(m: FeedMessage): void {
    const feed = this.q('#h-feed')
    const div = document.createElement('div')
    div.className = `feed-item ${m.kind}`
    div.textContent = m.text
    feed.appendChild(div)
    while (feed.children.length > 5) feed.firstChild?.remove()
    setTimeout(() => div.remove(), 7000)
  }

  update(s: HudState): void {
    const me = s.self
    this.q('#h-conn').classList.toggle('hidden', s.connected)
    const rcsButton = this.q<HTMLButtonElement>('#h-rcs')
    rcsButton.classList.toggle('active', s.rcsEnabled)
    rcsButton.setAttribute('aria-pressed', String(s.rcsEnabled))
    rcsButton.disabled = !me?.alive
    this.set('#h-rcs-label', s.rcsEnabled ? 'RCS: ON' : 'RCS: OFF')
    this.set('#h-players', `PILOTS ${s.lobby?.playerCount ?? 0}/${s.lobby?.capacity ?? 0}`)
    this.set('#h-ping', `${s.ping} ms`)

    const dead = !!me && !me.alive

    this.q('#h-death').classList.toggle('hidden', !dead)
    if (dead && s.death) {
      this.set('#d-by', s.death.killerName ? `Destroyed by ${s.death.killerName}` : 'Your ship was lost')
      this.set('#d-stats', `Kills ${s.death.kills} · Score ${s.death.score}`)
    }
    if (!me) return

    this.set('#h-tier', `TIER ${me.tier} · ${me.shipName.toUpperCase()} · LIVES: ${'♥'.repeat(Math.max(0, me.lives ?? 3))}`)
    this.set('#h-cores', `${me.cores} / ${me.maxCores ?? coreCapacityForTier(me.tier)}`)
    this.set('#h-kills', String(me.kills))
    this.set('#h-score', String(me.score))

    this.bar('shield', me.shield, me.maxShield)
    this.bar('cores', me.cores, me.maxCores ?? coreCapacityForTier(me.tier))
    this.bar('energy', me.energy, me.maxEnergy)

    this.updateEvolution(me)

    const maxLevelForThisTier = maxStatLevelForTier(me.tier)
    for (const key of STAT_KEYS) {
      const row = this.rows.get(key)!
      const level = me.levels[key]
      const cost = nextUpgradeCost(me.levels, key, me.tier)
      const can = !dead && cost !== null && me.cores >= cost
      const sig = `${level}|${cost}|${can}|${maxLevelForThisTier}`
      if (this.cache.get(`up:${key}`) === sig) continue
      this.cache.set(`up:${key}`, sig)
      row.querySelectorAll<HTMLElement>('.up-pips i').forEach((p, i) => {
        p.classList.toggle('on', i < level)
        p.style.display = i < maxLevelForThisTier ? 'inline-block' : 'none'
      })
      row.querySelector('.up-cost')!.textContent = cost === null ? 'MAX' : `◆ ${cost}`
      row.classList.toggle('affordable', can)
      row.classList.toggle('maxed', cost === null)
      row.disabled = !can
    }

    if (s.lobby) {
      const sig = s.lobby.players.map((p) => `${p.id}${p.score}${p.status}`).join()
      if (this.cache.get('board') !== sig) {
        this.cache.set('board', sig)
        this.q('#h-board').innerHTML = s.lobby.players
          .filter((p) => p.status !== 'disconnected')
          .slice(0, 6)
          .map(
            (p, i) =>
              `<div class="board-row ${p.id === me.id ? 'me' : ''} ${p.status}"><span>${i + 1}. ${esc(p.name)}</span><b>${p.score}</b></div>`,
          )
          .join('')
      }
    }
    this.drawMap(s)
  }

  private updateEvolution(me: SelfSnapshot): void {
    const choices = me.alive ? me.evolutionChoices : null
    const modal = this.q('#h-evolve')
    if (!choices || choices.length < 2) {
      modal.classList.add('hidden')
      this.cache.delete('evolve')
      return
    }

    const sig = `${choices[0]}:${choices[1]}`
    if (this.cache.get('evolve') === sig) return
    this.cache.set('evolve', sig)
    modal.classList.remove('hidden')

    const container = this.q('#e-cards')
    container.innerHTML = ''

    choices.forEach((classId, idx) => {
      const def = SHIP_CLASSES[classId]
      const art = SHIP_ART[classId]
      const card = document.createElement('div')
      card.className = 'evolve-card'
      card.style.borderColor = `${def.accent}66`

      // Render sprite preview
      const canvasEl = document.createElement('canvas')
      canvasEl.width = 96
      canvasEl.height = 96
      canvasEl.className = 'evolve-preview'
      const ctx = canvasEl.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      const fileKey = `ship_${classId}` as keyof typeof ASSET_FILES
      const imgSrc = ASSET_FILES[fileKey]
      if (imgSrc) {
        const img = new Image()
        img.onload = () => {
          ctx.clearRect(0, 0, 96, 96)
          ctx.drawImage(img, 0, 0, 96, 96)
        }
        img.src = imgSrc
      } else if (art) {
        const sprite = paintHalfPattern(art.rows, art.palette)
        ctx.drawImage(sprite, 0, 0, sprite.width, sprite.height, 0, 0, 96, 96)
      }

      card.innerHTML = `
        <div class="evolve-card-top">
          <span class="evolve-hotkey">[ ${idx === 0 ? 'E' : 'F'} ]</span>
          <span class="evolve-tier-pill" style="background:${def.accent}22; color:${def.accent}; border-color:${def.accent}">TIER ${def.tier} · ${def.role.toUpperCase()}</span>
        </div>
        <div class="evolve-art-wrap"></div>
        <div class="evolve-name" style="color:${def.accent}">${def.name}</div>
        <div class="evolve-blurb">${def.blurb}</div>
        <div class="evolve-details">
          <div class="evolve-section">
            <span class="sec-label">PROS:</span> ${def.strengths.join(', ')}
          </div>
          <div class="evolve-section">
            <span class="sec-label">CONS:</span> ${def.weaknesses.join(', ')}
          </div>
        </div>
        <div class="evolve-stats">
          <div class="e-stat"><span>HULL</span><b>${def.hull}</b></div>
          <div class="e-stat"><span>SHIELD</span><b>${def.base.shieldCapacity}</b></div>
          <div class="e-stat"><span>DAMAGE</span><b>${def.base.weaponDamage}</b></div>
          <div class="e-stat"><span>SPEED</span><b>${def.base.shipSpeed}</b></div>
        </div>
        <button class="btn-primary evolve-select-btn" type="button" style="border-color:${def.accent}; box-shadow: 0 0 12px ${def.accent}44">
          EVOLVE TO ${def.name.toUpperCase()}
        </button>
      `
      card.querySelector('.evolve-art-wrap')!.appendChild(canvasEl)
      card.querySelector('.evolve-select-btn')!.addEventListener('click', () => {
        this.cb.onEvolve(classId)
      })
      container.appendChild(card)
    })
  }

  private bar(name: string, v: number, max: number): void {
    const pct = max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0
    const el = this.q(`#b-${name}`)
    const w = `${pct.toFixed(1)}%`
    if (this.cache.get(`w-${name}`) !== w) {
      this.cache.set(`w-${name}`, w)
      el.style.width = w
    }
    this.set(`#t-${name}`, `${Math.ceil(v)} / ${Math.round(max)}`)
  }

  private drawMap(s: HudState): void {
    const c = this.mapCtx
    c.clearRect(0, 0, MAP, MAP)
    c.fillStyle = 'rgba(4,10,22,0.85)'
    c.fillRect(0, 0, MAP, MAP)
    c.strokeStyle = 'rgba(77,227,255,0.12)'
    for (let i = 1; i < 4; i++) {
      c.beginPath()
      c.moveTo((MAP / 4) * i, 0)
      c.lineTo((MAP / 4) * i, MAP)
      c.moveTo(0, (MAP / 4) * i)
      c.lineTo(MAP, (MAP / 4) * i)
      c.stroke()
    }
    const sx = MAP / s.world.width
    const sy = MAP / s.world.height
    // Draw every asteroid in the world, not just nearby render/AOI asteroids.
    // Clamp marker size so small asteroids remain visible at minimap scale.
    c.fillStyle = 'rgba(166, 184, 205, 0.78)'
    for (const a of s.asteroids) {
      const x = a.x * sx
      const y = a.y * sy
      const r = Math.max(1.15, Math.min(3.2, a.radius * (sx + sy) * 0.22))
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#ff5470'
    for (const b of s.radar) c.fillRect(b.x * sx - 2, b.y * sy - 2, 4, 4)
    if (s.pose) {
      c.save()
      c.translate(s.pose.x * sx, s.pose.y * sy)
      c.rotate(s.pose.angle)
      c.fillStyle = '#4de3ff'
      c.beginPath()
      c.moveTo(0, -6)
      c.lineTo(4, 4)
      c.lineTo(-4, 4)
      c.closePath()
      c.fill()
      c.restore()
    }
  }
}
