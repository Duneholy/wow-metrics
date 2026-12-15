import type { Asset, CryptoTransaction, Prisma } from '@prisma/client';
import type { AssetActivity } from './types.js';
import { prisma } from './prisma.js';

export async function backfillAssetActivity() {
  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT OR IGNORE INTO "AssetEvent" ("id", "userId", "assetId", "assetName", "kind", "occurredAt")
      SELECT 'asset:' || "id", "userId", "id", "name", 'ASSET_ADDED', "createdAt" FROM "Asset"
    `,
    prisma.$executeRaw`
      INSERT OR IGNORE INTO "AssetEvent" ("id", "userId", "assetId", "assetName", "kind", "occurredAt", "transactionType", "quantity", "amountRub")
      SELECT 'trade:' || tx."id", a."userId", a."id", a."name", 'TRADE_RECORDED', tx."executedAt", tx."type", tx."quantity", tx."totalRub"
      FROM "CryptoTransaction" tx JOIN "Asset" a ON a."id" = tx."assetId"
    `,
  ]);
}

const assetFieldLabels = {
  name: 'Name', category: 'Category', quantity: 'Quantity', ticker: 'Ticker', coingeckoId: 'CoinGecko ID',
  manualValueRub: 'Manual value', acquisitionDate: 'Acquisition date', depositRateAnnual: 'Interest rate',
  depositInterestMode: 'Interest crediting', depositCloseDate: 'Maturity date', taxProfitPercent: 'Tax rate', note: 'Notes', iconName: 'Icon',
  purchaseCostRub: 'Purchase cost', expectedPriceRub: 'Expected price', emoji: 'Emoji',
} satisfies Partial<Record<keyof Asset, string>>;

const comparable = (value: string | number | Date | null) => value instanceof Date ? value.getTime() : value;

export async function recordAssetEvent(
  db: Prisma.TransactionClient, asset: Asset, kind: 'ASSET_ADDED' | 'ASSET_UPDATED' | 'ASSET_REMOVED', previous?: Asset,
) {
  const fields = Object.keys(assetFieldLabels) as (keyof typeof assetFieldLabels)[];
  const changes = previous ? fields.filter((field) => comparable(previous[field]) !== comparable(asset[field])) : [];
  if (kind === 'ASSET_UPDATED' && !changes.length) return;
  const recordValuation = asset.category === 'NON_FINANCIAL' && (kind === 'ASSET_ADDED' || changes.includes('manualValueRub'));
  await db.assetEvent.create({ data: {
    ...(kind === 'ASSET_ADDED' ? { id: `asset:${asset.id}`, occurredAt: asset.createdAt } : {}),
    userId: asset.userId, assetId: asset.id, assetName: asset.name, kind,
    details: changes.length ? changes.map((field) => assetFieldLabels[field]).join(', ') : null,
    amountRub: recordValuation ? asset.manualValueRub : null,
  } });
}

export async function recordTradeEvent(
  db: Prisma.TransactionClient, asset: Asset, trade: CryptoTransaction, kind: Extract<AssetActivity['kind'], `TRADE_${string}`>,
  previous?: CryptoTransaction,
) {
  if (previous && trade.type === previous.type && trade.quantity === previous.quantity && trade.totalRub === previous.totalRub
    && trade.executedAt.getTime() === previous.executedAt.getTime()) return;
  await db.assetEvent.create({ data: {
    ...(kind === 'TRADE_RECORDED' ? { id: `trade:${trade.id}`, occurredAt: trade.executedAt } : {}),
    userId: asset.userId, assetId: asset.id, assetName: asset.name, kind,
    amountRub: trade.totalRub, quantity: trade.quantity, transactionType: trade.type,
  } });
}
