const TEXT: Record<string, string> = {
  INSUFFICIENT_CORES: 'Not enough Cores',
  MAX_LEVEL: 'Already at max level',
  INVALID_STAT: 'Unknown attribute',
  DEAD: 'Ship destroyed',
  NOT_IN_GAME: 'Not in game',
  OFFLINE: 'Offline',
}

/** Human-readable text for a server-side rejection code. */
export function hudErrorText(code: string): string {
  return TEXT[code] ?? code
}
