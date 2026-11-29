/**
 * Carry forward revalidation unit tests (node:test — no DB required).
 * Run: node --test backend/tests/carryForwardRevalidation.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCarryMarginEligible,
  sumRecalculatedCarryMargin,
  resolveCombinedCarryForwardAction,
} from '../src/lib/carryForward.js';

test('TEST 1/2/4/5: equity >= holding margin passes (including equality)', () => {
  assert.equal(isCarryMarginEligible(100000, 75000), true);
  assert.equal(isCarryMarginEligible(75000, 75000), true);
  assert.equal(isCarryMarginEligible(95000, 75000), true);
});

test('TEST 3/6: equity < holding margin fails', () => {
  assert.equal(isCarryMarginEligible(60000, 75000), false);
  assert.equal(isCarryMarginEligible(74999.99, 75000), false);
});

test('TEST 4/5/10: revalidation action — no intraday work, carry positions eligible', () => {
  const reval = { revalidated: 2, carryLiquidated: 0, totalPnl: 0 };
  const intraday = { action: 'skipped', converted: 0, closed: 0, marginIncrease: 0 };
  assert.equal(resolveCombinedCarryForwardAction(reval, intraday), 'revalidated');
});

test('TEST 6: carry liquidation when equity insufficient', () => {
  const reval = { revalidated: 0, carryLiquidated: 1, totalPnl: -500 };
  const intraday = { action: 'skipped', converted: 0, closed: 0, marginIncrease: 0 };
  assert.equal(resolveCombinedCarryForwardAction(reval, intraday), 'carry_liquidated');
});

test('TEST 1/9: first intraday carry transition preserved when intraday converts', () => {
  const reval = { revalidated: 0, carryLiquidated: 0 };
  const intraday = { action: 'carried', converted: 1, closed: 0, marginIncrease: 5000 };
  assert.equal(resolveCombinedCarryForwardAction(reval, intraday), 'carried');
});

test('TEST 3: intraday liquidation when insufficient equity', () => {
  const reval = { revalidated: 0, carryLiquidated: 0 };
  const intraday = { action: 'liquidated', converted: 0, closed: 2, marginIncrease: 0 };
  assert.equal(resolveCombinedCarryForwardAction(reval, intraday), 'liquidated');
});

test('TEST 7: revalidation does not imply margin increase (sum helper only counts recalc margin)', () => {
  const candidates = [
    { carryMargin: 75000 },
    { carryMargin: 25000 },
  ];
  assert.equal(sumRecalculatedCarryMargin(candidates), 100000);
  assert.equal(isCarryMarginEligible(100000, sumRecalculatedCarryMargin(candidates)), true);
});

test('TEST 7 idempotency: repeated eligibility checks produce same result', () => {
  const holding = 75000;
  const equity = 95000;
  for (let i = 0; i < 10; i += 1) {
    assert.equal(isCarryMarginEligible(equity, holding), true);
  }
});

test('TEST 8: concurrent-safe design — resolve action is pure (no side effects)', () => {
  const reval = { revalidated: 1, carryLiquidated: 0 };
  const intraday = { action: 'skipped', converted: 0, closed: 0, marginIncrease: 0 };
  const a = resolveCombinedCarryForwardAction(reval, intraday);
  const b = resolveCombinedCarryForwardAction(reval, intraday);
  assert.equal(a, b);
  assert.equal(a, 'revalidated');
});

test('TEST 10: revalidation with existing carry + intraday skip stays revalidated not carried', () => {
  const reval = { revalidated: 3, carryLiquidated: 0 };
  const intraday = { action: 'skipped', reason: 'no_intraday_positions', converted: 0, marginIncrease: 0 };
  assert.equal(resolveCombinedCarryForwardAction(reval, intraday), 'revalidated');
  assert.notEqual(resolveCombinedCarryForwardAction(reval, intraday), 'carried');
});
