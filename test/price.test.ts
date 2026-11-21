import { test } from 'node:test'
import assert from 'node:assert/strict'
import { americanFromDecimal, decimalFromAmerican, fractionalFromDecimal, money, parlayPrice, parlayReturn, parsePrice, price, priceFromAmerican, priceFromFractional, returnFor, samePrice, shorterThan } from '../src/canonical/price'

test('odds conversions', () => {
  assert.equal(americanFromDecimal(2.5), '+150')
  assert.equal(americanFromDecimal(1.91), '-110')
  assert.equal(decimalFromAmerican('-110'), 1.91)
  assert.equal(decimalFromAmerican('+150'), 2.5)
  assert.equal(fractionalFromDecimal(2.5), '3/2')
  assert.equal(fractionalFromDecimal(1.91), '10/11')
})

test('money is integer minor units, and returns round down to the cent', () => {
  assert.equal(money(1050, 'USD').display, '$10.50')
  assert.equal(money(-5, 'GBP').display, '-£0.05')
  assert.throws(() => money(10.5, 'USD'))
  assert.equal(returnFor(money(1000, 'USD'), price(1.909)).minor, 1909) // 19.09: a decimal price is paid as given, not rounded up to 1.91 first
  assert.equal(returnFor(money(10_000, 'GBP'), price(1.925)).minor, 19_250)
  assert.equal(parlayPrice([price(1.16), price(1.47)]).decimal, 1.71)
})

test('payouts come from the true price, not from the rounded one shown', () => {
  const gbp = (minor: number) => money(minor, 'GBP')
  // 1/3 shows as 1.33 but pays a third of the stake.
  assert.equal(priceFromFractional('1/3').decimal, 1.33)
  assert.equal(returnFor(gbp(10_000), priceFromFractional('1/3')).minor, 13_333)
  assert.equal(returnFor(gbp(10_000), priceFromFractional('8/13')).minor, 16_153)
  assert.equal(returnFor(gbp(10_000), priceFromFractional('100/30')).minor, 43_333)
  // -110 pays 100/110 of the stake: $19.09 on $10, not the $19.10 that 1.91 would give.
  assert.equal(priceFromAmerican('-110').decimal, 1.91)
  assert.equal(returnFor(money(1000, 'USD'), priceFromAmerican('-110')).minor, 1909)
  assert.equal(returnFor(money(1000, 'USD'), priceFromAmerican('+150')).minor, 2500)
})

test('very short prices are prices, not errors', () => {
  const p = priceFromFractional('1/200')
  assert.equal(p.decimal, 1.005)
  assert.equal(p.american, '-20000')
  assert.equal(returnFor(money(10_000, 'GBP'), p).minor, 10_050)
  assert.equal(returnFor(money(10_000, 'GBP'), priceFromFractional('1/500')).minor, 10_020)
  assert.equal(price(1.005).decimal, 1.005)
})

test('a parlay pays the stake times every true leg price, rounded down once', () => {
  assert.equal(parlayReturn(money(1000, 'USD'), [price(1.16), price(1.47)]).minor, 1705) // 17.052
  assert.equal(parlayReturn(money(100_000, 'USD'), Array.from({ length: 5 }, () => price(1.91))).minor, 2_541_949) // 1000 × 1.91^5 = 25,419.49...
  assert.equal(parlayReturn(money(1000, 'USD'), [priceFromAmerican('-110'), priceFromAmerican('-110')]).minor, 3644) // 10 × (21/11)² = 36.446
  const twenty = Array.from({ length: 20 }, () => priceFromFractional('10/11'))
  assert.equal(parlayReturn(money(100, 'GBP'), twenty).minor, 41_355_396, 'twenty legs, exactly: 100 × 21^20 / 11^20 = 41,355,396.4...')
  // At the edge of what a number holds exactly (Number.MAX_SAFE_INTEGER = 9,007,199,254,740,991),
  // a return is exact; past it, it is refused rather than rounded.
  const sevens = (n: number) => Array.from({ length: n }, () => price(7))
  assert.equal(parlayReturn(money(5, 'GBP'), sevens(18)).minor, 8_142_067_989_552_245) // 5 × 7^18
  assert.throws(() => parlayReturn(money(6, 'GBP'), sevens(18)), RangeError) // 9,770,481,587,462,694
  assert.throws(() => parlayReturn(money(11, 'GBP'), sevens(19)), /125387847039104573 minor units is too large/)
  assert.equal(returnFor(money(6_004_799_503_160_661, 'GBP'), priceFromFractional('1/2')).minor, Number.MAX_SAFE_INTEGER)
  assert.throws(() => returnFor(money(6_004_799_503_160_662, 'GBP'), priceFromFractional('1/2')), RangeError)
  assert.throws(() => money(Number.MAX_SAFE_INTEGER + 1, 'GBP'), RangeError)
})

test('prices compare by their true value, and odds read as people write them', () => {
  assert.equal(samePrice(priceFromFractional('10/11'), priceFromAmerican('-110')), true)
  assert.equal(samePrice(priceFromFractional('10/11'), price(1.91)), false) // both show 1.91; they are not the same price
  assert.equal(shorterThan(priceFromFractional('10/11'), price(1.91)), true)
  assert.equal(parsePrice('6/4')?.american, '+150')
  assert.equal(parsePrice('-120')?.exact, 'american')
  assert.equal(parsePrice('2.5')?.decimal, 2.5)
  assert.equal(parsePrice('evens'), null)
  assert.equal(parsePrice('0/1'), null)
})
