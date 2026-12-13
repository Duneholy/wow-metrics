import type { PrismaClient } from "@prisma/client";

export const assetIconCatalog = {
  "gold-ingots": "Gold ingots",
  "silver-ingots": "Silver ingots",
  "sealed-purse": "Sealed purse",
  "treasure-chest": "Treasure chest",
  "vault-door": "Vault door",
  "brass-key": "Brass key",
  ruby: "Ruby",
  emerald: "Emerald",
  sapphire: "Sapphire",
  amethyst: "Amethyst",
  "amber-crystal": "Amber crystal",
  diamond: "Diamond",
  "ledger-book": "Ledger book",
  "sealed-contract": "Sealed contract",
  "balance-scales": "Balance scales",
  abacus: "Abacus",
  hourglass: "Hourglass",
  "bronze-compass": "Bronze compass",
  "stone-cottage": "Stone cottage",
  "stone-tower": "Stone tower",
  "sailing-ship": "Sailing ship",
  "merchant-wagon": "Merchant wagon",
  "wooden-barrel": "Wooden barrel",
  "cargo-crate": "Cargo crate",
  "wheat-sheaf": "Wheat sheaf",
  "linen-roll": "Linen roll",
  horseshoe: "Horseshoe",
  "blue-potion": "Blue potion",
  "gilded-shield": "Gilded shield",
  "royal-crown": "Royal crown",
};

const coinIcons = [
  ...Array.from({ length: 19 }, (_, index) => `inv_misc_coin_${String(index + 1).padStart(2, "0")}`),
  "archaeology_5_0_mogucoin",
  "inv_misc_azsharacoin",
  "inv_misc_azsharacoin2",
  "inv_misc_curiouscoin",
  "inv_misc_elvencoins",
  "timelesscoin",
  "timelesscoin-bloody",
  "timelesscoin_yellow",
];
const supportedIcons = new Set([...Object.keys(assetIconCatalog), ...coinIcons]);

export function isSupportedAssetIcon(name: string): boolean {
  return supportedIcons.has(name);
}

export async function clearRetiredAssetIcons(prisma: Pick<PrismaClient, "asset">): Promise<void> {
  await prisma.asset.updateMany({
    where: { iconName: { notIn: [...supportedIcons] } },
    data: { iconName: null },
  });
}
