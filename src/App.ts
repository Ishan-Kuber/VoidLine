import { DEFAULT_CONFIG, TICK_DT } from '../shared/constants.ts'
import type { StatKey } from '../shared/stats.ts'
import type { DeathInfo } from '../shared/types.ts'
import type { ShipClassId } from '../shared/ships.ts'
import { AssetManager, gameAssetManifest } from './assets/AssetManager.ts'
import { Camera } from './core/Camera.ts'
import { GameLoop } from './core/GameLoop.ts'
import { GameClient } from './game/GameClient.ts'
import { InputManager } from './input/InputManager.ts'
import { NetworkClient } from './net/NetworkClient.ts'
import { Renderer } from './render/Renderer.ts'
import { hudErrorText } from './ui/errors.ts'
import { EmotePanel } from './ui/EmotePanel.ts'
import { EventBanner } from './ui/EventBanner.ts'
import { Hud } from './ui/Hud.ts'
import { JOIN_ERRORS, LobbyScreen } from './ui/LobbyScreen.ts'

type Mode = 'lobby' | 'playing'

/** Wires together networking, game state, rendering, input and UI. */
export class App {
  private readonly canvas: HTMLCanvasElement
  private readonly camera = new Camera(DEFAULT_CONFIG.world)
  private readonly assets = new AssetManager()
  private readonly renderer: Renderer
  private readonly input: InputManager
  private readonly game = new GameClient()
  private readonly net: NetworkClient
  private readonly lobby: LobbyScreen
  private readonly hud: Hud
  private readonly banner = new EventBanner()
  private readonly emotes = new EmotePanel()
  private mode: Mode = 'lobby'
  private death: DeathInfo | null = null
  private time = 0
  private worldKey = ''

  constructor(root: HTMLElement) {
    root.innerHTML = `<canvas id="game"></canvas><div id="hud" class="hidden"></div><div id="lobby"></div>`
    this.canvas = root.querySelector('#game')!
    this.renderer = new Renderer(this.canvas, this.assets)
    this.input = new InputManager(this.canvas)

    this.lobby = new LobbyScreen(root.querySelector('#lobby')!)
    this.hud = new Hud(root.querySelector('#hud')!, {
      onUpgrade: (s) => void this.buy(s),
      onEvolve: (c) => void this.evolve(c),
      onRespawn: () => void this.respawn(),
      onLeave: () => this.leave(),
      onToggleRcs: () => this.input.toggleRcs(),
    });

    this.net = new NetworkClient({
      status: (s) => this.lobby.setStatus(s, this.net.ping),
      lobby: (l) => {
        this.game.lobby = l
        this.lobby.setLobby(l)
      },
      init: (d) => void this.onInit(d),
      snapshot: (s) => this.game.onSnapshot(s),
      feed: (m) => this.hud.addFeed(m),
      died: (d) => (this.death = d),
      sessionLost: () => {
        this.enterLobby()
        this.lobby.setError(JOIN_ERRORS.SESSION_EXPIRED)
      },
    })

    this.lobby.onJoin = (name) => void this.join(name)
    this.input.onUpgradeKey = (s) => void this.buy(s)
    this.input.onEvolveKey = (choiceIdx) => {
      const choices = this.game.self?.evolutionChoices
      if (choices && choices[choiceIdx]) void this.evolve(choices[choiceIdx]!)
    }
    this.input.onRcsToggle = (on) => this.hud.toast(on ? 'RCS ENGAGED' : 'RCS OFF')
    this.input.onEmoteToggle = () => {
      if (this.mode === 'playing') this.emotes.toggle()
    }
    this.emotes.onPick = (id) => this.net.sendEmote(id)
    this.input.onEnter = () => {
      if (this.mode === 'playing' && this.game.self && !this.game.self.alive) void this.respawn()
    }

    window.addEventListener('resize', () => this.renderer.resize(this.camera))
    // Read-only debug handle (used by automated browser tests).
    ;(window as unknown as { __voidline: unknown }).__voidline = { game: this.game, net: this.net }
  }

