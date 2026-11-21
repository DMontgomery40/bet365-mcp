import { getEventMarkets, getPlayerProps, searchEvents } from './odds'
import { cancelPendingBet, cashOut, editBet, getBetStatus, getCashOutOffer, listBets, listPendingApprovals, placeBet, quoteBetSlip, setAutoCashOut } from './betting'
import {
  getAccountProfile, getActivitySummary, getAssistantAllowance, getBalance, getLocationStatus, getPromotionTerms, getSaferGambling,
  getSelfExclusionOptions, getTransactions, listBonusBets, listPromotions, optInPromotion, setOddsFormat, setRealityCheck, setSaferGamblingLimit, stopSuggestions,
} from './account'
import { getBettingReview } from './review'
import { createAlert, deleteAlert, listAlerts } from './alerts'
import {
  calculateReturns, convertOdds, getAlternateLines, getBetBoosts, getFutures, getLiveScores, getPriceHistory, getRacecard, listRaceMeetings, listSports, searchMarkets,
} from './sports'
import { gamblingHarmSupport } from './support'
import { sportsLookup, stopSportsCards } from './lookup'
import type { ToolDef } from './define'

/**
 * Every tool, in a fixed order: `tools/list` SHOULD return tools in a deterministic order across
 * requests so hosts can cache the list (https://modelcontextprotocol.io/specification/2026-07-28/server/tools#capabilities).
 */
export const TOOLS: ToolDef[] = [
  // Sports and odds
  listSports,
  sportsLookup,
  stopSportsCards,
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
  getBettingReview,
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
  stopSuggestions,
  // Alerts
  createAlert,
  listAlerts,
  deleteAlert,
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
