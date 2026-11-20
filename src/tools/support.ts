// Gambling harm support: one tool that asks what would actually help, then gives specific help:
// a person to talk to now, real meetings near them today and tomorrow, ways to block gambling,
// a break or limits on this account, money advice, support for family, and crisis lines.
//
// Its description names exactly when to use it. "Help" alone must never trigger it: help with the
// app, a bet, odds or an account is not this tool.
import * as z from 'zod'
import { helplineFor, rule } from '../jurisdiction'
import { SUPPORT_SOURCES, type Contact } from '../support/sources'
import { findMeetings, geocode, type SupportMeeting } from '../support/meetings'
import { defineTool, ok } from './define'

const NEEDS = {
  urgent: 'I might be in danger or thinking about harming myself',
  talk_now: 'Talk to someone now (free and confidential)',
  meetings: 'Find a Gamblers Anonymous meeting near me, or online',
  block_gambling: 'Block gambling (self-exclusion, blocking apps, bank blocks)',
  take_a_break: 'Take a break from this bet365 account',
  set_limits: 'Set tighter limits on this bet365 account',
  money_help: 'Help with money worries or debt',
  someone_else: "I'm worried about someone else's gambling",
} as const
type Need = keyof typeof NEEDS
const NeedEnum = z.enum(Object.keys(NEEDS) as [Need, ...Need[]])

const contactLine = (label: string, c?: Contact) =>
  c ? `${label}: ${c.name}${c.phone ? `, call ${c.phone}` : ''}${c.text ? `, text ${c.text}` : ''}${c.chat ? `, chat ${c.chat}` : ''}${c.url ? ` (${c.url})` : ''}${c.hours ? ` — ${c.hours}` : ''}` : null

const meetingLine = (m: SupportMeeting) =>
  `${m.localTime}: ${m.name} (${m.org})${m.inPerson && m.address ? ` at ${m.address}${m.distanceKm !== undefined ? `, ${m.distanceKm} km away` : ''}` : ''}${m.online ? `${m.inPerson ? ', also' : ''} online${m.joinUrl ? ` ${m.joinUrl}` : ''}${m.joinPhone ? `, phone ${m.joinPhone}` : ''}` : ''}`

