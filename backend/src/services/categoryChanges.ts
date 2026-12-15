import type { Asset, CryptoTransaction } from "@prisma/client";
import type { AssetCategory, CategoryChanges, CategoryComparisonPeriod } from "../../../shared/types.js";
import { prisma } from "../prisma.js";
import { computeDepositCurrentValue, summarizeAssetTransactions, type AssetView } from "./assetService.js";
import { getCryptoHistoricalUnitPriceRub, resolveCoingeckoId } from "./cryptoService.js";
import { fetchMoexHistoricalUnitPriceRub } from "./moexService.js";

const periods = ["DAY", "MONTH", "YEAR"] as const;
const categories = ["DEPOSIT", "STOCK", "CRYPTO", "NON_FINANCIAL"] as const;
const calendar = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" });
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export const moscowDay = (date: Date) => calendar.format(date);

type CategoryValues = Record<AssetCategory, number | null>;
type Baselines = Record<CategoryComparisonPeriod, CategoryValues>;
type Holding = Asset & { cryptoTransactions: readonly CryptoTransaction[] };
type Valuation = { assetId: string; occurredAt: Date; amountRub: number | null };

const emptyValues = (): CategoryValues => ({ DEPOSIT: 0, STOCK: 0, CRYPTO: 0, NON_FINANCIAL: 0 });

export function comparisonDay(today: string, period: CategoryComparisonPeriod) {
  const [year, month, day] = today.split("-").map(Number);
  if (period === "DAY") return isoDay(new Date(Date.UTC(year, month - 1, day - 1)));
  const baseYear = period === "YEAR" ? year - 1 : year;
  const baseMonth = month - (period === "MONTH" ? 2 : 1);
  const lastDay = new Date(Date.UTC(baseYear, baseMonth + 1, 0)).getUTCDate();
  return isoDay(new Date(Date.UTC(baseYear, baseMonth, Math.min(day, lastDay))));
}

const quotes = new Map<string, { price: Promise<number | null>; expiresAt: number }>();
const retryAfter = 30_000;
const historicalQuoteBudget = 1_800;

setInterval(() => {
  for (const [key, quote] of quotes) if (quote.expiresAt <= Date.now()) quotes.delete(key);
}, 60 * 60 * 1_000).unref();

function marketPrice(category: "STOCK" | "CRYPTO", symbol: string, day: string, apiKey?: string | null) {
  const key = `${category}:${symbol}:${day}`;
  const cached = quotes.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.price;

  const signal = AbortSignal.timeout(historicalQuoteBudget);
  const request = category === "STOCK"
    ? fetchMoexHistoricalUnitPriceRub(symbol, new Date(day), 14, { asOf: true, signal })
    : getCryptoHistoricalUnitPriceRub(symbol, day, apiKey, signal);
  const quote = { price: request.catch(() => null), expiresAt: Date.now() + retryAfter };
  quotes.set(key, quote);
  void quote.price.then((price) => {
    if (price !== null) quote.expiresAt = Date.now() + 24 * 60 * 60 * 1_000;
  });
  return quote.price;
}

async function historicalValue(asset: Holding, day: string, valuations: Valuation[], apiKey?: string | null) {
  const opened = asset.acquisitionDate && isoDay(asset.acquisitionDate);

  if (asset.category === "STOCK" || asset.category === "CRYPTO") {
    const trades = asset.cryptoTransactions;
    const quantity = trades.length
      ? summarizeAssetTransactions(trades.filter(({ executedAt }) => moscowDay(executedAt) <= day)).netQty
      : asset.quantity;
    if (quantity <= 0 || (!trades.length && opened && opened > day)) return 0;
    if (!trades.length && !opened) return null;

    const symbol = asset.category === "STOCK" ? asset.ticker?.trim().toUpperCase() : resolveCoingeckoId(asset.coingeckoId ?? undefined);
    const price = symbol ? await marketPrice(asset.category, symbol, day, apiKey) : null;
    if (price !== null) return price * quantity;
    return !trades.length && opened === day ? asset.purchaseCostRub : null;
  }

  if (opened && opened > day) return 0;
  if (asset.category === "DEPOSIT") {
    if (!opened || asset.manualValueRub === null) return null;
    // Noon falls on the same calendar day for both deposit interest modes.
    return computeDepositCurrentValue(asset, new Date(`${day}T12:00:00Z`)).value;
  }
  if (asset.category === "NON_FINANCIAL") {
    const latest = valuations.find(({ occurredAt }) => moscowDay(occurredAt) <= day);
    if (!latest) return opened ? asset.purchaseCostRub : null;

    // Legacy edits stored the date without the amount. Only the most recent amount can be recovered.
    return latest.amountRub ?? (latest === valuations[0] ? asset.manualValueRub : null);
  }
  return null;
}

function addValue(totals: CategoryValues, category: string, value: number | null) {
  if (!Object.hasOwn(totals, category)) return;
  const key = category as AssetCategory;
  const previous = totals[key];
  totals[key] = previous !== null && value !== null && Number.isFinite(previous + value) ? previous + value : null;
}

export async function loadCategoryBaselines(userId: string, assets: readonly Holding[], now: Date, apiKey?: string | null): Promise<Baselines> {
  const today = moscowDay(now);
  const manualIds = assets.filter(({ category }) => category === "NON_FINANCIAL").map(({ id }) => id);
  const valuations = new Map<string, Valuation[]>();
  if (manualIds.length) {
    const rows = await prisma.assetEvent.findMany({
      where: {
        userId, assetId: { in: manualIds }, occurredAt: { lte: now },
        OR: [{ kind: "ASSET_ADDED" }, { kind: "ASSET_UPDATED", details: { contains: "Manual value" } }],
      },
      select: { assetId: true, amountRub: true, occurredAt: true },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    });
    for (const row of rows) {
      const timeline = valuations.get(row.assetId) ?? [];
      timeline.push(row);
      valuations.set(row.assetId, timeline);
    }
  }

  async function totalsOn(day: string) {
    const values = await Promise.all(assets.map((asset) => historicalValue(asset, day, valuations.get(asset.id) ?? [], apiKey)));
    const totals = emptyValues();
    assets.forEach(({ category }, index) => addValue(totals, category, values[index]));
    return totals;
  }

  return Object.fromEntries(await Promise.all(periods.map(async (period) => [
    period, await totalsOn(comparisonDay(today, period)),
  ]))) as Baselines;
}

export function compareCategoryValues(assets: readonly AssetView[], baselines: Baselines): CategoryChanges {
  const current = emptyValues();
  for (const asset of assets) {
    const market = asset.category === "STOCK" || asset.category === "CRYPTO";
    const value = market && asset.quantity <= 0 ? 0
      : asset.pricingSource === "MANUAL" && asset.manualValueRub === null ? null
      : asset.currentValueRub;
    addValue(current, asset.category, value);
  }

  return Object.fromEntries(periods.map((period) => [
    period,
    Object.fromEntries(categories.map((category) => {
      const previous = baselines[period][category];
      const now = current[category];
      return [category, now !== null && previous !== null && previous > 0 ? (now - previous) / previous : null];
    })),
  ])) as CategoryChanges;
}
