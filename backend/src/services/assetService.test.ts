import assert from "node:assert/strict";
import { test } from "node:test";
import type { Asset } from "@prisma/client";
import { computeDepositCurrentValue } from "./assetService.js";

test("deposit interest capitalizes on monthly anniversaries, including short months", () => {
  const deposit = {
    manualValueRub: 10_000,
    depositRateAnnual: 12,
    acquisitionDate: new Date("2026-01-31"),
    depositCloseDate: new Date("2026-03-15"),
  } as Asset;
  const balance = (day: string) => computeDepositCurrentValue(deposit, new Date(day)).value;

  assert.equal(balance("2026-02-27"), 10_000);
  assert.equal(balance("2026-02-28"), 10_100);
  assert.equal(balance("2026-03-01"), 10_100);
  const maturity = 10_100 * (1 + 0.01 * 15 / 31);
  assert.equal(balance("2026-03-15"), maturity);
  assert.equal(balance("2026-04-15"), maturity);
});

test("at-maturity interest accrues evenly for each elapsed Moscow calendar day", () => {
  const deposit = {
    manualValueRub: 10_000,
    depositRateAnnual: 12,
    acquisitionDate: new Date("2025-01-01"),
    depositCloseDate: new Date("2026-01-01"),
    depositInterestMode: "AT_MATURITY",
  } as Asset;
  const balance = (date: string) => computeDepositCurrentValue(deposit, new Date(date)).value;
  assert.equal(balance("2024-12-31"), 10_000);
  assert.equal(balance("2025-01-01"), 10_000);
  assert.equal(balance("2025-03-14T20:59:59Z"), 10_000 + 1_200 * 72 / 365);
  assert.equal(balance("2025-03-14T21:00:00Z"), 10_240);
  assert.equal(balance("2025-12-31T21:00:00Z"), 11_200);
  assert.equal(balance("2026-01-01"), 11_200);
  assert.equal(balance("2026-06-01"), 11_200);
  assert.ok(computeDepositCurrentValue({ ...deposit, depositInterestMode: "MONTHLY" }, deposit.depositCloseDate!).value > 11_200);
});
