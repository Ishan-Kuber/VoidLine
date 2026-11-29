import { isEmoteId } from '../../shared/emotes.ts'
import { LIMITS } from '../../shared/constants.ts'
import { normalizeAngle } from '../../shared/math.ts'
import type { InputCommand, JoinRequest } from '../../shared/types.ts'

const NAME_PATTERN = /^[\p{L}\p{N} _.\-]+$/u

/** Trim, collapse whitespace, and enforce length/charset. Returns null if unusable. */
export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim()
  if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax) return null
  return NAME_PATTERN.test(name) ? name : null
}

/** Never trust the wire: coerce an untrusted payload into a well-formed input or reject it. */
export function parseInput(raw: unknown): InputCommand | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const { seq, aim } = r
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return null
  if (typeof aim !== 'number' || !Number.isFinite(aim)) return null
  return {
    seq,
    up: r.up === true,
    down: r.down === true,
    left: r.left === true,
    right: r.right === true,
    aim: normalizeAngle(aim),
    fire: r.fire === true,
    rcs: r.rcs === true,
  }
}

export function parseJoin(raw: unknown): JoinRequest | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.name !== 'string') return null
  const token = typeof r.token === 'string' && r.token.length > 0 && r.token.length <= 64 ? r.token : null
  return { name: r.name, token, resume: r.resume === true }
}

/** Validate an emote id against the catalog. */
export function parseEmote(raw: unknown): string | null {
  return isEmoteId(raw) ? raw : null
}
