/**
 * requestAnimationFrame driver with a fixed-timestep accumulator.
 * `fixed(dt)` runs at a constant rate (simulation/input); `frame(alpha, dt)`
 * runs every display frame with the interpolation factor between fixed steps.
 */
export class GameLoop {
  private readonly step: number
  private readonly fixed: (dt: number) => void
  private readonly frame: (alpha: number, dt: number) => void
  private raf = 0
  private last = 0
  private acc = 0

  constructor(step: number, fixed: (dt: number) => void, frame: (alpha: number, dt: number) => void) {
    this.step = step
    this.fixed = fixed
    this.frame = frame
  }

  start(): void {
    this.last = performance.now()
    const tick = (now: number): void => {
      let dt = (now - this.last) / 1000
      this.last = now
      if (dt > 0.25) dt = 0.25 // tab was backgrounded: don't spiral
      this.acc += dt
      while (this.acc >= this.step) {
        this.fixed(this.step)
        this.acc -= this.step
      }
      this.frame(this.acc / this.step, dt)
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
  }
}
