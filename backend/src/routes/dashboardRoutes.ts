import { Router } from "express";
import type { Asset } from "@prisma/client";
import { assetIconCatalog } from "../assetIcons.js";
import { getUserId } from "../middlewares/auth.js";
import { stripUserPassword } from "../userLogic.js";
import { getRussiaCpiByYear, priceLevelForDate } from "../services/cpiService.js";
import { loadFedstatCumulativeCpiIndex } from "../fedstatCpi.js";
import {
  summarizeAssetTransactions,
  computeAssetCurrentValueRub,
  computeDepositCurrentValue,
  fallbackAssetValue,
  inflationBaseDateForAsset,
  computeCryptoInflationFromTransactions,
  computeStockInflationAdjustedCostBasisFromTransactions,
  stripCryptoTransactions,
  type AssetView
} from "../services/assetService.js";
import {
  resolveCoingeckoId,
  prefetchCryptoPrices,
  getCryptoUnitPriceUsd,
  getCryptoHistoricalUsd,
  getCryptoHistoricalUsdFallback,
  getCryptoHistoricalUsdFromBinance,
  getCryptoHistoricalUsdFromChart
} from "../services/cryptoService.js";
import {
  getMoexUnitPriceRub,
  getMoexHistoricalUnitPriceRub,
  formatDateYmd
} from "../services/moexService.js";

import { prisma } from "../prisma.js";
import { compareCategoryValues, loadCategoryBaselines, moscowDay } from "../services/categoryChanges.js";
import { DASHBOARD_CPI_BUDGET_MS, DASHBOARD_ASSET_PRICE_BUDGET_MS } from "../config.js";

export const dashboardRoutes = Router();

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

const cryptoPerformanceCache = new Map<string, { updatedAt: number; value: { oneMonthPct: number | null; oneYearPct: number | null; twoYearPct: number | null } }>();
const stockPerformanceCache = new Map<string, { updatedAt: number; value: { oneMonthPct: number | null; oneYearPct: number | null; twoYearPct: number | null } }>();

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of cryptoPerformanceCache.entries()) if (now - v.updatedAt > 1000 * 60 * 60 * 24) cryptoPerformanceCache.delete(k);
  for (const [k, v] of stockPerformanceCache.entries()) if (now - v.updatedAt > 1000 * 60 * 60 * 24) stockPerformanceCache.delete(k);
}, 1000 * 60 * 60).unref();

