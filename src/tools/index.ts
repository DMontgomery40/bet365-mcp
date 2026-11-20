import { getEventMarkets, getPlayerProps, searchEvents } from './odds'
import { cancelPendingBet, cashOut, getBetStatus, getCashOutOffer, listBets, placeBet, quoteBetSlip } from './betting'
import { getBalance, getSaferGambling, listPromotions, optInPromotion, setSaferGamblingLimit } from './account'
import type { ToolDef } from './define'

/** Every tool, in a fixed order (MCP 2026-07-28: list results SHOULD be deterministic). */
export const TOOLS: ToolDef[] = [
  searchEvents,
  getEventMarkets,
  getPlayerProps,
  quoteBetSlip,
  placeBet,
  cancelPendingBet,
  getBetStatus,
  listBets,
  getCashOutOffer,
  cashOut,
  getBalance,
  listPromotions,
  optInPromotion,
  getSaferGambling,
  setSaferGamblingLimit,
] as unknown as ToolDef[]

export const toolByName = (name: string) => TOOLS.find((t) => t.name === name)
