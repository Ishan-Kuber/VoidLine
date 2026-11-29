import {
  angleDiff,
  clamp,
  forwardVec,
  normalizeAngle,
  rightVec,
  wrap,
  type WorldSize,
} from "./math.ts";

/**
 * Inertial ship physics. Pure + deterministic: the server uses it as the
 * authority and the client uses the exact same function for prediction.
 *
 * Facing and velocity are independent. Thrust accelerates along the ship's
 * local axes (forward/reverse/strafe); nothing steers velocity automatically.
 */

export interface ShipKinematics {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0 = up, clockwise positive. */
  angle: number;
}

export interface MoveInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  /** Absolute angle the pilot wants to face. */
  aim: number;
  /** RCS toggle (see RCS_HOLD / RCS_BRAKE_BOOST). */
  rcs?: boolean;
}

export interface ShipPhysicsParams {
  maxSpeed: number;
  forwardAccel: number;
  reverseAccel: number;
  strafeAccel: number;
  /** Exponential velocity damping per second. */
  drag: number;
  /** Max turn rate in rad/s. */
  maxTurnRate: number;
  /** Proportional gain for smooth mouse-facing (1/s). */
  turnSharpness: number;
  /** Thrust multiplier when the thrust opposes current motion (RCS braking assist). */
  brakeAssist: number;
}

/** RCS station-keeping: velocity decay rate (1/s) while no thrust is held and RCS is on. */
export const RCS_HOLD = 3.5;
/** RCS multiplies brake assist by this factor when RCS is on. */
export const RCS_BRAKE_BOOST = 1.5;

export function stepShip(
  s: ShipKinematics,
  input: MoveInput,
  p: ShipPhysicsParams,
  world: WorldSize,
  dt: number,
): void {
  // --- Rotation: smooth approach to the aim angle, capped by turn rate.
  const diff = angleDiff(s.angle, input.aim);
  const maxStep = p.maxTurnRate * dt;
  s.angle = normalizeAngle(
    s.angle + clamp(diff * p.turnSharpness * dt, -maxStep, maxStep),
  );

  // --- Thrust in the ship's local frame.
  let f = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  let r = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const len = Math.hypot(f, r);
  if (len > 0) {
    f /= len;
    r /= len;
    const fwd = forwardVec(s.angle);
    const rgt = rightVec(s.angle);

    // RCS assist: thrust that opposes current motion on that axis is boosted.
    const vForward = s.vx * fwd.x + s.vy * fwd.y;
    const vRight = s.vx * rgt.x + s.vy * rgt.y;
    const brake = input.rcs ? p.brakeAssist * RCS_BRAKE_BOOST : p.brakeAssist;
    let fAcc = f > 0 ? p.forwardAccel : p.reverseAccel;
    if ((f > 0 && vForward < 0) || (f < 0 && vForward > 0)) fAcc *= brake;
    let rAcc = p.strafeAccel;
    if ((r > 0 && vRight < 0) || (r < 0 && vRight > 0)) rAcc *= brake;

    s.vx += (fwd.x * f * fAcc + rgt.x * r * rAcc) * dt;
    s.vy += (fwd.y * f * fAcc + rgt.y * r * rAcc) * dt;
  }

  // --- RCS station-keeping: with RCS on and no thrust held, bleed off velocity.
  if (len === 0 && input.rcs) {
    const hold = Math.exp(-RCS_HOLD * dt);
    s.vx *= hold;
    s.vy *= hold;
  }

  // --- No passive drag: with RCS off, velocity is preserved in free flight.
  // RCS station-keeping above is the only automatic velocity damping.
  // The speed cap remains active in both flight modes.
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > p.maxSpeed) {
    const k = p.maxSpeed / speed;
    s.vx *= k;
    s.vy *= k;
  }

  // --- Integrate on the torus.
  s.x = wrap(s.x + s.vx * dt, world.width);
  s.y = wrap(s.y + s.vy * dt, world.height);
}
