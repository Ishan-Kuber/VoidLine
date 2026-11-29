import { STAT_KEYS, type StatKey } from "../../shared/stats.ts";

export interface SampledInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  aim: number;
  fire: boolean;
  rcs: boolean;
}

/** Keyboard + mouse state. WASD thrust/strafe, mouse aims, LMB fires, 1-8 buy upgrades. */
export class InputManager {
  enabled = false;
  mouseX = 0;
  mouseY = 0;
  onUpgradeKey: ((stat: StatKey) => void) | null = null;
  /** Fires when evolution choice is picked: 0 = first choice [E], 1 = second choice [F]. */
  onEvolveKey: ((choiceIndex: number) => void) | null = null;
  onEnter: (() => void) | null = null;
  /** Fires when RCS is toggled (R key). */
  onRcsToggle: ((on: boolean) => void) | null = null;

  private readonly keys = new Set<string>();
  private mouseDown = false;
  private lastAim = 0;
  private rcs = false;

  /** Current RCS setting, shared by keyboard, HUD, and sampled network input. */
  get rcsEnabled(): boolean {
    return this.rcs;
  }

  setRcs(enabled: boolean): void {
    if (this.rcs === enabled) return;
    this.rcs = enabled;
    this.onRcsToggle?.(this.rcs);
  }

  toggleRcs(): void {
    this.setRcs(!this.rcs);
  }

  constructor(canvas: HTMLElement) {
    window.addEventListener("keydown", (e) => this.keyDown(e));
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouseDown = false;
    });
    window.addEventListener("mousemove", (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0) this.mouseDown = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private static isTyping(): boolean {
    const el = document.activeElement;
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
  }

  private keyDown(e: KeyboardEvent): void {
    if (InputManager.isTyping()) return;
    if (e.code === "Enter" && !e.repeat) this.onEnter?.();
    if (!this.enabled) return;
    if (e.code === "KeyR" && !e.repeat) {
      this.toggleRcs();
      return;
    }
    this.keys.add(e.code);
    if (e.repeat) return;
    const m = /^Digit([1-8])$/.exec(e.code);
    if (m) this.onUpgradeKey?.(STAT_KEYS[Number(m[1]) - 1]!);
    if (e.code === "KeyE") this.onEvolveKey?.(0);
    if (e.code === "KeyF") this.onEvolveKey?.(1);
  }

  /** Snapshot the controls. The ship sits at screen centre, so aim = angle from centre to cursor. */
  sample(viewW: number, viewH: number): SampledInput {
    if (!this.enabled) {
      return {
        up: false,
        down: false,
        left: false,
        right: false,
        aim: this.lastAim,
        fire: false,
        rcs: this.rcs,
      };
    }
    const dx = this.mouseX - viewW / 2;
    const dy = this.mouseY - viewH / 2;
    if (dx !== 0 || dy !== 0) this.lastAim = Math.atan2(dx, -dy);
    return {
      up: this.keys.has("KeyW"),
      down: this.keys.has("KeyS"),
      left: this.keys.has("KeyA"),
      right: this.keys.has("KeyD"),
      aim: this.lastAim,
      fire: this.mouseDown,
      rcs: this.rcs,
    };
  }
}
