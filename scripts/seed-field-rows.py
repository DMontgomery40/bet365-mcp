# Seeds src/canonical/fieldRows.ts from docs/research/bet365-fields.json (run once; the output is then curated by hand).
# Usage: npx tsx scratch-walk-to-paths && python3 scripts/seed-field-rows.py
import json, re
from urllib.parse import urlparse
research = json.load(open('docs/research/bet365-fields.json'))
paths = [l.split('\t') for l in open('scratch/paths.tsv').read().strip().split('\n')]
M = {
 'account.id':['Account.accountId'], 'account.username':['Account.displayName'], 'account.regionCode':['Account.jurisdiction'], 'account.countryCode':['Account.jurisdiction'],
 'account.oddsFormat':['Account.oddsFormat'], 'account.status':['Account.status'], 'account.kycStatus':['Account.verified'],
 'balance.total':['Balance.total'], 'balance.spendable':['Balance.total'], 'balance.withdrawable':['Balance.withdrawable'], 'balance.bonusBets':['Balance.bonusBets'],
 'balance.currency':['Balance.currency','Account.currency','Money.currency'], 'balance.updatedAt':['Balance.updatedAt'],
 'event.id':['Event.id','QuotedLeg.eventId','Selection.eventId'], 'event.name':['Event.name','QuotedLeg.eventName'], 'event.participants':['Event.home','Event.away','Event.home.name','Event.away.name'],
 'event.sportId':['Event.sport'], 'event.competition':['Event.league','Event.league.name'], 'event.startTime':['Event.startsAt','QuotedLeg.startsAt'], 'event.status':['Event.status','QuotedLeg.inPlay','Market.inPlay'],
 'event.score':['Event.inPlay.score'], 'event.clock':['Event.inPlay.clock','Event.inPlay.period'], 'event.feedRef':['Event.deepLink'],
 'market.id':['Market.id','Selection.marketId','QuotedLeg.marketId'], 'market.name':['Market.name'], 'market.key':['Market.type'], 'market.period':['Market.period'], 'market.line':['Market.line'], 'market.isMain':['Market.isMainLine'],
 'selection.id':['Selection.id','QuoteRequest.legs[].selectionId','QuotedLeg.selectionId'], 'selection.name':['Selection.name','Selection.label','QuotedLeg.label'], 'selection.side':['Selection.side'], 'selection.line':['Selection.line'],
 'selection.isSuspended':['Selection.status','Market.status'], 'selection.player':['Market.player','Market.player.name','Market.player.id','Market.stat'],
 'price.fractional':['Price.fractional'], 'price.decimal':['Price.decimal'], 'price.american':['Price.american'], 'price.base':['Quote.boost.boostedPrice'],
 'leg.odds':['QuotedLeg.price','Selection.price'], 'slip.legs':['QuoteRequest.legs','Quote.legs'], 'slip.betType':['QuoteRequest.betType','Quote.betType','Bet.betType','QuoteRequest.systemName','QuoteRequest.roundRobinSizes'],
 'slip.sameGameGroup':['Market.sameGameParlayEligible'], 'slip.id':['Quote.quoteId'], 'slip.status':['Quote.status'], 'slip.stakeLimits':['Quote.stakePerBet'],
 'request.stake':['QuoteRequest.stake','Quote.totalStake'], 'request.expectedReturn':['Quote.potentialReturn'], 'request.useBonusBets':['QuoteRequest.bonusBetId','Quote.bonusBet','Quote.bonusBet.id'], 'request.channel':['Bet.channel'],
 'receipt.betRef':['Bet.reference','Bet.betId'], 'receipt.totalStake':['Bet.stake'], 'receipt.acceptedPrice':['Bet.price'], 'receipt.potentialReturn':['Bet.potentialReturn'], 'receipt.placedAt':['Bet.placedAt'],
 'bet.status':['Bet.status'], 'bet.returns':['Bet.returned'], 'bet.legs[].result':['Bet.legs[].result'], 'bet.settledAt':['Bet.settledAt'],
 'cashOut.available':['CashOutOffer.available','Bet.cashOut.available','Market.cashOutEligible'], 'cashOut.value':['CashOutOffer.amount','Bet.cashOut.amount','Bet.cashOut'], 'cashOut.partialAvailable':['CashOutOffer.partialAllowed'], 'cashOut.partialAmount':['CashOutOffer.minPartialStake'], 'cashOut.result':['CashOutOffer.reason'],
 'promo.name':['Promotion.title'], 'promo.type':['Promotion.type'], 'promo.claim':['Promotion.optInRequired','Promotion.optedIn'], 'promo.minOdds':['Promotion.terms.minOdds','BonusBet.minOdds'], 'promo.qualifyingStake':['Promotion.terms.maxStake'],
 'promo.reward':['Promotion.description'], 'promo.exclusions':['Promotion.terms.summary','Promotion.terms'], 'bonusBet.expiresAt':['BonusBet.expiresAt','Promotion.terms.expiresAt'], 'bonusBet.stakeReturned':['BonusBet.stakeReturned','Quote.bonusBet.stakeReturned'], 'bonusBet.eligibility':['BonusBet.betTypes'],
 'boost.terms':['Quote.boost','Quote.boost.description','Quote.boost.extraReturn','Promotion.terms.minLegs'], 'earlyPayout.trigger':['Promotion.terms.sports'],
 'limits.deposit':['Limit.type','Limit.amount','SaferGambling.limits'], 'limits.pendingChange':['Limit.pending','Limit.pending.amount','Limit.pending.effectiveAt'], 'limits.loss':['Limit.period'], 'limits.wager':['Limit.used','Limit.remaining'], 'limits.time':['Limit.minutes','Limit.pending.minutes'],
 'realityCheck.intervalMinutes':['SaferGambling.realityCheckMinutes'], 'timeOut':['SaferGambling.timeOutUntil'], 'selfExclusion':['SaferGambling.selfExcluded'],
 'jurisdiction.code':['Availability.jurisdiction'], 'geo.status':['Availability.locationVerified'],
}
def conf(entry):
  b=entry['bet365']; src=b.get('source') or ''; host=urlparse(src).netloc
  if b['confidence']=='guess' or not src: return 'guess', src
  if 'bet365' in host: return 'confirmed', src
  return 'observed', src
