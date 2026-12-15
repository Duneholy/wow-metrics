import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { assetIconCatalog } from "./assetIcons.js";
import { assetCreateSchema, assetUpdateSchema } from "./schemas/index.js";

const newAsset = { name: "Savings", category: "DEPOSIT", quantity: 1 };

test("all 30 asset icons have artwork and can be saved on an asset", () => {
  const names = Object.keys(assetIconCatalog);
  assert.equal(names.length, 30);
  for (const name of names) {
    const artwork = new URL(`../../frontend/public/asset-icons/${name}.png`, import.meta.url);
    assert.ok(existsSync(artwork), `${name} is missing artwork`);
    assert.equal(assetCreateSchema.parse({ ...newAsset, iconName: name }).iconName, name);
    assert.equal(assetUpdateSchema.parse({ iconName: name }).iconName, name);
  }
});

test("asset updates accept coins and allow clearing a selection", () => {
  assert.equal(assetUpdateSchema.parse({ iconName: "inv_misc_coin_01" }).iconName, "inv_misc_coin_01");
  assert.equal(assetUpdateSchema.parse({ iconName: null }).iconName, null);
  assert.equal(assetUpdateSchema.parse({}).iconName, undefined);
});

test("asset writes reject references to retired icons", () => {
  const iconName = "inv_misc_pocketwatch_01";
  assert.equal(assetCreateSchema.safeParse({ ...newAsset, iconName }).success, false);
  assert.equal(assetUpdateSchema.safeParse({ iconName }).success, false);
});

test("asset emoji can be selected from the catalog or reset to automatic", () => {
  for (const emoji of ["🫍", "🇯🇵", "#️⃣"]) {
    assert.equal(assetCreateSchema.parse({ ...newAsset, emoji }).emoji, emoji);
    assert.equal(assetUpdateSchema.parse({ emoji }).emoji, emoji);
  }
  assert.equal(assetUpdateSchema.parse({ emoji: null }).emoji, null);
  assert.equal(assetUpdateSchema.parse({}).emoji, undefined);
  for (const emoji of ["🙂", "🧑", "🪙🪙", "coin"]) {
    assert.equal(assetUpdateSchema.safeParse({ emoji }).success, false);
  }
});
