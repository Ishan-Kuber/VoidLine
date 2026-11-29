import type { EventSnapshot } from '../../shared/types.ts'

let audio: AudioContext | null = null

/** Short two-tone alarm. Audio is optional, so any failure is silently ignored. */
function playAlertTone(kind: EventSnapshot['kind']): void {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const ctx = audio
    const t0 = ctx.currentTime
    const tones = kind === 'shower' ? [880, 660, 880] : [220, 180]
    tones.forEach((freq, i) => {
      const start = t0 + i * 0.22
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.21)
    })
  } catch {
    /* no audio available */
  }
}

function textFor(ev: EventSnapshot): string {
  if (ev.kind === 'quake') return '⚠ ASTEROID INSTABILITY DETECTED — HIGH ASTEROID ACTIVITY!'
  if (ev.phase === 'warn') return `☄ ASTEROID SHOWER INCOMING — SEEK COVER! ${Math.ceil(ev.remaining)}`
  if (ev.phase === 'shake') return '☄ ASTEROIDS DESTABILISING'
  return '☄ SHOWER IMPACT'
}

/** Top-centre warning for quakes and showers. Non-interactive, so it never blocks play. */
export class EventBanner {
  private readonly el: HTMLDivElement
  private lastKey = ''

  constructor() {
    this.el = document.createElement('div')
    this.el.style.cssText = [
      'position:fixed', 'top:64px', 'left:50%', 'transform:translateX(-50%)', 'padding:8px 16px',
      'background:rgba(8,12,24,0.8)', 'border:1px solid #ffc857', 'border-radius:4px',
      'font:600 13px ui-monospace,Consolas,monospace', 'letter-spacing:1px', 'pointer-events:none',
      'display:none', 'z-index:15', 'white-space:nowrap',
    ].join(';')
    document.body.appendChild(this.el)
  }

  update(ev: EventSnapshot | null): void {
    if (!ev) {
      this.el.style.display = 'none'
      this.lastKey = ''
      return
    }
    const key = `${ev.id}:${ev.phase}`
    if (key !== this.lastKey) {
      this.lastKey = key
      if (ev.phase === 'warn') playAlertTone(ev.kind)
    }
    this.el.textContent = textFor(ev)
    this.el.style.color = ev.kind === 'shower' ? '#ff9db0' : '#ffc857'
    this.el.style.borderColor = ev.kind === 'shower' ? '#ff9db0' : '#ffc857'
    this.el.style.display = 'block'
  }
}
