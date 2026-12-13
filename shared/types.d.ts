export type AssetCategory = "DEPOSIT" | "STOCK" | "CRYPTO" | "NON_FINANCIAL";
export type CryptoTxKind = "BUY" | "SELL" | "DIVIDEND";
export type CryptoTransactionType = CryptoTxKind;
export type User = {
  login: string;
  coingeckoApiKey?: string | null;
  assetColorGreenThreshold?: number;
  assetColorBlueThreshold?: number;
  assetColorPurpleThreshold?: number;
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
  depositRateAnnual?: number | null;
  depositCloseDate?: string | null;
  taxProfitPercent?: number | null;
  iconName?: string | null;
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
