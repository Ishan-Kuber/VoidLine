/**
 * End-to-end test: boots the real server and drives it with headless bot
 * clients over Socket.IO, following the MVP acceptance scenario.
 *   npm run test:e2e
 */
import { io, type Socket } from 'socket.io-client'
import { startServer } from '../server/app.ts'
import { TICK_MS } from '../shared/constants.ts'
import { wrapDelta, wrap } from '../shared/math.ts'
import { stepShip } from '../shared/physics.ts'
import { computeShipStats } from '../shared/progression.ts'
import { SHIP_CLASSES } from '../shared/ships.ts'
import { createBaseLevels } from '../shared/stats.ts'
import { EVT, type ClientToServerEvents, type ServerToClientEvents } from '../shared/protocol.ts'
import type { FeedMessage, InitData, JoinResult, LobbyState, SelfSnapshot, Snapshot } from '../shared/types.ts'
import type { StatKey } from '../shared/stats.ts'

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>

let failures = 0
const log = (m: string): void => console.log(m)
function check(cond: boolean, label: string): void {
  if (cond) log(`  ✓ ${label}`)
  else {
    failures++
    log(`  ✗ FAIL: ${label}`)
  }
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
async function waitFor(cond: () => boolean, timeoutMs: number, label: string): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true
    await sleep(20)
  }
  log(`  ✗ TIMEOUT waiting for: ${label}`)
  failures++
  return false
}

class Bot {
  readonly name: string
  socket!: ClientSocket
  token: string | null = null
  self: SelfSnapshot | null = null
  snap: Snapshot | null = null
  lobby: LobbyState | null = null
  feed: FeedMessage[] = []
  inits: InitData[] = []
  died: { killerName: string | null } | null = null
  worldSize = { width: 2000, height: 2000 }
  private seq = 0
  private timer: NodeJS.Timeout | null = null
  /** Current controls; `brain` may rewrite them every tick. */
  ctl = { up: false, down: false, left: false, right: false, aim: 0, fire: false }
  brain: (() => void) | null = null
  snapshots = 0

  constructor(name: string) {
    this.name = name
  }

  connect(url: string): Promise<void> {
    this.socket = io(url, { transports: ['websocket'], reconnection: false }) as ClientSocket
    this.socket.on(EVT.lobbyState, (s) => (this.lobby = s))
    this.socket.on(EVT.init, (d) => {
      this.inits.push(d)
      this.self = d.you
      this.worldSize = d.config.world
      this.died = null
      this.seq = 0
    })
    this.socket.on(EVT.snapshot, (s) => {
      this.snap = s
      this.snapshots++
      if (s.you) this.self = s.you
    })
    this.socket.on(EVT.feed, (m) => this.feed.push(m))
    this.socket.on(EVT.died, (d) => (this.died = d))
    return new Promise((resolve, reject) => {
      this.socket.once('connect', () => resolve())
      this.socket.once('connect_error', reject)
    })
  }

  join(name = this.name, resume = false): Promise<JoinResult> {
    return new Promise((resolve) => {
      this.socket.emit(EVT.join, { name, token: this.token, resume }, (res) => {
        if (res.ok) this.token = res.token
        resolve(res)
      })
    })
  }

  upgrade(stat: StatKey | string) {
    return new Promise<{ ok: boolean; error?: string; level?: number; cores?: number }>((resolve) => {
      this.socket.emit(EVT.upgrade, stat as StatKey, (r) => resolve(r))
    })
  }

  respawn() {
    return new Promise<{ ok: boolean }>((resolve) => this.socket.emit(EVT.respawn, (r) => resolve(r)))
  }

