import { getEventMarkets, getPlayerProps, searchEvents } from './odds.js'
import { cancelPendingBet, cashOut, editBet, getBetStatus, getCashOutOffer, listBets, listPendingApprovals, placeBet, quoteBetSlip, setAutoCashOut } from './betting.js'
import {
  getAccountProfile, getActivitySummary, getAssistantAllowance, getBalance, getLocationStatus, getPromotionTerms, getSaferGambling,
  getSelfExclusionOptions, getTransactions, listBonusBets, listPromotions, optInPromotion, setOddsFormat, setRealityCheck, setSaferGamblingLimit,
} from './account.js'
import {
  calculateReturns, convertOdds, getAlternateLines, getBetBoosts, getFutures, getLiveScores, getPriceHistory, getRacecard, listRaceMeetings, listSports, searchMarkets,
} from './sports.js'
import { gamblingHarmSupport } from './support.js'
import type { ToolDef } from './define.js'

/** Every tool, in a fixed order (MCP 2026-07-28: list results SHOULD be deterministic). */
export const TOOLS: ToolDef[] = [
  // Sports and odds
  listSports,
  searchEvents,
  getLiveScores,
  getEventMarkets,
  getAlternateLines,
  getPlayerProps,
  searchMarkets,
  getFutures,
  getPriceHistory,
  getBetBoosts,
  listRaceMeetings,
  getRacecard,
  convertOdds,
  calculateReturns,
  // Betting
  quoteBetSlip,
  placeBet,
  cancelPendingBet,
  listPendingApprovals,
  getBetStatus,
  listBets,
  getCashOutOffer,
  cashOut,
  setAutoCashOut,
  editBet,
  // Account
  getBalance,
  getAccountProfile,
  getAssistantAllowance,
  getTransactions,
  getActivitySummary,
  getLocationStatus,
  setOddsFormat,
  // Promotions
  listPromotions,
  getPromotionTerms,
  listBonusBets,
  optInPromotion,
  // Safer gambling
  getSaferGambling,
  setSaferGamblingLimit,
  setRealityCheck,
  getSelfExclusionOptions,
  gamblingHarmSupport,
] as unknown as ToolDef[]

export const toolByName = (name: string) => TOOLS.find((t) => t.name === name)
