import assert from "node:assert/strict";
import { test } from "node:test";
import type { Asset, CryptoTransaction } from "@prisma/client";
import type { AssetView } from "./assetService.js";
import { comparisonDay, compareCategoryValues, loadCategoryBaselines } from "./categoryChanges.js";

const day = (date: string) => new Date(date);
const now = day("2027-01-15T12:00:00Z");
const asset = (fields: Partial<Asset> & { cryptoTransactions?: CryptoTransaction[] }) => ({
  acquisitionDate: null, createdAt: now, quantity: 1, manualValueRub: null,
  depositInterestMode: "MONTHLY", cryptoTransactions: [], ...fields,
}) as Asset & { cryptoTransactions: CryptoTransaction[] };
const trade = (type: string, quantity: number, date: string) =>
  ({ type, quantity, totalRub: 0, executedAt: day(date) }) as CryptoTransaction;
const current = (position: Asset, value: number, pricingSource: AssetView["pricingSource"]): AssetView =>
  ({ ...position, currentValueRub: value, inflationAdjustedRub: value, inflationFactor: 1, pricingSource });
const closeTo = (actual: number | null | undefined, expected: number) => {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs((actual as number) - expected) < 1e-10);
};

test("comparison dates clamp to the last calendar day of shorter months", () => {
  assert.equal(comparisonDay("2024-03-31", "MONTH"), "2024-02-29");
  assert.equal(comparisonDay("2024-02-29", "YEAR"), "2023-02-28");
  assert.equal(comparisonDay("2027-01-01", "DAY"), "2026-12-31");
});

test("positions entered today reconstruct prior deposit balances and traded quantities", async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    requests.push(input);
    if (url.hostname === "iss.moex.com") {
      const target = url.searchParams.get("till");
      assert.ok(target);
      // The next session must not be used, even if it is closer to the comparison date.
      return Response.json({ history: { columns: ["TRADEDATE", "CLOSE"], data: [
        [target, 200], ["2027-01-15", 900],
      ] } });
    }
    assert.equal(url.hostname, "api.coingecko.com");
    assert.ok(url.pathname.endsWith("/bitcoin/history"));
    assert.match(url.searchParams.get("date") ?? "", /^\d{4}-\d{2}-\d{2}$/);
    return Response.json({ market_data: { current_price: { usd: 20, rub: 1_000 } } });
  });

  const monthly = asset({ category: "DEPOSIT", acquisitionDate: day("2026-01-01"), depositCloseDate: day("2028-01-01"), manualValueRub: 1_000, depositRateAnnual: 12 });
  const maturity = asset({ category: "DEPOSIT", acquisitionDate: day("2026-01-10"), depositCloseDate: day("2028-01-10"), manualValueRub: 2_000, depositRateAnnual: 36.5, depositInterestMode: "AT_MATURITY" });
  const stock = asset({ category: "STOCK", acquisitionDate: day("2026-01-01"), ticker: "TITAN-QA", quantity: 5 });
  const crypto = asset({ category: "CRYPTO", coingeckoId: "btc", quantity: 3, cryptoTransactions: [
    trade("BUY", 2, "2026-01-10"),
    trade("BUY", 2, "2026-12-20"),
    trade("SELL", 1, "2027-01-13"),
  ] });
  const later = asset({ category: "STOCK", acquisitionDate: day("2027-01-15"), ticker: "AFTER", quantity: 1 });
  const assets = [monthly, maturity, stock, crypto, later];

  const baselines = await loadCategoryBaselines("registered-today", assets, now);
  const monthlyToday = 1_000 * 1.01 ** 12;
  const matureToday = 2_740;
  closeTo(baselines.YEAR.DEPOSIT, 3_010);
  closeTo(baselines.MONTH.DEPOSIT, 1_000 * 1.01 ** 11 + 2_678);
  closeTo(baselines.DAY.DEPOSIT, monthlyToday + matureToday - 2);
  assert.equal(baselines.YEAR.STOCK, 1_000);
  assert.equal(baselines.YEAR.CRYPTO, 2_000);
  assert.equal(baselines.DAY.CRYPTO, 3_000);
  assert.equal(requests.length, 6);
  assert.ok(requests.every((url) => !url.includes("AFTER")));

  const change = compareCategoryValues([
    current(monthly, monthlyToday, "DEPOSIT"), current(maturity, matureToday, "DEPOSIT"),
    current(stock, 1_200, "MOEX"), current(later, 100, "MOEX"), current(crypto, 3_300, "COINGECKO"),
  ], baselines);
  closeTo(change.YEAR?.DEPOSIT, (monthlyToday + matureToday) / 3_010 - 1);
  closeTo(change.MONTH?.STOCK, .3);
  closeTo(change.MONTH?.CRYPTO, .65);
  closeTo(change.DAY?.CRYPTO, .1);
  assert.equal(change.DAY?.NON_FINANCIAL, null);
});

test("a position with no acquisition date or available quote leaves its comparison unknown", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const withoutDate = asset({ category: "STOCK", ticker: "NO-DATE" });
  const withoutQuote = asset({ category: "CRYPTO", coingeckoId: "no-quote", acquisitionDate: day("2026-01-01") });
  const baseline = await loadCategoryBaselines("registered-today", [withoutDate, withoutQuote], now);
  assert.equal(baseline.YEAR.STOCK, null);
  assert.equal(baseline.YEAR.CRYPTO, null);
});
