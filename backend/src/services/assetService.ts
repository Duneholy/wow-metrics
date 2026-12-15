import { Asset, type Prisma } from "@prisma/client";
import { CryptoTransactionType } from "../types.js";
import { getCryptoUnitPriceRub } from "./cryptoService.js";
import { getMoexUnitPriceRub } from "./moexService.js";
import { prisma } from "../prisma.js";

export type AssetView = Asset & {
  currentValueRub: number;
  inflationAdjustedRub: number;
  inflationFactor: number;
  pricingSource: "MANUAL" | "COINGECKO" | "MOEX" | "DEPOSIT";
  cryptoCostBasisRub?: number;
  stockCostBasisRub?: number;
  stockInflationAdjustedCostBasisRub?: number;
  expectedProfitInflationRub?: number | null;
  depositMaturityValueRub?: number;
};

export function summarizeAssetTransactions(
  txs: readonly { type: string; quantity: number; totalRub: number }[]
): { netQty: number; costBasisRub: number } {
  let buyQ = 0;
  let sellQ = 0;
  let buyR = 0;
  let sellR = 0;
  let dividendR = 0;
  for (const t of txs) {
    if (t.type === "BUY") {
      buyQ += t.quantity;
      buyR += t.totalRub;
    } else if (t.type === "SELL") {
      sellQ += t.quantity;
      sellR += t.totalRub;
    } else if (t.type === "DIVIDEND") {
      dividendR += t.totalRub;
    }
  }
  return { netQty: buyQ - sellQ, costBasisRub: buyR - sellR - dividendR };
}

export function assertAssetTxsNetNonNegative(txs: Array<{ type: CryptoTransactionType; quantity: number; totalRub: number }>) {
  const { netQty } = summarizeAssetTransactions(txs);
  if (netQty < -1e-6) {
    throw new Error("Transactions would leave negative crypto balance");
  }
}

export function validateTransactionTypeForAssetCategory(type: CryptoTransactionType, category: string): void {
  if (category === "CRYPTO" && type === "DIVIDEND") {
    throw new Error("Dividends are supported only for stocks");
  }
}

export function validateTransactionQuantity(type: CryptoTransactionType, quantity: number): void {
  if ((type === "BUY" || type === "SELL") && quantity <= 0) {
    throw new Error("Quantity must be positive for buy/sell");
  }
  if (type === "DIVIDEND" && quantity !== 0) {
    throw new Error("Quantity must be 0 for dividends");
  }
}

export function computeStockInflationAdjustedCostBasisFromTransactions(
  txs: Array<{ type: CryptoTransactionType; executedAt: Date; totalRub: number }>,
  priceIndex: (d: Date) => number,
  baseDate: Date
): number | null {
  const idxBase = priceIndex(baseDate);
  if (idxBase <= 0) return null;
  let sum = 0;
  let seen = false;
  for (const t of txs) {
    const idxTx = priceIndex(t.executedAt);
    if (idxTx <= 0) continue;
    const adjusted = t.totalRub * (idxBase / idxTx);
    if (t.type === "BUY") sum += adjusted;
    if (t.type === "SELL") sum -= adjusted;
    if (t.type === "DIVIDEND") sum -= adjusted;
    seen = true;
  }
  return seen ? sum : null;
}

export async function recalcAssetQuantityFromTransactions(assetId: string, db: Prisma.TransactionClient = prisma): Promise<void> {
  const txs = await db.cryptoTransaction.findMany({ where: { assetId } });
  const { netQty } = summarizeAssetTransactions(txs as any);
  await db.asset.update({
    where: { id: assetId },
    data: { quantity: Math.max(0, netQty) },
  });
}

export function stripCryptoTransactions<T extends Asset & { cryptoTransactions?: unknown }>(row: T): Asset {
  const { cryptoTransactions: _omit, ...rest } = row;
  return rest as Asset;
}

export function computeCryptoInflationFromTransactions(
  txs: Array<{ executedAt: Date; totalRub: number }>,
  priceIndex: (d: Date) => number,
  currentValueRub: number,
  asOf: Date
): { inflationFactor: number; inflationAdjustedRub: number } | null {
  const idxNow = priceIndex(asOf);
  let sumW = 0;
  let sumWeightedFactor = 0;
  for (const t of txs) {
    const w = Math.abs(Number(t.totalRub));
    if (w <= 0) continue;
    const idxTx = priceIndex(t.executedAt);
    if (idxTx <= 0 || idxNow <= 0) continue;
    sumWeightedFactor += w * (idxNow / idxTx);
    sumW += w;
  }
  if (sumW > 0 && sumWeightedFactor > 0) {
    const F = sumWeightedFactor / sumW;
    return { inflationFactor: F, inflationAdjustedRub: F > 0 ? currentValueRub / F : currentValueRub };
  }
  return null;
}

export function inflationBaseDateForAsset(asset: Asset): Date {
  if (asset.category === "DEPOSIT") {
    return asset.acquisitionDate ?? asset.createdAt;
  }
  if (asset.category === "NON_FINANCIAL") {
    return asset.acquisitionDate ?? asset.createdAt;
  }
  return asset.acquisitionDate ?? asset.createdAt;
}

