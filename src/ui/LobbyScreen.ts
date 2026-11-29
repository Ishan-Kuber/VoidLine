import type { JoinError, LobbyState } from '../../shared/types.ts'
import type { ConnectionStatus } from '../net/NetworkClient.ts'

const NAME_KEY = 'voidline.name'

export const JOIN_ERRORS: Record<JoinError, string> = {
  INVALID_NAME: 'Callsign must be 1–16 letters, numbers, spaces, _ . -',
  NAME_TAKEN: 'That callsign is already in the arena.',
  ROOM_FULL: 'Arena is full. Try again shortly.',
  SESSION_EXPIRED: 'Your session expired. Launch again.',
  BAD_REQUEST: 'Not connected to the server yet.',
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Full-screen lobby: callsign entry, connection status and live pilot list. */
export class LobbyScreen {
  private readonly root: HTMLElement
  private readonly input: HTMLInputElement
  private readonly button: HTMLButtonElement
  private readonly statusEl: HTMLElement
  private readonly errorEl: HTMLElement
  private readonly countEl: HTMLElement
  private readonly listEl: HTMLElement
  onJoin: ((name: string) => void) | null = null

  constructor(root: HTMLElement) {
    this.root = root
    root.innerHTML = `
      <div class="lobby-panel panel">
        <div class="logo">VOIDLINE</div>
        <div class="tagline">LAST PILOT STANDING</div>
        <div class="conn" id="lobby-conn"><span class="dot"></span><span class="conn-text">CONNECTING</span></div>
        <form class="join-form" autocomplete="off">
          <label for="lobby-name">CALLSIGN</label>
          <input id="lobby-name" maxlength="16" spellcheck="false" placeholder="Enter username" />
          <button type="submit" class="btn-primary" id="lobby-join">LAUNCH</button>
        </form>
        <div class="lobby-error" id="lobby-error"></div>
        <div class="roster-head"><span>PILOTS IN ARENA</span><span id="lobby-count">0 / 0</span></div>
        <div class="roster" id="lobby-list"></div>
        <div class="controls-hint">
          <b>W/S</b> thrust · <b>A/D</b> strafe · <b>MOUSE</b> aim · <b>LMB</b> fire · <b>1–8</b> upgrades
        </div>
      </div>`
    this.input = root.querySelector('#lobby-name')!
    this.button = root.querySelector('#lobby-join')!
    this.statusEl = root.querySelector('#lobby-conn')!
    this.errorEl = root.querySelector('#lobby-error')!
    this.countEl = root.querySelector('#lobby-count')!
    this.listEl = root.querySelector('#lobby-list')!
    try {
      this.input.value = localStorage.getItem(NAME_KEY) ?? ''
    } catch {
      /* ignore */
    }
    root.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault()
      const name = this.input.value.trim()
      try {
        localStorage.setItem(NAME_KEY, name)
      } catch {
        /* ignore */
      }
      this.onJoin?.(name)
    })
  }

  show(): void {
    this.root.classList.remove('hidden')
    this.setBusy(false)
    this.input.focus()
  }

  hide(): void {
    this.root.classList.add('hidden')
    this.input.blur()
  }

  setBusy(busy: boolean): void {
    this.button.disabled = busy
    this.button.textContent = busy ? 'LAUNCHING…' : 'LAUNCH'
  }

  setError(msg: string): void {
    this.errorEl.textContent = msg
  }

  setStatus(status: ConnectionStatus, ping: number): void {
    this.statusEl.className = `conn ${status}`
    const label = status === 'connected' ? `ONLINE · ${ping}ms` : status === 'connecting' ? 'CONNECTING…' : 'OFFLINE — RETRYING'
    this.statusEl.querySelector('.conn-text')!.textContent = label
    this.button.disabled = status !== 'connected'
  }

  setLobby(state: LobbyState): void {
    this.countEl.textContent = `${state.playerCount} / ${state.capacity}`
    this.listEl.innerHTML = state.players.length
      ? state.players
          .map(
            (p) => `<div class="roster-row ${p.status}">
              <span class="r-name">${esc(p.name)}</span>
              <span class="r-meta">T${p.tier} · ${p.score} pts</span>
              <span class="r-state">${p.status === 'alive' ? 'ACTIVE' : p.status === 'dead' ? 'DESTROYED' : 'RECONNECTING'}</span>
            </div>`,
          )
          .join('')
      : '<div class="roster-empty">No pilots yet — be the first.</div>'
  }
}
