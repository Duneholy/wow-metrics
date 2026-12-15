import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { PrismaClient } from "@prisma/client";
import type { InflationReading, OfzYields } from "../../../shared/types.js";
import { createMarketHistory } from "./marketHistory.js";

async function openTestDatabase(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "titan-market-history-"));
  const db = new PrismaClient({ datasourceUrl: `file:${join(directory, "test.db")}` });
  t.after(async () => {
    await db.$disconnect();
    await rm(directory, { recursive: true, force: true });
  });

  await db.$executeRaw`CREATE TABLE MarketHistoryState (series TEXT PRIMARY KEY NOT NULL, archivedThrough TEXT NOT NULL)`;
  await db.$executeRaw`CREATE TABLE MarketObservation (series TEXT NOT NULL, month TEXT NOT NULL, value JSONB NOT NULL, PRIMARY KEY (series, month))`;
  return db;
}

test("initial import persists the archive, and a month closes once before the next refresh", async (t) => {
  const db = await openTestDatabase(t);
  const seen: string[][] = [];
  let day = "2026-12-15";
  const values: OfzYields[] = [
    { date: "2026-10-30", yieldPercent: { 1: 11, 3: 12, 5: 13 } },
    { date: "2026-11-30", yieldPercent: { 1: 12, 3: 13, 5: 14 } },
    { date: "2026-12-15", yieldPercent: { 1: 13, 3: 14, 5: 15 } },
  ];
  const source = {
    series: "test-ofz",
    startsOn: "2026-10-01",
    async load(from: string, to: string) {
      seen.push([from, to]);
      return values.filter((row) => row.date >= from && row.date <= to);
    },
  };
  const launch = () => createMarketHistory(source, db, () => day);

  const first = await launch().history();
  assert.equal(first.archiveComplete, true);
  assert.deepEqual(first.readings.map((row) => row.date), ["2026-12-15", "2026-11-30", "2026-10-30"]);
  assert.deepEqual(seen.splice(0).sort(), [["2026-10-01", "2026-11-30"], ["2026-12-01", "2026-12-15"]]);

  day = "2026-12-22";
  values[1] = { date: "2026-11-30", yieldPercent: { 1: 90, 3: 91, 5: 92 } };
  values[2] = { date: "2026-12-22", yieldPercent: { 1: 14, 3: 15, 5: 16 } };
  const reentered = await launch().history();
  assert.deepEqual(seen.splice(0), [["2026-12-01", "2026-12-22"]]);
  assert.equal(reentered.readings[0].date, "2026-12-22");
  assert.equal(reentered.readings[1].yieldPercent[1], 12);

  day = "2027-01-05";
  values[2] = { date: "2026-12-30", yieldPercent: { 1: 15, 3: 16, 5: 17 } };
  values.push({ date: "2027-01-04", yieldPercent: { 1: 16, 3: 17, 5: 18 } });
  const january = await launch().history();
  assert.deepEqual(seen.splice(0).sort(), [["2026-12-01", "2026-12-31"], ["2027-01-01", "2027-01-05"]]);
  assert.equal(january.readings[1].date, "2026-12-30");

  day = "2027-01-15";
  values[2] = { date: "2026-12-31", yieldPercent: { 1: 97, 3: 98, 5: 99 } };
  const januaryReloaded = await launch().history();
  assert.deepEqual(seen.splice(0), [["2027-01-01", "2027-01-15"]]);
  assert.deepEqual(januaryReloaded.readings, january.readings);
});

test("a missing inflation reading is imported after publication and then stays fixed", async (t) => {
  const db = await openTestDatabase(t);
  const seen: string[][] = [];
  let day = "2027-01-05";
  let december: InflationReading | null = null;
  const source = {
    series: "test-inflation",
    startsOn: "2026-12-01",
    seed: [{ month: "2026-11", yearOverYearPercent: 6 }],
    publicationLag: true,
    async load(from: string, to: string) {
      seen.push([from, to]);
      return december ? [december] : [];
    },
  };
  const launch = () => createMarketHistory(source, db, () => day);
  assert.equal((await launch().history()).archiveComplete, false);
  assert.deepEqual(seen.splice(0), [["2026-12-01", "2026-12-31"]]);

  day = "2027-01-15";
  december = { month: "2026-12", yearOverYearPercent: 6.5 };
  assert.deepEqual((await launch().history()).readings[0], december);
  assert.deepEqual(seen.splice(0), [["2026-12-01", "2026-12-31"]]);

  day = "2027-01-16";
  december = { month: "2026-12", yearOverYearPercent: 8 };
  assert.deepEqual((await launch().history()).readings[0], { month: "2026-12", yearOverYearPercent: 6.5 });
  assert.deepEqual(seen, []);
});
