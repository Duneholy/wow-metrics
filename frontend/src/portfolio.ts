import type { Asset, AssetCategory, DisplayCurrency, ExchangeRateReading, ExchangeRates } from "../../shared/types";

export const categories = [
  { id: "DEPOSIT", slug: "deposits", name: "Deposits", color: "#C29CBD" },
  { id: "STOCK", slug: "stocks", name: "Stocks", color: "#E7F46F" },
  { id: "CRYPTO", slug: "crypto", name: "Crypto", color: "#86BBA5" },
  { id: "NON_FINANCIAL", slug: "other", name: "Other", color: "#CACACA" },
] as const satisfies readonly { id: AssetCategory; slug: string; name: string; color: string }[];

const rubles = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const foreignCurrencies = {
  USD: new Intl.NumberFormat("en-GB", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }),
  EUR: new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", currencyDisplay: "narrowSymbol" }),
};
const quantities = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 8 });
const percentages = new Intl.NumberFormat("en-GB", {
  style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1,
});
const dates = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const moscowCalendar = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Moscow",
});
const fullMonth = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

export const formatMoney = (value: number | null) => value === null ? "—" : `${rubles.format(value)} ₽`;
function rublesPerCurrencyUnit(currency: DisplayCurrency, rates: ExchangeRateReading | null) {
  if (currency === "RUB") return 1;
  const rate = rates?.rublesPerUnit[currency];
  return rate !== undefined && Number.isFinite(rate) && rate > 0 ? rate : null;
}

export function exchangeRate(base: DisplayCurrency, quote: DisplayCurrency, rates: ExchangeRateReading | null) {
  const baseRate = rublesPerCurrencyUnit(base, rates);
  const quoteRate = rublesPerCurrencyUnit(quote, rates);
  return baseRate === null || quoteRate === null ? null : baseRate / quoteRate;
}

export function moneyFormatter(currency: DisplayCurrency, rates: ExchangeRates | null): typeof formatMoney {
  if (currency === "RUB") return formatMoney;
  const rate = rublesPerCurrencyUnit(currency, rates);
  if (rate === null) return formatMoney;
  return (value) => value === null ? "—" : foreignCurrencies[currency].format(value / rate);
}
export const formatQuantity = (value: number) => quantities.format(value);
export const formatReturn = (value: number | null) => value === null ? "—" : percentages.format(value);
export function formatDate(value: string) {
  return dates.format(new Date(value));
}

export function moscowCalendarDate(date = new Date()) {
  const { day, month, year } = Object.fromEntries(moscowCalendar.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}

export function formatPortfolioDate(value: string) {
  const [year, , day] = value.split("-");
  return `${Number(day)} ${fullMonth.format(new Date(value))}, ${year}`;
}

// A stable, per-asset choice avoids changing the list on every navigation.
const emoji = ["🪙", "🍋", "🍇", "🪴", "💎", "🎲", "🌻", "📀", "🍒", "🔮", "🍊", "🎈", "🧩", "🍏", "🪩", "🦋"];
export function assetEmoji(id: string) {
  let hash = 0;
  for (const character of id) hash = (Math.imul(31, hash) + character.charCodeAt(0)) >>> 0;
  return emoji[hash % emoji.length];
}

export function costBasis(asset: Asset): number | null {
  if (asset.category === "DEPOSIT") return asset.manualValueRub ?? null;
  if (asset.category === "STOCK") return asset.stockCostBasisRub ?? asset.purchaseCostRub ?? null;
  if (asset.category === "CRYPTO") return asset.cryptoCostBasisRub ?? asset.purchaseCostRub ?? null;
  return asset.purchaseCostRub ?? null;
}

export function assetProfit(asset: Asset, adjusted = false): number | null {
  const basis = adjusted && asset.category === "STOCK"
    ? asset.stockInflationAdjustedCostBasisRub ?? costBasis(asset)
    : costBasis(asset);
  if (basis === null) return null;
  const gross = (adjusted ? asset.inflationAdjustedRub : asset.currentValueRub) - basis;
  if (asset.category !== "DEPOSIT") return gross;
  // Tax applies to earned nominal interest, also when showing real profit.
  const taxRate = Math.max(0, Math.min(100, asset.taxProfitPercent ?? 0)) / 100;
  return gross - Math.max(0, asset.currentValueRub - basis) * taxRate;
}

export function portfolioSummary(assets: readonly Asset[]) {
  let total = 0;
  let realTotal = 0;
  let knownCost = 0;
  let nominalProfit = 0;
  let covered = 0;
  for (const asset of assets) {
    total += asset.currentValueRub;
    realTotal += asset.inflationAdjustedRub;
    const cost = costBasis(asset);
    if (cost === null || cost <= 0) continue;
    knownCost += cost;
    nominalProfit += assetProfit(asset) ?? 0;
    covered += 1;
  }
  return { total, nominalReturn: knownCost > 0 ? nominalProfit / knownCost : null,
    inflationLoss: Math.max(0, total - realTotal), partialReturn: covered > 0 && covered < assets.length };
}

export function upcomingDeposits(assets: readonly Asset[], now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const through = today + 7 * 86400_000;
  return assets.filter((asset) => {
    if (asset.category !== "DEPOSIT" || !asset.depositCloseDate) return false;
    const date = Date.parse(asset.depositCloseDate.slice(0, 10));
    return date >= today && date <= through;
  }).sort((a, b) => a.depositCloseDate!.localeCompare(b.depositCloseDate!));
}