export const gamblingHarmSupport = defineTool({
  name: 'gambling_harm_support',
  title: 'Gambling harm support',
  description: [
    "Support for someone harmed by gambling. Use ONLY when the customer says they're worried about their own or someone else's gambling,",
    'wants to stop or cut down, is chasing losses or betting money they can’t afford, wants to block gambling, asks about Gamblers Anonymous,',
    'or mentions harming themselves in connection with gambling (then use need "urgent").',
    'NOT for general help, how to use the app, a bet, odds, an account question, or the word "help" on its own.',
    'Call it without `need` to get the options to ask the customer which would help most; then call again with their answer.',
    'For meetings, pass `location` only if the customer gave a town, city or postcode.',
  ].join(' '),
  input: z.object({
    need: NeedEnum.optional(),
    location: z.string().max(100).optional().describe('Town, city or postcode, only as the customer gave it, for nearby meetings'),
    days: z.number().int().min(1).max(7).optional().describe('How far ahead to look for meetings (default 2: today and tomorrow)'),
    jurisdiction: z.string().max(10).optional().describe('Where they are, e.g. "GB", "US-PA", "AU", if known and not signed in'),
  }),
  output: z.object({
    need: NeedEnum.optional(),
    options: z.array(z.object({ need: NeedEnum, label: z.string() })).optional(),
    contacts: z.array(z.object({ role: z.string(), name: z.string(), phone: z.string().optional(), text: z.string().optional(), chat: z.string().optional(), url: z.string().optional(), hours: z.string().optional() })),
    meetings: z.array(z.object({ name: z.string(), org: z.string(), startsAt: z.string(), localTime: z.string(), inPerson: z.boolean(), online: z.boolean(), address: z.string().optional(), distanceKm: z.number().optional(), joinUrl: z.string().optional(), joinPhone: z.string().optional() })),
    links: z.array(z.object({ name: z.string(), url: z.string() })),
    nextSteps: z.array(z.string()),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  scope: null,
  optionalAuth: true,
  async run(args, ctx) {
    const account = ctx.caller ? await ctx.providers.account.getAccount(ctx.caller).catch(() => null) : null
    const jurisdiction = args.jurisdiction ?? account?.jurisdiction ?? null
    const local = (jurisdiction && (SUPPORT_SOURCES.contacts[jurisdiction] ?? SUPPORT_SOURCES.contacts[jurisdiction.split('-')[0]])) || {}
    const fallback = helplineFor(jurisdiction)
    const gambling: Contact = local.gambling ?? { name: fallback.name, phone: fallback.phone, url: fallback.url }
    const options = (Object.keys(NEEDS) as Need[]).map((need) => ({ need, label: NEEDS[need] }))

    // Ask first. Where the host can show a form, the customer picks; otherwise the assistant asks.
    let need = args.need
    let location = args.location
    const picked = ctx.inputResponses?.support as { action?: string; content?: { need?: Need; location?: string } } | undefined
    if (!need && picked?.action === 'accept' && picked.content?.need && picked.content.need in NEEDS) {
      need = picked.content.need
      location = location ?? picked.content.location
    }
    if (!need) {
      const form = !!(ctx.clientCapabilities?.elicitation as Record<string, unknown> | undefined)?.form
      if (form && !picked)
        return {
          inputRequired: {
            inputRequests: {
              support: {
                method: 'elicitation/create',
                params: {
                  mode: 'form',
                  message: 'What would help most right now? Everything here is free and confidential.',
                  requestedSchema: {
                    type: 'object',
                    properties: {
                      need: { type: 'string', title: 'What would help', enum: Object.keys(NEEDS), enumNames: Object.values(NEEDS) },
                      location: { type: 'string', title: 'Your town or postcode (only for nearby meetings)' },
                    },
                    required: ['need'],
                  },
                },
              },
            },
          },
        }
      const talk = contactLine('Talk to someone now', gambling)
      return ok(
        { options, contacts: [{ role: 'gambling', ...gambling }], meetings: [], links: [], nextSteps: ['Ask the customer which of the options would help most, in your own words, then call again with `need`.'] },
        `Ask the customer, gently, what would help most:\n${options.map((o) => `- ${o.label}`).join('\n')}\n${talk ?? ''}`,
      )
    }

    const contacts: { role: string; name: string; phone?: string; text?: string; chat?: string; url?: string; hours?: string }[] = []
    const links: { name: string; url: string }[] = []
    const nextSteps: string[] = []
    let meetings: SupportMeeting[] = []
    const add = (role: string, c?: Contact) => c && contacts.push({ role, ...c })
    const bet365Safer = ctx.providers.account.links(ctx.caller ?? { userId: '', scopes: [] }).saferGambling

    switch (need) {
      case 'urgent':
        add('crisis', local.crisis)
        if (!local.crisis) nextSteps.push('If they are in immediate danger, they should call their local emergency number now.')
        add('gambling', gambling)
        nextSteps.push('Stay with them in the conversation; encourage them to contact the crisis line now.')
        break
      case 'talk_now':
        add('gambling', gambling)
        add('crisis', local.crisis)
        break
      case 'meetings': {
        const near = location ? await geocode(location) : null
        const found = await findMeetings({ near: near ?? undefined, days: args.days ?? 2, includeOnline: true, limit: 12 })
        meetings = found.meetings
        for (const f of local.meetingFinders ?? []) links.push(f)
        if (!meetings.length)
          nextSteps.push(found.sourcesChecked ? 'No listed meetings in that window from the connected meeting feeds; use the meeting finders linked.' : 'Meeting times come from the official finders linked here.')
        if (location && !near) nextSteps.push(`Couldn't place "${location}"; ask for a nearby town or postcode.`)
        if (!location) nextSteps.push('For in-person meetings nearby, ask which town or postcode they are near (online meetings are listed anyway).')
        add('gambling', gambling)
        break
      }
      case 'block_gambling':
        links.push({ name: 'bet365 safer gambling (self-exclusion, time-outs)', url: bet365Safer })
        if (local.selfExclusion) links.push(local.selfExclusion)
        for (const b of SUPPORT_SOURCES.blocking) links.push({ name: `${b.name} (${b.cost}): ${b.what}`, url: b.url })
        nextSteps.push('Many banks can block gambling payments on a card from their app.')
        break
      case 'take_a_break':
        nextSteps.push(ctx.caller ? 'Offer to start a time-out now with set_safer_gambling_limit (action "time_out", 1 to 42 days) if they want one; it takes effect immediately and can’t be shortened.' : 'They can take a break on bet365’s safer gambling page.')
        links.push({ name: 'bet365 safer gambling', url: bet365Safer })
        add('gambling', gambling)
        break
      case 'set_limits':
        nextSteps.push(ctx.caller ? 'Offer to lower a deposit, loss or wager limit, or pause assistant betting, with set_safer_gambling_limit.' : 'They can set limits on bet365’s safer gambling page.')
        links.push({ name: 'bet365 safer gambling', url: bet365Safer })
        break
      case 'money_help':
        add('debt', local.debt)
        add('gambling', gambling)
        if (!local.debt) nextSteps.push('A free, non-profit debt advice service in their country can help; avoid paid debt companies.')
        break
      case 'someone_else':
        add('family', local.family)
        add('gambling', gambling)
        meetings = (await findMeetings({ near: location ? ((await geocode(location)) ?? undefined) : undefined, days: args.days ?? 2, includeOnline: true, family: true, limit: 8 })).meetings
        break
    }

    const r = rule(jurisdiction)
    const head = `${NEEDS[need]}${r ? ` (${r.name})` : ''}:`
    const body = [
      ...contacts.map((c) => contactLine(c.role === 'crisis' ? 'Crisis line' : c.role === 'debt' ? 'Debt advice' : c.role === 'family' ? 'Family support' : 'Gambling help', c)),
      ...meetings.map(meetingLine),
      ...links.map((l) => `${l.name}: ${l.url}`),
      ...nextSteps,
    ].filter(Boolean)
    return ok({ need, contacts, meetings, links, nextSteps }, [head, ...body].join('\n'))
  },
})