rank={'confirmed':0,'observed':1,'guess':2}
rows={}
for e in research:
  for p in M.get(e['canonical'],[]):
    rows.setdefault(p,[]).append(e)
OURS = re.compile(r'(^Availability\.|\.display$|^Quote\.(warnings|createdAt|expiresAt|betCount)|^QuotedLeg\.inPlay|^Event\.home\.shortName|^Event\.away\.shortName|^Event\.marketCount|^SaferGambling\.helpline|^SaferGambling\.toolsUrl|^SaferGambling\.sessionStartedAt|^Promotion\.terms\.url|^Promotion\.terms\.eventIds|^Promotion\.id|^BonusBet\.id|^BonusBet\.amount|^CashOutOffer\.(offerId|betId|expiresAt)|^Quote\.boost\.id|^QuoteRequest\.(boostId|teaserPoints)|^Bet\.(legs|bonusBetUsed)$|^Selection\.(name|label)$|^Market\.selections$|^Money\.minor|^Event\.league\.id|^Event\.home\.id|^Event\.away\.id|^Quote\.bonusBet\.amount|^Bet\.cashOut$)')
out={}
for path, typ in paths:
  r={}
  hits=sorted(rows.get(path,[]), key=lambda e: rank[conf(e)[0]])
  if hits:
    c,src=conf(hits[0])
    r['bet365']={'name':hits[0]['bet365']['name'],'confidence':c, **({'source':src} if src else {})}
    al=[]
    for h in hits:
      for a in h.get('aliases',[]):
        n=a['name'].strip()
        if n and n not in al and len(n)<60: al.append(n)
    if al: r['aliases']=al[:8]
    notes=[h.get('notes','') for h in hits if h.get('notes')]
    if notes: r['note']=notes[0][:300]
  elif OURS.search(path):
    r['note']='Computed by this server; nothing to map.'
  else:
    r['note']='No public source found: bet365 to map.'
  if typ=='Money' or path.startswith('Money.'): r['transform']='money(currency): major units to minor; minorMoney if already in cents'
  if typ=='Price' or path.startswith('Price.'): r['transform']="fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  if path.endswith('At') or path.endswith('Until'): r.setdefault('transform','epochToIso if the source sends epoch seconds or ms')
  if path in ('Event.status','Bet.status','Bet.legs[].result','Account.status','Market.type','Event.sport','Selection.side','Market.period','Quote.status','Promotion.type'): r['transform']='enumMap: bet365 codes to the canonical values'
  out[path]=r
ts = "// Seeded on 2026-11-20 from docs/research/bet365-fields.json, then curated. One row per canonical\n// field (test/fields.test.ts enforces it). Confidence: confirmed = public bet365 source; observed =\n// third-party material about bet365 (odds providers, public write-ups of its web app); guess = inferred.\nimport type { FieldRow } from './fields'\n\nexport const FIELD_ROWS: Record<string, FieldRow> = " + json.dumps(out, indent=2, ensure_ascii=False) + "\n"
open('src/canonical/fieldRows.ts','w').write(ts)
from collections import Counter
print(len(out), Counter((v.get('bet365') or {}).get('confidence','none') for v in out.values()))
print(Counter(v.get('note') for v in out.values() if 'bet365' not in v).most_common(3))
