// Verified support sources. Filled from docs/research/support-resources.json: only entries the
// research confirmed are here. Nothing in this file may be invented.
import type { MeetingFeed } from './meetings'

export interface Contact {
  name: string
  phone?: string
  text?: string
  chat?: string
  url?: string
  hours?: string
}

export interface JurisdictionContacts {
  gambling?: Contact
  crisis?: Contact
  debt?: Contact
  family?: Contact
  selfExclusion?: { name: string; url: string }
  meetingFinders?: { name: string; url: string }[]
}

export const SUPPORT_SOURCES: {
  meetingFeeds: MeetingFeed[]
  contacts: Record<string, JurisdictionContacts>
  blocking: { name: string; url: string; cost: string; what: string }[]
  checked: string
} = {
  meetingFeeds: [],
  contacts: {},
  blocking: [],
  checked: 'pending research',
}