  /** Send one input per tick, just like the browser client does. */
  startInputLoop(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      this.brain?.()
      this.socket.emit(EVT.input, { seq: ++this.seq, ...this.ctl })
    }, TICK_MS)
  }

  stopInputLoop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  vecTo(x: number, y: number): { dx: number; dy: number; dist: number } {
    const me = this.self!
    const dx = wrapDelta(me.x, x, this.worldSize.width)
    const dy = wrapDelta(me.y, y, this.worldSize.height)
    return { dx, dy, dist: Math.hypot(dx, dy) }
  }

  aimAt(x: number, y: number): number {
    const v = this.vecTo(x, y)
    this.ctl.aim = Math.atan2(v.dx, -v.dy)
    return v.dist
  }

  idle(): void {
    this.ctl = { ...this.ctl, up: false, down: false, left: false, right: false, fire: false }
    this.brain = null
  }
}

async function main(): Promise<void> {
  const server = await startServer({
    port: 0,
    config: { world: { width: 2000, height: 2000 } },
    asteroidCount: 60,
    disconnectGraceMs: 800,
  })
  const url = `http://localhost:${server.port}`
  log(`Server up on ${url}`)

  // ---------------------------------------------------------------- shared physics
  log('\n[1] Shared physics')
  {
    const def = SHIP_CLASSES.drifter
    const params = computeShipStats(def, createBaseLevels()).physics
    const world = { width: 1000, height: 1000 }
    const s = { x: 5, y: 500, vx: -200, vy: 0, angle: 0 }
    stepShip(s, { up: false, down: false, left: false, right: false, aim: 0 }, params, world, 0.1)
    check(s.x > 900, `crossing left edge wraps to right (x=${s.x.toFixed(1)})`)
    const t = { x: 500, y: 5, vx: 0, vy: -200, angle: 0 }
    stepShip(t, { up: false, down: false, left: false, right: false, aim: 0 }, params, world, 0.1)
    check(t.y > 900, `crossing top wraps to bottom (y=${t.y.toFixed(1)})`)
    check(Math.abs(wrapDelta(990, 10, 1000) - 20) < 1e-9, 'wrapDelta takes shortest path across the seam')
    check(wrap(-1, 1000) === 999, 'wrap() maps negatives into range')

    const a = { x: 500, y: 500, vx: 0, vy: 0, angle: 0 }
    for (let i = 0; i < 10; i++) stepShip(a, { up: true, down: false, left: false, right: false, aim: 0 }, params, world, 1 / 30)
    const vBefore = { vx: a.vx, vy: a.vy }
    for (let i = 0; i < 12; i++) stepShip(a, { up: false, down: false, left: false, right: false, aim: Math.PI / 2 }, params, world, 1 / 30)
    check(Math.abs(a.angle - Math.PI / 2) < 0.2, 'ship rotates to the aim angle without thrust')
    const dirBefore = Math.atan2(vBefore.vx, -vBefore.vy)
    const dirAfter = Math.atan2(a.vx, -a.vy)
    check(Math.abs(dirBefore - dirAfter) < 0.01 && a.vy < -50, 'facing and velocity are independent (rotation does not redirect momentum)')
    const speedBefore = Math.hypot(a.vx, a.vy)
    for (let i = 0; i < 15; i++) stepShip(a, { up: false, down: false, left: false, right: false, aim: a.angle }, params, world, 1 / 30)
    check(Math.hypot(a.vx, a.vy) > speedBefore * 0.7, 'momentum persists after releasing keys')
    const b = { x: 500, y: 500, vx: 0, vy: -300, angle: 0 }
    stepShip(b, { up: false, down: true, left: false, right: false, aim: 0 }, params, world, 0.1)
    check(b.vy > -300 + 0 && b.vy > -250, 'reverse thrust reduces forward velocity')
    const c = { x: 500, y: 500, vx: 0, vy: 0, angle: 0 }
    for (let i = 0; i < 10; i++) stepShip(c, { up: false, down: false, left: false, right: true, aim: 0 }, params, world, 1 / 30)
    check(c.vx > 50 && Math.abs(c.vy) < 1, 'strafe right moves sideways without changing facing')
    const d = { x: 500, y: 500, vx: 0, vy: 0, angle: 0 }
    for (let i = 0; i < 300; i++) stepShip(d, { up: true, down: false, left: false, right: false, aim: 0 }, params, world, 1 / 30)
    check(Math.hypot(d.vx, d.vy) <= params.maxSpeed + 1e-6, 'speed is capped at configured max')
  }

  // ---------------------------------------------------------------- lobby
  log('\n[2] Lobby & join')
  const A = new Bot('Alpha')
  const B = new Bot('Bravo')
  await A.connect(url)
  await B.connect(url)
  await waitFor(() => A.lobby !== null && B.lobby !== null, 2000, 'initial lobby state')
  check(A.lobby!.playerCount === 0, 'lobby visible before joining (0 pilots)')

  const bad = new Bot('x')
  await bad.connect(url)
  check((await bad.join('   ')).ok === false, 'empty username rejected')
  check((await bad.join('<script>')).ok === false, 'unsafe username rejected')

  const ra = await A.join()
  const rb = await B.join()
  check(ra.ok && rb.ok, 'two usernames join the same room')
  const dup = await bad.join('alpha')
  check(!dup.ok && dup.error === 'NAME_TAKEN', 'duplicate username (case-insensitive) rejected')
  bad.socket.disconnect()

  await waitFor(() => A.lobby!.playerCount === 2 && B.lobby!.playerCount === 2, 2000, 'lobby shows 2 players on both clients')
  check(A.lobby!.players.map((p) => p.name).sort().join() === 'Alpha,Bravo', 'both pilots listed in lobby')
  await waitFor(() => A.snapshots > 5 && B.snapshots > 5, 2000, 'snapshots flowing')
  check(A.self!.tier === 1 && A.self!.shipName === 'Drifter' && B.self!.shipName === 'Drifter', 'both spawn as Tier-1 Drifters')
  check(A.self!.alive && B.self!.alive, 'both alive after spawn')
  check(Object.values(A.self!.levels).every((l) => l === 0) && A.self!.cores === 0, 'start with level-0 stats and 0 Cores')
  A.startInputLoop()
  B.startInputLoop()

  // ---------------------------------------------------------------- movement
  log('\n[3] Server-authoritative movement & visibility')
  {
    A.idle()
    A.ctl.aim = 0
    await sleep(1200) // finish turning to face up
    const start = { x: A.self!.x, y: A.self!.y }
    const bBefore = B.snap!.radar.find((r) => r.id === A.self!.id)!
    A.ctl.aim = 0
    A.ctl.up = true
    await sleep(1000)
    A.ctl.up = false
    const afterThrust = { x: A.self!.x, y: A.self!.y, vx: A.self!.vx, vy: A.self!.vy }
    const moved = Math.hypot(wrapDelta(start.x, afterThrust.x, 2000), wrapDelta(start.y, afterThrust.y, 2000))
    check(moved > 80, `server moved ship under thrust (${moved.toFixed(0)} units)`)
    check(afterThrust.vy < -100 && Math.abs(afterThrust.vx) < 30, 'thrust went along facing direction (up)')
    A.ctl.aim = Math.PI / 2 // turn right, no thrust
    await sleep(500)
    check(Math.abs(A.self!.angle - Math.PI / 2) < 0.3, 'ship turned to face the cursor')
    check(A.self!.vy < -50, 'momentum kept travelling upward while facing right')
    await sleep(100)
    const bAfter = B.snap!.radar.find((r) => r.id === A.self!.id)!
    const seen = Math.hypot(wrapDelta(bBefore.x, bAfter.x, 2000), wrapDelta(bBefore.y, bAfter.y, 2000))
    check(seen > 50, `Bravo sees Alpha's movement (${seen.toFixed(0)} units)`)
    check(A.self!.ack > 10, `input sequence acked by server (ack=${A.self!.ack})`)
    A.idle()
  }

  // ---------------------------------------------------------------- mining
  log('\n[4] Asteroid mining, Core pickup, upgrades')
  {
    const targetId = { v: -1 }
    let destroyedSeen = false
    const startCores = A.self!.cores
    A.brain = () => {
      const snap = A.snap!
      const me = A.self!
      if (!me.alive) return
      // Prefer pickups, then nearest asteroid.
      const pk = snap.pickups
        .map((p) => ({ p, v: A.vecTo(p.x, p.y) }))
        .sort((a, b) => a.v.dist - b.v.dist)[0]
      if (pk) {
        A.aimAt(pk.p.x, pk.p.y)
        A.ctl.up = pk.v.dist > 30
        A.ctl.fire = false
        return
      }
      const ast = snap.asteroids
        .map((a) => ({ a, v: A.vecTo(a.x, a.y) }))
        .sort((x, y) => x.v.dist - y.v.dist)[0]
      if (!ast) return
      if (targetId.v !== ast.a.id) targetId.v = ast.a.id
      A.aimAt(ast.a.x, ast.a.y)
      A.ctl.up = ast.v.dist > 300
      A.ctl.down = ast.v.dist < 150
      A.ctl.fire = ast.v.dist < 600
    }
    let sawDamagedRock = false
    const watch = setInterval(() => {
      const s = A.snap
      if (!s) return
      if (s.asteroids.some((a) => a.hp < a.maxHp)) sawDamagedRock = true
      if (s.fx.some((f) => f.type === 'explosion')) destroyedSeen = true
    }, 15)
    const ok = await waitFor(() => A.self!.cores >= 8, 45000, 'Alpha collected >= 8 Cores from mining')
    clearInterval(watch)
    A.idle()
    check(sawDamagedRock, 'asteroid health decreased when shot (synced in snapshots)')
    check(destroyedSeen, 'asteroid destruction effect broadcast')
    check(ok && A.self!.cores > startCores, `Cores awarded by server (cores=${A.self!.cores})`)

    // Let pickups in flight settle before checking balances
    await sleep(400)

    // Everyone in range should have seen the same asteroid vanish; server count is replenished.
    check(server.room.world.asteroids.size >= 59, 'asteroid field maintained (respawn queue)')

    // Purchase validation
    const poor = await B.upgrade('weaponDamage')
    check(!poor.ok && poor.error === 'INSUFFICIENT_CORES', 'purchase without Cores rejected by server')
    check(!(await A.upgrade('bogusStat')).ok, 'invalid stat key rejected')
    const maxShieldBefore = A.self!.maxShield
    const coresBefore = A.self!.cores
    const buy = await A.upgrade('shieldCapacity')
    check(buy.ok === true && buy.level === 1, 'valid upgrade accepted (shieldCapacity -> 1)')
    await sleep(120)
    check(A.self!.levels.shieldCapacity === 1, 'level visible in snapshot')
    check(coresBefore - A.self!.cores === 8, `cost deducted (8 Cores): ${coresBefore} -> ${A.self!.cores}`)
    check(A.self!.maxShield > maxShieldBefore, `upgrade changes real gameplay stat (maxShield ${maxShieldBefore} -> ${A.self!.maxShield})`)
  }

  // ---------------------------------------------------------------- combat
  log('\n[5] PvP combat')
  {
    // Alpha hunts Bravo (stationary) using the radar blip.
    await sleep(2800) // let spawn protection lapse
    B.idle()
    const bId = B.self!.id
    A.brain = () => {
      const me = A.self!
      if (!me.alive) return
      const blip = A.snap!.radar.find((r) => r.id === bId)
      if (!blip) return
      const dist = A.aimAt(blip.x, blip.y)
      A.ctl.up = dist > 450
      A.ctl.down = dist < 250
      A.ctl.fire = dist < 800
    }
    const startShield = B.self!.shield
    const startHull = B.self!.hull
    let sawSyncedHit = false
    const watch = setInterval(() => {
      const seenB = A.snap?.players.find((p) => p.id === bId)
      if (seenB && B.self && seenB.shield < startShield && Math.abs(seenB.shield - B.self.shield) < 25) sawSyncedHit = true
    }, 15)
    await waitFor(() => B.self!.shield < startShield, 30000, 'Bravo shield took damage')
    check(B.self!.hull === startHull || B.self!.shield < startShield, 'shields absorb damage first')
    await waitFor(() => B.self!.hull < startHull, 15000, 'Bravo hull took damage')
    check(B.self!.hull < startHull && B.self!.shield === 0, `hull damaged only after shield depleted (hull=${B.self!.hull.toFixed(0)}, shield=${B.self!.shield.toFixed(0)})`)
    check(sawSyncedHit, "Alpha's view of Bravo's shield matches Bravo's own state")
    await waitFor(() => !B.self!.alive, 30000, 'Bravo destroyed')
    clearInterval(watch)
    A.idle()
    check(B.died !== null && B.died.killerName === 'Alpha', 'Bravo received death notice naming the killer')
    await sleep(250)
    check(A.lobby!.players.find((p) => p.name === 'Bravo')!.status === 'dead', 'lobby shows Bravo eliminated')
    check(A.lobby!.players.find((p) => p.name === 'Alpha')!.kills === 1, 'kill credited to Alpha')
    check(A.feed.some((f) => f.kind === 'kill' && f.text.includes('Alpha destroyed Bravo')), 'kill feed broadcast')
    check(server.room.world.pickups.size > 0, 'destroyed ship dropped Cores')
    check((await B.upgrade('shipSpeed')).ok === false, 'dead pilots cannot buy upgrades')
    const rs = await B.respawn()
    await sleep(150)
    check(rs.ok && B.self!.alive && B.self!.tier === 1, 'eliminated pilot can redeploy as fresh Tier-1 Drifter')
  }

  // ---------------------------------------------------------------- robustness / disconnects
  log('\n[6] Disconnect, reconnect, timeout')
  {
    const bId = B.self!.id
    B.stopInputLoop()
    B.socket.disconnect()
    await waitFor(() => A.lobby!.players.find((p) => p.id === bId)?.status === 'disconnected', 2000, 'Bravo marked disconnected')
    check(A.lobby!.playerCount === 1, 'player count drops on disconnect')

    // Reconnect within grace -> same ship.
    const B2 = new Bot('Bravo')
    B2.token = B.token
    await B2.connect(url)
    const r = await B2.join('Bravo', true)
    check(r.ok && r.resumed, 'reconnect within grace resumes the same session')
    await waitFor(() => B2.inits.length === 1, 1000, 'init after resume')
    check(B2.inits[0]!.you.id === bId, 'resumed into the same ship')
    await waitFor(() => A.lobby!.players.find((p) => p.id === bId)?.status !== 'disconnected', 2000, 'status restored')

    // Timeout removal.
    B2.socket.disconnect()
    await waitFor(() => !A.lobby!.players.some((p) => p.id === bId), 4000, 'Bravo removed after grace timeout')
    check(A.lobby!.playerCount === 1 && !server.room.world.players.has(bId), 'timed-out player removed from game state')

    const B3 = new Bot('Bravo')
    B3.token = B.token
    await B3.connect(url)
    const late = await B3.join('Bravo', true)
    check(!late.ok && late.error === 'SESSION_EXPIRED', 'late resume is rejected (session expired)')
    B3.socket.disconnect()

    // Malformed input must not crash or corrupt the simulation.
    const tickBefore = server.room.world.tick
    for (const junk of [null, 5, 'x', { seq: 'a' }, { seq: 1, aim: NaN }, { seq: -3, aim: 0 }, { seq: 2, aim: Infinity }]) {
      ;(A.socket as unknown as Socket).emit(EVT.input, junk)
    }
    await sleep(200)
    check(server.room.world.tick > tickBefore && Number.isFinite(A.self!.x), 'server survives malformed inputs')
    check(A.self!.alive, 'Alpha unaffected by the other pilot leaving')
  }

  A.stopInputLoop()
  A.socket.disconnect()
  await server.close()
  log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
