import { EMOTE_BALANCE } from '../../shared/balance.ts'
import { EMOTES, type EmoteGroup } from '../../shared/emotes.ts'

// Styles mirror the HUD panels (style.css): dark glass, cyan hairline border, mono caps headings.
const CSS = `
.vl-emote { position: fixed; right: 14px; bottom: 20px; width: 300px; padding: 10px 12px; z-index: 20;
  display: none; font: 12px/1.35 var(--mono, ui-monospace, Consolas, monospace); color: var(--text, #cfe8f5);
  background: var(--panel, rgba(7, 14, 30, 0.74)); border: 1px solid var(--line, rgba(77, 227, 255, 0.28));
  border-radius: 4px; backdrop-filter: blur(4px); box-shadow: 0 0 18px rgba(77, 227, 255, 0.08) inset; }
.vl-emote-head { display: flex; justify-content: space-between; align-items: baseline; color: var(--cyan, #4de3ff);
  letter-spacing: 2px; font-size: 11px; margin: 0 2px 8px; }
.vl-emote-head .hint { color: var(--dim, #7a93a8); letter-spacing: 0; }
.vl-emote-group { margin-bottom: 8px; }
.vl-emote-group h4 { margin: 0 2px 4px; font-size: 10px; font-weight: normal; letter-spacing: 2px; color: var(--dim, #7a93a8); }
.vl-emote-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
.vl-emote-btn { aspect-ratio: 1; padding: 0; display: flex; align-items: center; justify-content: center; font-size: 18px;
  line-height: 1; cursor: pointer; background: rgba(10, 22, 44, 0.6); border: 1px solid rgba(77, 227, 255, 0.14);
  border-radius: 3px; transition: border-color 0.12s, background 0.12s; }
.vl-emote-btn:hover:not(:disabled), .vl-emote-btn:focus-visible { outline: none; border-color: var(--cyan, #4de3ff);
  background: rgba(30, 80, 110, 0.6); }
.vl-emote-btn:disabled { opacity: 0.35; cursor: default; }
.vl-emote-caption { height: 16px; margin-top: 8px; text-align: center; letter-spacing: 0.5px; color: var(--text, #cfe8f5); }
.vl-emote-bar { height: 2px; margin-top: 4px; background: rgba(77, 227, 255, 0.12); overflow: hidden; }
.vl-emote-bar i { display: block; height: 100%; width: 0; background: var(--cyan, #4de3ff); }
`

const GROUPS: EmoteGroup[] = ['Friendly', 'Hostile', 'Teamwork', 'Taunts']

/** Icon-grid emote picker. V toggles it. It is not modal, so movement and firing keep working. */
export class EmotePanel {
  onPick: ((id: string) => void) | null = null
  private readonly root: HTMLDivElement
  private readonly buttons: HTMLButtonElement[] = []
  private readonly caption: HTMLDivElement
  private readonly bar: HTMLElement
  private open = false
  private readyAt = 0

  constructor() {
    if (!document.getElementById('vl-emote-style')) {
      const style = document.createElement('style')
      style.id = 'vl-emote-style'
      style.textContent = CSS
      document.head.appendChild(style)
    }

    this.root = document.createElement('div')
    this.root.className = 'vl-emote panel'

    const head = document.createElement('div')
    head.className = 'vl-emote-head'
    head.innerHTML = '<span>EMOTES</span><span class="hint">V to close</span>'
    this.root.appendChild(head)

    for (const group of GROUPS) {
      const wrap = document.createElement('div')
      wrap.className = 'vl-emote-group'
      const h = document.createElement('h4')
      h.textContent = group.toUpperCase()
      wrap.appendChild(h)
      const grid = document.createElement('div')
      grid.className = 'vl-emote-grid'
      for (const e of EMOTES.filter((x) => x.group === group)) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'vl-emote-btn'
        b.textContent = e.icon
        b.title = e.label
        b.dataset.emote = e.id
        const show = () => (this.caption.textContent = e.label)
        b.addEventListener('mouseenter', show)
        b.addEventListener('focus', show)
        b.addEventListener('click', () => this.pick(e.id))
        grid.appendChild(b)
        this.buttons.push(b)
      }
      wrap.appendChild(grid)
      this.root.appendChild(wrap)
    }

    this.caption = document.createElement('div')
    this.caption.className = 'vl-emote-caption'
    this.root.appendChild(this.caption)

    const track = document.createElement('div')
    track.className = 'vl-emote-bar'
    this.bar = document.createElement('i')
    track.appendChild(this.bar)
    this.root.appendChild(track)

    document.body.appendChild(this.root)
  }

  toggle(): void {
    this.setOpen(!this.open)
  }

  /** Called every frame: closes outside a game and shows the cooldown as a draining bar. */
  tick(playing: boolean, now: number): void {
    if (!playing && this.open) this.setOpen(false)
    const left = Math.max(0, this.readyAt - now)
    const cooling = left > 0
    for (const b of this.buttons) b.disabled = cooling
    this.bar.style.width = `${(left / (EMOTE_BALANCE.cooldown * 1000)) * 100}%`
  }

  private setOpen(on: boolean): void {
    this.open = on
    this.root.style.display = on ? 'block' : 'none'
    if (!on) this.caption.textContent = ''
  }

  private pick(id: string): void {
    const now = performance.now()
    if (now < this.readyAt) return
    this.readyAt = now + EMOTE_BALANCE.cooldown * 1000
    this.onPick?.(id)
    this.caption.textContent = `${EMOTES.find((e) => e.id === id)?.label ?? ''} sent`
    for (const b of this.buttons) b.blur()
  }
}
