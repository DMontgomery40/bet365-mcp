// Matching what people say or type ("bow nicks", "niners", "man city") to real team and player
// names. Assistants pass user wording straight through, so the server is forgiving here.

export const norm = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9.+\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1))
      last = tmp
    }
  }
  return prev[b.length]
}

/** A rough sound-alike key, so speech-to-text spellings land on real names. */
export const soundKey = (s: string) =>
  norm(s)
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/cks|ks|x/g, 'ks')
    .replace(/ck|q/g, 'k')
    .replace(/(?<=[aeiou])w/g, '')
    .replace(/[aeiouy]+/g, 'a')
    .replace(/(.)\1+/g, '$1')

const TEAM_ALIASES: Record<string, string> = {
  la: 'los angeles', ny: 'new york', nyc: 'new york', sf: 'san francisco', kc: 'kansas city', tb: 'tampa bay',
  nola: 'new orleans', philly: 'philadelphia', man: 'manchester', utd: 'united', spurs: 'tottenham hotspur',
  niners: '49ers', wolves: 'wolverhampton', cavs: 'cavaliers', mavs: 'mavericks', sixers: '76ers', blues: 'chelsea',
}
const FILLER = new Set(['the', 'game', 'fc', 'afc', 'vs', 'v', 'at', 'versus', 'match', 'tonight', 'today'])

/** Does what the user said ("Bronco", "man city", "vegas") name this team? */
export function teamMatches(said: string, team: string): boolean {
  const words = norm(said)
    .split(' ')
    .flatMap((w) => (TEAM_ALIASES[w] ?? w).split(' '))
    .filter((w) => w.length > 1 && !FILLER.has(w))
  if (!words.length) return false
  const name = norm(team).split(' ')
  return words.every((w) => name.some((n) => n.startsWith(w) || (w.length >= 4 && levenshtein(w, n) <= 1)))
}

/** Best match for a spoken player name among `names`, or candidates when it's a close call. */
export function matchName(said: string, names: string[]): { name: string | null; candidates: string[] } {
  const s = norm(said)
  if (!s) return { name: null, candidates: [] }
  const exact = names.find((n) => norm(n) === s)
  if (exact) return { name: exact, candidates: [] }
  const lastOf = (n: string) => norm(n).split(' ').at(-1) ?? ''
  const containing = names.filter((n) => norm(n).includes(s) || (s.includes(lastOf(n)) && lastOf(n).length > 2))
  if (containing.length === 1) return { name: containing[0], candidates: [] }
  const pool = containing.length ? containing : names
  const key = soundKey(s)
  const scored = pool
    .map((n) => {
      const full = soundKey(n)
      const last = soundKey(n.split(' ').slice(1).join(' '))
      const d = Math.min(
        levenshtein(key, full) / Math.max(key.length, full.length),
        last ? levenshtein(key, last) / Math.max(key.length, last.length) + 0.1 : 1,
      )
      return { n, d }
    })
    .sort((a, b) => a.d - b.d)
  const [first, second] = scored
  if (!first || first.d > 0.34) return { name: null, candidates: scored.slice(0, 3).filter((x) => x.d <= 0.5).map((x) => x.n) }
  if (second && second.d - first.d < 0.08) return { name: null, candidates: [first.n, second.n] }
  return { name: first.n, candidates: [] }
}