dashboardRoutes.get("/dashboard", async (req, res) => {
  const userId = getUserId(req);
  const asOf = new Date();
  const asOfDay = moscowDay(asOf);
  const [user, assets] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.asset.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: { cryptoTransactions: true },
    }),
  ]);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const baselines = loadCategoryBaselines(userId, assets, asOf, user.coingeckoApiKey).catch((error) => {
    console.error("Could not calculate historical category values:", error);
    return null;
  });

  const [cpiByYear, fedstatCpi] = await Promise.all([
    withTimeout(getRussiaCpiByYear(), DASHBOARD_CPI_BUDGET_MS, {}),
    withTimeout(loadFedstatCumulativeCpiIndex(), DASHBOARD_CPI_BUDGET_MS, null),
  ]);

  const priceIndex = (d: Date) => priceLevelForDate(d, fedstatCpi, cpiByYear);
  
  const cryptoIdsToPrefetch = [...new Set(assets.filter(a => a.category === "CRYPTO" && a.coingeckoId).map(a => resolveCoingeckoId(a.coingeckoId!)))];
  if (cryptoIdsToPrefetch.length > 0) {
    await withTimeout(prefetchCryptoPrices(cryptoIdsToPrefetch, user.coingeckoApiKey), DASHBOARD_ASSET_PRICE_BUDGET_MS, undefined);
  }

  const enrichedAssets: AssetView[] = await Promise.all(
    assets.map(async (row) => {
      const asset = stripCryptoTransactions(row);
      const txs = row.cryptoTransactions.filter(({ executedAt }) => executedAt <= asOf);
      let effectiveAsset: Asset = asset;
      let cryptoCostBasisRub: number | undefined;
      let stockCostBasisRub: number | undefined;
      let stockInflationAdjustedCostBasisRub: number | undefined;
      const market = asset.category === "CRYPTO" || asset.category === "STOCK";
      if (market && row.cryptoTransactions.length > 0) {
        const { netQty, costBasisRub } = summarizeAssetTransactions(txs);
        if (asset.category === "CRYPTO") cryptoCostBasisRub = costBasisRub;
        if (asset.category === "STOCK") stockCostBasisRub = costBasisRub;
        effectiveAsset = { ...asset, quantity: Math.max(0, netQty) };
      }
      const beforeAcquisition = asset.acquisitionDate && formatDateYmd(asset.acquisitionDate) > asOfDay
        && !(market && row.cryptoTransactions.length > 0);
      const noCurrentHolding = beforeAcquisition || (market && effectiveAsset.quantity <= 0);
      const pricing = noCurrentHolding
        ? fallbackAssetValue({ ...effectiveAsset, manualValueRub: 0 }, asOf)
        : await withTimeout(
          computeAssetCurrentValueRub(effectiveAsset, user.coingeckoApiKey, asOf),
          DASHBOARD_ASSET_PRICE_BUDGET_MS,
          fallbackAssetValue(effectiveAsset, asOf)
        );
      const { value: currentValueRub, source, valuationDate } = pricing;
      const baseDate = inflationBaseDateForAsset(asset);
      const inflationDate = asset.category === "DEPOSIT" ? (asOf < baseDate ? baseDate : asOf) : valuationDate;
      const idxNow = priceIndex(inflationDate);
      const idxPurchase = priceIndex(baseDate);
      let inflationFactor = idxNow > 0 && idxPurchase > 0 ? idxNow / idxPurchase : 1;
      let inflationAdjustedRub = inflationFactor > 0 ? currentValueRub / inflationFactor : currentValueRub;
      if (asset.category === "CRYPTO" && txs.length > 0) {
        const fromTx = computeCryptoInflationFromTransactions(txs as any, priceIndex, currentValueRub, asOf);
        if (fromTx) {
          inflationFactor = fromTx.inflationFactor;
          inflationAdjustedRub = fromTx.inflationAdjustedRub;
        }
      }
      if (asset.category === "STOCK" && txs.length > 0) {
        const basisReal = computeStockInflationAdjustedCostBasisFromTransactions(txs as any, priceIndex, baseDate);
        if (typeof basisReal === "number") stockInflationAdjustedCostBasisRub = basisReal;
      }
      const otherPerformance =
        asset.category === "NON_FINANCIAL"
          ? {
              expectedProfitInflationRub:
                typeof asset.expectedPriceRub === "number" &&
                Number.isFinite(asset.expectedPriceRub) &&
                inflationFactor > 0
                  ? (asset.expectedPriceRub - currentValueRub) / inflationFactor
                  : null,
            }
          : {};
      return {
        ...effectiveAsset,
        ...(typeof cryptoCostBasisRub === "number" ? { cryptoCostBasisRub } : {}),
        ...(typeof stockCostBasisRub === "number" ? { stockCostBasisRub } : {}),
        ...(typeof stockInflationAdjustedCostBasisRub === "number" ? { stockInflationAdjustedCostBasisRub } : {}),
        ...otherPerformance,
        ...(asset.category === "DEPOSIT" && asset.depositCloseDate && asset.depositCloseDate > baseDate
          ? { depositMaturityValueRub: computeDepositCurrentValue(asset, asset.depositCloseDate).value }
          : {}),
        currentValueRub,
        inflationAdjustedRub,
        inflationFactor,
        pricingSource: source,
      };
    })
  );

  const totalMoneyRub = enrichedAssets.reduce((sum, asset) => sum + asset.currentValueRub, 0);
  const totalMoneyInflationAdjustedRub = enrichedAssets.reduce((sum, asset) => sum + asset.inflationAdjustedRub, 0);
  const historicalValues = await baselines;
  const categoryChanges = historicalValues ? compareCategoryValues(enrichedAssets, historicalValues) : undefined;

  res.json({
    user: stripUserPassword(user),
    assetIconCatalog,
    assets: enrichedAssets,
    totalMoneyRub,
    totalMoneyInflationAdjustedRub,
    categoryChanges,
  });
});

