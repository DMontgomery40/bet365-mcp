// Every sport bet365 offers, not just the few a development feed carries. Tools accept any of these
// (by slug, name or common alias); list_sports shows them with live counts from the odds service.
export interface SportInfo {
  slug: string
  name: string
  aliases?: string[]
  /** Racing sports use meetings and racecards rather than fixtures. */
  racing?: boolean
}

export const SPORT_CATALOG: SportInfo[] = [
  { slug: 'soccer', name: 'Soccer', aliases: ['football (soccer)', 'premier league', 'champions league', 'mls', 'la liga', 'serie a', 'bundesliga'] },
  { slug: 'horse_racing', name: 'Horse Racing', aliases: ['horses', 'racing', 'the races'], racing: true },
  { slug: 'greyhounds', name: 'Greyhounds', aliases: ['dogs', 'greyhound racing'], racing: true },
  { slug: 'american_football', name: 'American Football', aliases: ['nfl', 'college football', 'ncaaf', 'football (american)'] },
  { slug: 'basketball', name: 'Basketball', aliases: ['nba', 'wnba', 'ncaab', 'college basketball', 'euroleague'] },
  { slug: 'baseball', name: 'Baseball', aliases: ['mlb'] },
  { slug: 'ice_hockey', name: 'Ice Hockey', aliases: ['hockey', 'nhl'] },
  { slug: 'tennis', name: 'Tennis', aliases: ['atp', 'wta', 'wimbledon', 'us open tennis'] },
  { slug: 'golf', name: 'Golf', aliases: ['pga', 'masters', 'the open', 'ryder cup'] },
  { slug: 'cricket', name: 'Cricket', aliases: ['ipl', 'test cricket', 'the ashes', 't20'] },
  { slug: 'rugby_union', name: 'Rugby Union', aliases: ['rugby', 'six nations'] },
  { slug: 'rugby_league', name: 'Rugby League', aliases: ['nrl', 'super league'] },
  { slug: 'australian_rules', name: 'Australian Rules', aliases: ['afl', 'aussie rules'] },
  { slug: 'darts', name: 'Darts', aliases: ['pdc'] },
  { slug: 'snooker', name: 'Snooker' },
  { slug: 'boxing', name: 'Boxing' },
  { slug: 'mma', name: 'MMA', aliases: ['ufc', 'mixed martial arts'] },
  { slug: 'motor_sport', name: 'Motor Sport', aliases: ['f1', 'formula 1', 'nascar', 'motogp', 'indycar'] },
  { slug: 'cycling', name: 'Cycling', aliases: ['tour de france'] },
  { slug: 'esports', name: 'Esports', aliases: ['cs2', 'counter-strike', 'league of legends', 'dota', 'valorant'] },
  { slug: 'table_tennis', name: 'Table Tennis' },
  { slug: 'volleyball', name: 'Volleyball' },
  { slug: 'beach_volleyball', name: 'Beach Volleyball' },
  { slug: 'handball', name: 'Handball' },
  { slug: 'futsal', name: 'Futsal' },
  { slug: 'badminton', name: 'Badminton' },
  { slug: 'squash', name: 'Squash' },
  { slug: 'gaelic_sports', name: 'Gaelic Sports', aliases: ['gaa', 'hurling', 'gaelic football'] },
  { slug: 'lacrosse', name: 'Lacrosse' },
  { slug: 'netball', name: 'Netball' },
  { slug: 'water_polo', name: 'Water Polo' },
  { slug: 'bandy', name: 'Bandy' },
  { slug: 'floorball', name: 'Floorball' },
  { slug: 'bowls', name: 'Bowls' },
  { slug: 'speedway', name: 'Speedway' },
  { slug: 'winter_sports', name: 'Winter Sports', aliases: ['skiing', 'biathlon', 'ski jumping'] },
  { slug: 'athletics', name: 'Athletics' },
  { slug: 'swimming', name: 'Swimming' },
  { slug: 'surfing', name: 'Surfing' },
  { slug: 'trotting', name: 'Trotting', aliases: ['harness racing'], racing: true },
  { slug: 'virtual_sports', name: 'Virtual Sports', aliases: ['virtuals'] },
  { slug: 'other', name: 'Other' },
]

const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Resolve what someone typed ("nfl", "the dogs", "F1", "Horse Racing") to a sport slug. */
export function sportFromText(text: string | undefined | null): string | undefined {
  if (!text) return undefined
  const t = n(text)
  const hit = SPORT_CATALOG.find((s) => s.slug === t.replace(/ /g, '_') || n(s.name) === t || s.aliases?.some((a) => n(a) === t))
  return hit?.slug ?? SPORT_CATALOG.find((s) => s.aliases?.some((a) => t.includes(n(a))) || t.includes(n(s.name)))?.slug
}

export const sportName = (slug: string) => SPORT_CATALOG.find((s) => s.slug === slug)?.name ?? slug.replace(/_/g, ' ')
