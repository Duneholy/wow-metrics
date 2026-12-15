export type AssetCategory = "DEPOSIT" | "STOCK" | "CRYPTO" | "NON_FINANCIAL";
export type CryptoTxKind = "BUY" | "SELL" | "DIVIDEND";
export type CryptoTransactionType = CryptoTxKind;
export type DisplayCurrency = "RUB" | "USD" | "EUR";
export type CategoryComparisonPeriod = "DAY" | "MONTH" | "YEAR";
export type AssetProfitMode = "NOMINAL" | "REAL";
export type AssetEmojiGroup = { name: string; items: { symbol: string; name: string }[] };
export type DepositInterestMode = "MONTHLY" | "AT_MATURITY";
export type CategoryChanges = Record<CategoryComparisonPeriod, Partial<Record<AssetCategory, number | null>>>;
export type ExchangeRateReading = { date: string; rublesPerUnit: Partial<Record<"USD" | "EUR", number>> };
export type ExchangeRates = { date: string; rublesPerUnit: Record<"USD" | "EUR", number> };
export type OfzYields = { date: string; yieldPercent: Record<1 | 3 | 5, number> };
export type InflationReading =
  | { month: string; yearOverYearPercent: number }
  | { month: string; yearOverYearPercent: null; monthOverMonthPercent: number };
export type BankRateReading = {
  month: string;
  date: string;
  valuePercent: number;
  kind: "key" | "refinancing";
};
export type User = {
  login: string;
  nickname?: string | null;
  avatarDataUrl?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  coingeckoApiKey?: string | null;
  displayCurrency?: DisplayCurrency;
  categoryComparisonPeriod?: CategoryComparisonPeriod;
  assetProfitMode?: AssetProfitMode;
  assetColorGreenThreshold?: number;
  assetColorBlueThreshold?: number;
  assetColorPurpleThreshold?: number;
};

export type AssetActivity = {
  id: string;
  assetId: string;
  assetName: string;
  kind: "ASSET_ADDED" | "ASSET_UPDATED" | "ASSET_REMOVED" | "TRADE_RECORDED" | "TRADE_UPDATED" | "TRADE_REMOVED";
  occurredAt: string;
  transactionType: CryptoTxKind | null;
  quantity: number | null;
  amountRub: number | null;
  details: string | null;
};

export type CryptoTransaction = {
  id: string;
  assetId: string;
  type: CryptoTxKind;
  executedAt: string;
  quantity: number;
  totalRub: number;
};

export type Asset = {
  id: string;
  name: string;
  category: AssetCategory;
  quantity: number;
  ticker?: string | null;
  coingeckoId?: string | null;
  manualValueRub?: number | null;
  acquisitionDate?: string | null;
  createdAt?: string;
  depositRateAnnual?: number | null;
  depositInterestMode?: DepositInterestMode;
  depositCloseDate?: string | null;
  depositMaturityValueRub?: number;
  taxProfitPercent?: number | null;
  iconName?: string | null;
  emoji?: string | null;
  note?: string | null;
  purchaseCostRub?: number | null;
  expectedPriceRub?: number | null;
  currentValueRub: number;
  pricingSource: "MANUAL" | "COINGECKO" | "MOEX" | "DEPOSIT";
  inflationAdjustedRub: number;
  cryptoCostBasisRub?: number;
  stockCostBasisRub?: number;
  stockInflationAdjustedCostBasisRub?: number;
  expectedProfitInflationRub?: number | null;
};

export type CryptoPerfItem = { oneMonthPct: number | null; oneYearPct: number | null; twoYearPct: number | null };
export type StockPerfItem = { oneMonthPct: number | null; oneYearPct: number | null; twoYearPct: number | null };

export type DashboardPayload = {
  user: User;
  assetIconCatalog: Record<string, string>;
  assets: Asset[];
  totalMoneyRub: number;
  totalMoneyInflationAdjustedRub: number;
  categoryChanges?: CategoryChanges;
};

export type AssetFormState = {
  name: string;
  category: AssetCategory;
  quantity: string;
  manualValueRub: string;
  acquisitionDate: string;
  ticker: string;
  coingeckoId: string;
  depositRateAnnual: string;
  depositCloseDate: string;
  taxProfitPercent: string;
  iconName: string;
  purchaseCostRub: string;
  expectedPriceRub: string;
};

export type BankSortKey =
  | "name"
  | "category"
  | "quantity"
  | "currentValueRub"
  | "inflationAdjustedRub"
  | "acquisitionDate"
  | "profit"
  | "profitInflation"
  | "expectedPriceRub"
  | "expectedProfitInflation";
