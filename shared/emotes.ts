export type EmoteGroup = 'Friendly' | 'Hostile' | 'Teamwork' | 'Taunts'

export interface EmoteDef {
  id: string
  icon: string
  label: string
  group: EmoteGroup
}

export const EMOTES: readonly EmoteDef[] = [
  { id: 'hello', icon: '👋', label: 'Hello', group: 'Friendly' },
  { id: 'good', icon: '👍', label: 'Good job', group: 'Friendly' },
  { id: 'love', icon: '❤️', label: 'Friendly', group: 'Friendly' },
  { id: 'ally', icon: '🤝', label: "Let's team up", group: 'Friendly' },
  { id: 'thanks', icon: '🙌', label: 'Thanks', group: 'Friendly' },
  { id: 'peace', icon: '🕊️', label: 'Peace', group: 'Friendly' },
  { id: 'bring', icon: '⚔️', label: 'Bring it on', group: 'Hostile' },
  { id: 'challenge', icon: '😈', label: 'Challenge accepted', group: 'Hostile' },
  { id: 'next', icon: '💀', label: "You're next", group: 'Hostile' },
  { id: 'aggro', icon: '🔥', label: 'Aggressive', group: 'Hostile' },
  { id: 'target', icon: '🎯', label: 'Target acquired', group: 'Hostile' },
  { id: 'teamup', icon: '🤝', label: 'Team up', group: 'Teamwork' },
  { id: 'help', icon: '🆘', label: 'Need help', group: 'Teamwork' },
  { id: 'follow', icon: '🚀', label: 'Follow me', group: 'Teamwork' },
  { id: 'meet', icon: '📍', label: 'Meet here', group: 'Teamwork' },
  { id: 'protect', icon: '🛡️', label: 'Protect me', group: 'Teamwork' },
  { id: 'watch', icon: '👀', label: 'Watch out', group: 'Teamwork' },
  { id: 'laugh', icon: '😂', label: 'Laugh', group: 'Taunts' },
  { id: 'clown', icon: '🤡', label: 'Clown', group: 'Taunts' },
  { id: 'skill', icon: '💀', label: 'Skill issue', group: 'Taunts' },
  { id: 'mock', icon: '🗿', label: 'Mocking', group: 'Taunts' },
  { id: 'victory', icon: '👑', label: 'Victory', group: 'Taunts' },
  { id: 'bored', icon: '🥱', label: 'Bored', group: 'Taunts' },
  { id: 'byebye', icon: '👋', label: 'Bye bye', group: 'Taunts' },
]

const BY_ID = new Map(EMOTES.map((e) => [e.id, e]))

export function isEmoteId(id: unknown): id is string {
  return typeof id === 'string' && BY_ID.has(id)
}

export function emoteIcon(id: string): string {
  return BY_ID.get(id)?.icon ?? ''
}