  async start(): Promise<void> {
    await this.assets.load(gameAssetManifest())
    await this.renderer.init(this.camera.world)
    this.renderer.resize(this.camera)
    this.lobby.setStatus(this.net.status, 0)
    this.lobby.show()
    new GameLoop(
      TICK_DT,
      (dt) => this.fixed(dt),
      (alpha, dt) => this.frame(alpha, dt),
    ).start()
  }

  // ------------------------------------------------------------- actions

  private async join(name: string): Promise<void> {
    this.lobby.setError('')
    this.lobby.setBusy(true)
    const res = await this.net.join(name)
    if (!res.ok) {
      this.lobby.setBusy(false)
      this.lobby.setError(JOIN_ERRORS[res.error])
    }
    // On success the server's `game:init` switches us into the game (see onInit).
  }

  private async onInit(d: Parameters<GameClient['onInit']>[0]): Promise<void> {
    const key = `${d.config.world.width}x${d.config.world.height}`
    if (key !== this.worldKey) {
      this.worldKey = key
      this.camera.world = d.config.world
      await this.renderer.setWorld(d.config.world)
    }
    this.game.onInit(d)
    this.death = null
    this.mode = 'playing'
    this.input.enabled = true
    document.body.classList.add('playing')
    this.lobby.hide()
    this.hud.show()
  }

  private enterLobby(): void {
    this.mode = 'lobby'
    this.input.enabled = false
    document.body.classList.remove('playing')
    this.hud.hide()
    this.game.self = null
    this.lobby.show()
  }

  private leave(): void {
    this.net.leave()
    this.enterLobby()
  }

  private async buy(stat: StatKey): Promise<void> {
    if (this.mode !== 'playing') return
    const r = await this.net.upgrade(stat)
    if (!r.ok) this.hud.toast(hudErrorText(r.error))
  }

  private async evolve(classId: ShipClassId): Promise<void> {
    if (this.mode !== 'playing') return
    const r = await this.net.evolve(classId)
    if (r.ok) {
      this.hud.toast(`EVOLVED: ${r.shipName.toUpperCase()} (TIER ${r.tier})`)
    } else {
      this.hud.toast(hudErrorText(r.error))
    }
  }

  private async respawn(): Promise<void> {
    const r = await this.net.respawn()
    if (!r.ok && r.error !== 'ALREADY_ALIVE') this.hud.toast(hudErrorText(r.error))
  }

  // ---------------------------------------------------------------- loop

  private fixed(dt: number): void {
    if (this.mode !== 'playing') return
    const sampled = this.input.sample(this.camera.viewW, this.camera.viewH)
    this.game.fixedUpdate(dt, sampled, (cmd) => this.net.sendInput(cmd))
  }

  private frame(alpha: number, dt: number): void {
    this.time += dt
    const now = performance.now()

    if (this.mode === 'lobby') {
      this.camera.follow(this.camera.x + 28 * dt, this.camera.y + 12 * dt)
      this.renderer.renderBackdrop(this.camera)
      this.lobby.setStatus(this.net.status, this.net.ping)
      return
    }

    this.game.update(dt, now)
    const fs = this.game.frameState(alpha, now)
    const me = this.game.self
    const pose = fs.selfPose
    const focus = pose ?? this.game.lastPos
    this.camera.follow(focus.x, focus.y)

    this.renderer.render(this.camera, {
      time: this.time,
      selfId: me?.id ?? null,
      self: pose && me ? { ...pose, shield: me.shield, maxShield: me.maxShield, invulnerable: me.invulnerable, emote: me.emote, classId: me.classId } : null,
      players: fs.players,
      projectiles: fs.projectiles,
      asteroids: fs.asteroids,
      pickups: fs.pickups,
      effects: this.game.effects,
      crosshair: me?.alive ? { x: this.input.mouseX, y: this.input.mouseY } : null,
    })

    this.banner.update(this.mode === 'playing' ? this.game.event : null)
    this.emotes.tick(this.mode === 'playing', performance.now())
    this.hud.update({
      self: me,
      lobby: this.game.lobby,
      ping: this.net.ping,
      connected: this.net.status === 'connected',
      radar: this.game.radar,
      asteroids: this.game.asteroidRadar,
      pose: pose ?? { ...this.game.lastPos, angle: 0 },
      world: this.game.world,
      death: this.death,
      rcsEnabled: this.input.rcsEnabled,
    });
  }
}
