import { test } from 'node:test'
import assert from 'node:assert/strict'
import { americanFromDecimal, decimalFromAmerican, fractionalFromDecimal, money, parlayPrice, price, returnFor } from '../src/canonical/price.js'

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
  assert.equal(returnFor(money(1000, 'USD'), price(1.909)).minor, 1910)
  assert.equal(parlayPrice([price(1.16), price(1.47)]).decimal, 1.71)
})