const depositCalendar = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" });
const dayMs = 86_400_000;

export function computeDepositCurrentValue(asset: Asset, now = new Date()): { value: number; valuationDate: Date } {
  const principal = asset.manualValueRub ?? 0;
  const annualRate = (asset.depositRateAnnual ?? 0) / 100;
  const start = asset.acquisitionDate ?? asset.createdAt;
  const endLimit = asset.depositCloseDate ?? now;
  const effectiveEnd = endLimit < now ? endLimit : now;

  if (asset.depositInterestMode === "AT_MATURITY") {
    if (!asset.depositCloseDate || asset.depositCloseDate <= start) {
      return { value: principal, valuationDate: effectiveEnd };
    }
    const openingDay = Date.parse(asset.acquisitionDate?.toISOString().slice(0, 10) ?? depositCalendar.format(start));
    const maturityDay = Date.parse(asset.depositCloseDate.toISOString().slice(0, 10));
    const today = Date.parse(depositCalendar.format(now));
    const elapsedDays = Math.max(0, Math.min(today, maturityDay) - openingDay) / dayMs;
    // At-maturity interest is spread evenly over the term for valuation.
    const interest = principal * annualRate * elapsedDays / 365;
    const value = principal + interest;
    return { value: Number.isFinite(value) ? value : principal, valuationDate: effectiveEnd };
  }

  if (effectiveEnd <= start) return { value: principal, valuationDate: effectiveEnd };
  const monthlyRate = annualRate / 12;
  const openingDay = start.getUTCDate();
  function anniversary(months: number) {
    const date = new Date(start);
    date.setUTCMonth(start.getUTCMonth() + months, 1);
    const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(openingDay, monthEnd));
    return date;
  }

  let months = (effectiveEnd.getUTCFullYear() - start.getUTCFullYear()) * 12
    + effectiveEnd.getUTCMonth() - start.getUTCMonth();
  if (anniversary(months) > effectiveEnd) months--;
  let accrued = principal * Math.pow(1 + monthlyRate, months);
  if (asset.depositCloseDate && now >= asset.depositCloseDate) {
    // At maturity, credit the portion between the last anniversary and the closing date.
    const last = anniversary(months).getTime();
    const next = anniversary(months + 1).getTime();
    accrued *= 1 + monthlyRate * ((effectiveEnd.getTime() - last) / (next - last));
  }
  return { value: Number.isFinite(accrued) ? accrued : principal, valuationDate: effectiveEnd };
}

export async function computeAssetCurrentValueRub(
  asset: Asset,
  apiKey?: string | null,
  now = new Date()
): Promise<{ value: number; source: AssetView["pricingSource"]; valuationDate: Date }> {
  if (asset.category === "CRYPTO") {
    const unit = await getCryptoUnitPriceRub(asset.coingeckoId ?? undefined, apiKey);
    if (unit !== null) return { value: unit * asset.quantity, source: "COINGECKO", valuationDate: now };
  }
  if (asset.category === "STOCK") {
    const unit = await getMoexUnitPriceRub(asset.ticker ?? undefined);
    if (unit !== null) return { value: unit * asset.quantity, source: "MOEX", valuationDate: now };
  }
  if (asset.category === "DEPOSIT") {
    const deposit = computeDepositCurrentValue(asset, now);
    return { value: deposit.value, source: "DEPOSIT", valuationDate: deposit.valuationDate };
  }
  return { value: asset.manualValueRub ?? 0, source: "MANUAL", valuationDate: now };
}

export function fallbackAssetValue(
  asset: Asset,
  now = new Date()
): { value: number; source: AssetView["pricingSource"]; valuationDate: Date } {
  if (asset.category === "DEPOSIT") {
    const deposit = computeDepositCurrentValue(asset, now);
    return { value: deposit.value, source: "DEPOSIT", valuationDate: deposit.valuationDate };
  }
  return { value: asset.manualValueRub ?? 0, source: "MANUAL", valuationDate: now };
}

export function validateAssetInput(data: {
  category?: "DEPOSIT" | "STOCK" | "CRYPTO" | "NON_FINANCIAL";
  ticker?: string | null;
  coingeckoId?: string | null;
  manualValueRub?: number | null;
  depositRateAnnual?: number | null;
  depositCloseDate?: string | null;
  taxProfitPercent?: number | null;
}) {
  const category = data.category;
  if (!category) return;
  if ((category === "STOCK" && !data.ticker) || (category === "CRYPTO" && !data.coingeckoId)) {
    throw new Error("Ticker/coingeckoId is required for market assets");
  }
  if ((category === "DEPOSIT" || category === "NON_FINANCIAL") && typeof data.manualValueRub !== "number") {
    throw new Error("manualValueRub is required for deposit/non-financial");
  }
  if (category === "DEPOSIT" && (typeof data.depositRateAnnual !== "number" || !data.depositCloseDate)) {
    throw new Error("depositRateAnnual and depositCloseDate are required for deposits");
  }
}

export function normalizeNullableString(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