dashboardRoutes.get("/crypto/performance", async (req, res) => {
  const idsRaw = String(req.query.ids ?? "").trim();
  if (!idsRaw) {
    res.json({ items: {} });
    return;
  }
  const ids = [...new Set(idsRaw.split(",").map((part) => resolveCoingeckoId(part)).filter(Boolean))];
  const items: Record<string, { oneMonthPct: number | null; oneYearPct: number | null; twoYearPct: number | null }> = {};
  const fingerprint = String(req.query.fingerprint ?? "").trim();
  
  const userId = getUserId(req);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const apiKey = user?.coingeckoApiKey;

  await Promise.all(
    ids.map(async (id) => {
      try {
        const cacheKey = `${id}|${fingerprint}`;
        const cached = cryptoPerformanceCache.get(cacheKey);
        if (cached && Date.now() - cached.updatedAt < 1000 * 60 * 60 * 24) {
          items[id] = cached.value;
          return;
        }
        const [currentUsd, oneMonthUsd, oneYearUsd, twoYearUsd] = await Promise.all([
          getCryptoUnitPriceUsd(id, apiKey),
          getCryptoHistoricalUsd(id, 30, apiKey),
          getCryptoHistoricalUsd(id, 365, apiKey),
          (async () => {
            const fromFallback = await getCryptoHistoricalUsdFallback(id, 365 * 2, apiKey);
            if (fromFallback !== null) return fromFallback;
            if (id === "the-open-network") {
              const fromBinance = await getCryptoHistoricalUsdFromBinance("TONUSDT", 365 * 2);
              if (fromBinance !== null) return fromBinance;
            }
            if (id === "usd-coin") {
              const fromBinance = await getCryptoHistoricalUsdFromBinance("USDCUSDT", 365 * 2);
              if (fromBinance !== null) return fromBinance;
            }
            if (id === "tether") {
              const fromBinance = await getCryptoHistoricalUsdFromBinance("USDTUSDT", 365 * 2);
              if (fromBinance !== null) return fromBinance;
            }
            if (id === "bitcoin") return getCryptoHistoricalUsdFromBinance("BTCUSDT", 365 * 2);
            if (id === "ethereum") return getCryptoHistoricalUsdFromBinance("ETHUSDT", 365 * 2);
            return await getCryptoHistoricalUsdFromChart(id, 365 * 2, apiKey);
          })(),
        ]);
        const ratio = (past: number | null) =>
          typeof currentUsd === "number" && currentUsd > 0 && typeof past === "number"
            ? ((past - currentUsd) / currentUsd) * 100
            : null;
        const computed = {
          oneMonthPct: ratio(oneMonthUsd),
          oneYearPct: ratio(oneYearUsd),
          twoYearPct: ratio(twoYearUsd),
        };
        items[id] = computed;
        cryptoPerformanceCache.set(cacheKey, { updatedAt: Date.now(), value: computed });
      } catch {
        items[id] = { oneMonthPct: null, oneYearPct: null, twoYearPct: null };
      }
    })
  );
  res.json({ items });
});

dashboardRoutes.get("/stocks/performance", async (req, res) => {
  const tickersRaw = String(req.query.tickers ?? "").trim();
  if (!tickersRaw) {
    res.json({ items: {} });
    return;
  }
  const tickers = [...new Set(tickersRaw.split(",").map((part) => part.trim().toUpperCase()).filter(Boolean))];
  const items: Record<string, { oneMonthPct: number | null; oneYearPct: number | null; twoYearPct: number | null }> = {};
  const fingerprint = String(req.query.fingerprint ?? "").trim();
  await Promise.all(
    tickers.map(async (ticker) => {
      try {
        const cacheKey = `${ticker}|${fingerprint}`;
        const cached = stockPerformanceCache.get(cacheKey);
        if (cached && Date.now() - cached.updatedAt < 1000 * 60 * 60 * 24) {
          items[ticker] = cached.value;
          return;
        }
        const [currentRub, oneMonthRub, oneYearRub, twoYearRub] = await Promise.all([
          getMoexUnitPriceRub(ticker),
          getMoexHistoricalUnitPriceRub(ticker, 30),
          getMoexHistoricalUnitPriceRub(ticker, 365),
          getMoexHistoricalUnitPriceRub(ticker, 365 * 2),
        ]);
        const ratio = (past: number | null) =>
          typeof currentRub === "number" && currentRub > 0 && typeof past === "number"
            ? ((past - currentRub) / currentRub) * 100
            : null;
        const computed = {
          oneMonthPct: ratio(oneMonthRub),
          oneYearPct: ratio(oneYearRub),
          twoYearPct: ratio(twoYearRub),
        };
        items[ticker] = computed;
        stockPerformanceCache.set(cacheKey, { updatedAt: Date.now(), value: computed });
      } catch {
        items[ticker] = { oneMonthPct: null, oneYearPct: null, twoYearPct: null };
      }
    })
  );
  res.json({ items });
});
