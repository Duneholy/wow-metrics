import { z } from "zod";
import { isSupportedAssetIcon } from "../assetIcons.js";
import assetEmojiCatalog from "../assetEmojiCatalog.json" with { type: "json" };

const assetIconNameSchema = z.string().trim().toLowerCase()
  .transform((name) => name || null)
  .refine((name) => name === null || isSupportedAssetIcon(name), "Unknown asset icon")
  .nullish();
const depositInterestMode = z.enum(["MONTHLY", "AT_MATURITY"]).optional();
const assetEmojis = new Set(assetEmojiCatalog.flatMap(({ items }) => items.map(({ symbol }) => symbol)));
const assetEmojiSchema = z.string().refine((value) => assetEmojis.has(value), "Unknown asset emoji").nullish();

export const loginSchema = z.object({
  login: z.string().min(1),
  password: z.string().min(1),
});

export const assetCreateSchema = z
  .object({
    name: z.string().min(1),
    category: z.enum(["DEPOSIT", "STOCK", "CRYPTO", "NON_FINANCIAL"]),
    quantity: z.number().nonnegative(),
    ticker: z.string().nullish(),
    coingeckoId: z.string().nullish(),
    manualValueRub: z.number().nonnegative().nullish(),
    acquisitionDate: z.string().nullish(),
    depositRateAnnual: z.number().min(0).max(100).nullish(),
    depositInterestMode,
    depositCloseDate: z.string().nullish(),
    taxProfitPercent: z.number().min(0).max(100).nullish(),
    note: z.string().nullish(),
    iconName: assetIconNameSchema,
    emoji: assetEmojiSchema,
    purchaseCostRub: z.number().nonnegative().nullish(),
    expectedPriceRub: z.number().nonnegative().nullish(),
  })
  .superRefine((data, ctx) => {
    if (data.category !== "CRYPTO" && data.category !== "STOCK" && data.quantity <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Quantity must be positive", path: ["quantity"] });
    }
  });

export const assetUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  category: z.enum(["DEPOSIT", "STOCK", "CRYPTO", "NON_FINANCIAL"]).optional(),
  quantity: z.number().nonnegative().optional(),
  ticker: z.string().nullish(),
  coingeckoId: z.string().nullish(),
  manualValueRub: z.number().nonnegative().nullish(),
  acquisitionDate: z.string().nullish(),
  depositRateAnnual: z.number().min(0).max(100).nullish(),
  depositInterestMode,
  depositCloseDate: z.string().nullish(),
  taxProfitPercent: z.number().min(0).max(100).nullish(),
  note: z.string().nullish(),
  iconName: assetIconNameSchema,
  emoji: assetEmojiSchema,
  purchaseCostRub: z.number().nonnegative().nullish(),
  expectedPriceRub: z.number().nonnegative().nullish(),
});

export const cryptoTxCreateSchema = z.object({
  type: z.enum(["BUY", "SELL", "DIVIDEND"]),
  executedAt: z.string().min(1),
  quantity: z.number().nonnegative(),
  totalRub: z.number().nonnegative(),
});

export const cryptoTxUpdateSchema = cryptoTxCreateSchema.partial();
