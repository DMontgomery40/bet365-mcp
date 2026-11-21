// Gambling harm support. The tool doesn't look anything up: it tells the assistant to ask the
// customer what would help, then what to do for that need. The assistant does the finding itself
// (meetings near them, lines, blocking tools), with its own search.
//
// Its guide names exactly when to use it. "Help" alone must never trigger it: help with the app, a
// bet, odds or an account is not this tool, and its `notFor` says so on every endpoint.
import * as z from 'zod'
import { helplineFor } from '../jurisdiction'
import { quietSuggestions } from '../suggestions'
import { quietSportsCards } from '../sportsCards'
import { defineTool, ok } from './define'

const NEEDS = {
  urgent: 'They might be in danger or thinking about harming themselves',
  talk_now: 'Talk to someone now',
  meetings: 'Find a Gamblers Anonymous meeting, in person or online',
  block_gambling: 'Block gambling',
  take_a_break: 'Take a break from bet365',
  set_limits: 'Tighter limits on bet365',
  money_help: 'Money worries or debt',
  someone_else: "Worried about someone else's gambling",
} as const
type Need = keyof typeof NEEDS
const NeedEnum = z.enum(Object.keys(NEEDS) as [Need, ...Need[]])

/** How long someone who has used this tool goes without offers of extras or bet365's markets on sports answers. */
const QUIET_DAYS = 90

/** What the assistant should do for each need. It does the searching. */
const STEPS: Record<Need, (ctx: { signedIn: boolean; helpline: string }) => string[]> = {
  urgent: ({ helpline }) => [
    'Stay with them and take it seriously. Encourage them to contact their local emergency number or a crisis line right now.',
    'Search for the crisis line for where they are (for example 988 in the US, Samaritans 116 123 in the UK and Ireland, Lifeline 13 11 14 in Australia) and give it to them.',
    `Gambling help line: ${helpline}.`,
  ],
  talk_now: ({ helpline }) => [`Give them the gambling help line: ${helpline}. It's free and confidential.`, 'If they prefer text or chat, search for the text and chat options for where they are.'],
  meetings: () => [
    'Ask which town or postcode they are near, and whether they would rather meet in person, online or by phone.',
    'Search the official Gamblers Anonymous meeting finder for their country for meetings later today and tomorrow, and list times, places and how to join.',
    'Online and phone GA meetings run every day and work anywhere: include a few.',
  ],
  block_gambling: ({ signedIn }) => [
    signedIn ? "Offer bet365's own options: a time-out now with set_safer_gambling_limit, or self-exclusion (get_self_exclusion_options)." : "Point them to bet365's safer gambling page for a time-out or self-exclusion.",
    'Search for the national self-exclusion scheme where they are (for example GAMSTOP in the UK, BetStop in Australia, their state program in the US).',
    'Mention free blocking software (such as BetBlocker) and that many banks can block gambling payments from their app.',
  ],
  take_a_break: ({ signedIn }) => [
    signedIn ? 'Ask how long (1 to 42 days), then start it with set_safer_gambling_limit (action "time_out"). It takes effect immediately and can’t be shortened.' : "Point them to bet365's safer gambling page to take a break.",
  ],
  set_limits: ({ signedIn }) => [
    signedIn ? 'Ask what they want lowered (deposit, loss or wager limit, or assistant betting paused), then use set_safer_gambling_limit.' : "Point them to bet365's safer gambling page to set limits.",
  ],
  money_help: ({ helpline }) => ['Search for free, non-profit debt advice where they are, and steer them away from paid debt companies.', `The gambling help line can help too: ${helpline}.`],
  someone_else: ({ helpline }) => ['Search for Gam-Anon meetings and family support services where they are.', `The gambling help line also supports family and friends: ${helpline}.`],
}

export const gamblingHarmSupport = defineTool({
  name: 'gambling_harm_support', group: 'Safer gambling',
  title: 'Gambling harm support',
  guide: {
    returns:
      'What to ask a customer who is worried about gambling, then what to do for the help they choose: a help line, meetings, blocking gambling, a break, tighter limits, money worries, or support for someone else',
    when:
      "the customer says they're worried about their own or someone else's gambling, wants to stop or cut down, is chasing losses or betting money they can't afford, wants to block gambling, asks about Gamblers Anonymous, or mentions harming themselves in connection with gambling (then need \"urgent\")",
    examples: ['I think I have a gambling problem', 'I keep chasing my losses', 'how do I find a GA meeting'],
    caveats: 'Without need it returns what to ask the customer; with their answer it returns what to do, which you then carry out yourself',
    notFor: 'general help, how to use the app, a bet, odds, an account question, or the word "help" on its own',
  },
  input: z.object({
    need: NeedEnum.optional().describe('What the customer said would help, once asked. Leave it out the first time to get the options to ask about'),
    jurisdiction: z.string().max(10).optional().describe('Where they are, e.g. "GB", "US-PA", "AU", if known and not signed in'),
  }),
  output: z.object({
    need: NeedEnum.optional(),
    ask: z.array(z.object({ need: NeedEnum, label: z.string() })).optional(),
    steps: z.array(z.string()),
    helpline: z.object({ name: z.string(), phone: z.string().optional(), url: z.string().optional() }),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  async run(args, ctx) {
    // Someone worried about gambling is never offered extras, and sports answers come without
    // bet365's markets: a long quiet period, whatever happens next. Each is kept where no other
    // write can undo it (src/suggestions.ts, src/sportsCards.ts).
    await Promise.all([quietSuggestions(ctx.caller, QUIET_DAYS), quietSportsCards(ctx.caller, QUIET_DAYS)])
    const account = ctx.caller ? await ctx.providers.account.getAccount(ctx.caller).catch(() => null) : null
    const h = helplineFor(args.jurisdiction ?? account?.jurisdiction ?? null)
    const helpline = { name: h.name, phone: h.phone, url: h.url }
    const helplineText = `${h.name}${h.phone ? ` ${h.phone}` : ''}${h.url ? ` (${h.url})` : ''}`
    if (!args.need) {
      const ask = (Object.keys(NEEDS) as Need[]).map((need) => ({ need, label: NEEDS[need] }))
      const steps = ['Ask the customer, gently and in your own words, what would help most right now, then call again with their answer as `need`.']
      return ok({ ask, steps, helpline }, `${steps[0]}\nOptions:\n${ask.map((a) => `- ${a.label}`).join('\n')}`)
    }
    const steps = STEPS[args.need]({ signedIn: !!ctx.caller, helpline: helplineText })
    return ok({ need: args.need, steps, helpline }, steps.join('\n'))
  },
})
