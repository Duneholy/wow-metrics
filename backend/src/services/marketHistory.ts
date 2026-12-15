import type { Prisma, PrismaClient } from "@prisma/client";
import type { BankRateReading, ExchangeRateReading, ExchangeRates, InflationReading, OfzYields } from "../../../shared/types.js";
import { prisma } from "../prisma.js";
import { historicalInflation, historicalRefinancing } from "./marketArchive.js";
import { loadBankRateHistory, loadExchangeRateHistory, loadInflationHistory, loadOfzHistory } from "./marketData.js";

type Observation = InflationReading | BankRateReading | OfzYields | ExchangeRateReading;
type MonthWindow = { from: string; to: string };

type MarketSource<T extends Observation> = {
  series: string;
  startsOn: string;
  load: (from: string, to: string) => Promise<T[]>;
  seed?: T[];
  byYear?: boolean;
  publicationLag?: boolean;
};

const moscowCalendar = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Moscow",
});

function moscowToday() {
  const parts = Object.fromEntries(moscowCalendar.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftMonth(month: string, offset: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

function lastDay(month: string) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

function monthOf(reading: Observation) {
  return "month" in reading ? reading.month : reading.date.slice(0, 7);
}

function archiveWindows(after: string, through: string, byYear: boolean) {
  const windows: MonthWindow[] = [];
  for (let from = shiftMonth(after, 1); from <= through;) {
    const december = `${from.slice(0, 4)}-12`;
    const to = byYear && december < through ? december : through;
    windows.push({ from, to });
    from = shiftMonth(to, 1);
  }
  return windows;
}

export function createMarketHistory<T extends Observation>(
  source: MarketSource<T>,
  db: PrismaClient = prisma,
  today = moscowToday,
) {
  const { series, startsOn, seed = [] } = source;
  const firstRemoteMonth = startsOn.slice(0, 7);
  const initialThrough = shiftMonth(firstRemoteMonth, -1);
  let initialized: Promise<unknown> | undefined;
  let archiveRequest: Promise<boolean> | undefined;
  let currentRequest: { month: string; promise: Promise<void> } | undefined;
  let lastCheck = { day: "", time: 0 };
  let archiveCheck = { day: "", time: 0, complete: false };

  const dataFor = (value: T) => ({ series, month: monthOf(value), value: value as unknown as Prisma.InputJsonValue });
  const stateWhere = { series };

  function initialize() {
    initialized ??= db.$transaction(async (tx) => {
      if (await tx.marketHistoryState.findUnique({ where: stateWhere })) return;
      if (seed.length) await tx.marketObservation.createMany({ data: seed.map(dataFor) });
      await tx.marketHistoryState.create({ data: { series, archivedThrough: initialThrough } });
    }).catch((error) => {
      initialized = undefined;
      throw error;
    });
    return initialized;
  }

  async function saveArchive(after: string, through: string, rows: T[]) {
    await db.$transaction(async (tx) => {
      const updated = await tx.marketHistoryState.updateMany({
        where: { series, archivedThrough: after },
        data: { archivedThrough: through },
      });
      if (!updated.count) return;
      for (const row of rows) {
        const data = dataFor(row);
        await tx.marketObservation.upsert({
          where: { series_month: { series, month: data.month } },
          create: data, update: { value: data.value },
        });
      }
    });
  }

  async function importArchive(day: string) {
    await initialize();
    const closedThrough = shiftMonth(day.slice(0, 7), -1);
    let { archivedThrough } = await db.marketHistoryState.findUniqueOrThrow({ where: stateWhere });
    const windows = archiveWindows(archivedThrough, closedThrough, !!source.byYear);
    for (let offset = 0; offset < windows.length; offset += 4) {
      // The public yield curve responds reliably to calendar-year requests; commit in chronological order.
      const batch = windows.slice(offset, offset + 4);
      const results = await Promise.allSettled(batch.map(({ from, to }) =>
        source.load(from === firstRemoteMonth ? startsOn : `${from}-01`, lastDay(to))));
      for (const [index, result] of results.entries()) {
        if (result.status === "rejected") throw result.reason;
        const window = batch[index];
        const byMonth = new Map(result.value.map((row) => [monthOf(row), row]));
        const complete: T[] = [];
        let through = archivedThrough;
        for (let month = window.from; month <= window.to; month = shiftMonth(month, 1)) {
          const reading = byMonth.get(month);
          if (!reading) break;
          complete.push(reading);
          through = month;
        }
        if (complete.length) await saveArchive(archivedThrough, through, complete);
        archivedThrough = through;
        if (through !== window.to) {
          if (source.publicationLag && ![...byMonth.keys()].some((month) => month > through)) return false;
          throw new Error(`Missing ${series} data for ${shiftMonth(through, 1)}`);
        }
      }
    }
    return true;
  }

  function ensureArchive(day: string) {
    if (archiveCheck.day === day && Date.now() - archiveCheck.time < 60_000) {
      return Promise.resolve(archiveCheck.complete);
    }
    archiveRequest ??= importArchive(day).then((complete) => {
      archiveCheck = { day, time: Date.now(), complete };
      return complete;
    }).finally(() => { archiveRequest = undefined; });
    return archiveRequest;
  }

  function refreshCurrent(day: string) {
    const month = day.slice(0, 7);
    if (currentRequest?.month === month) return currentRequest.promise;
    if (lastCheck.day === day && Date.now() - lastCheck.time < 60_000) return Promise.resolve();

    const promise = (async () => {
      await initialize();
      // Inflation is published after the covered month ends. The archive job imports each first release.
      if (source.publicationLag) return;
      const rows = await source.load(`${month}-01`, day);
      const reading = rows.find((row) => monthOf(row) === month);
      if (reading) {
        await db.$transaction(async (tx) => {
          const state = await tx.marketHistoryState.findUniqueOrThrow({ where: stateWhere });
          if (state.archivedThrough >= month) return;
          const data = dataFor(reading);
          await tx.marketObservation.upsert({
            where: { series_month: { series, month } },
            create: data, update: { value: data.value },
          });
        });
      }
      lastCheck = { day, time: Date.now() };
    })().finally(() => {
      if (currentRequest?.promise === promise) currentRequest = undefined;
    });
    currentRequest = { month, promise };
    return promise;
  }

  async function readLatest() {
    const row = await db.marketObservation.findFirst({ where: { series }, orderBy: { month: "desc" } });
    return row?.value as T | undefined;
  }

  async function history() {
    const day = today();
    // Closing a month and refreshing the live month are independent. Previous observations remain readable offline.
    const [archive, current] = await Promise.allSettled([ensureArchive(day), refreshCurrent(day)]);
    const rows = await db.marketObservation.findMany({ where: { series }, orderBy: { month: "desc" } });
    if (!rows.length) {
      if (current.status === "rejected") throw current.reason;
      if (archive.status === "rejected") throw archive.reason;
    }
    return {
      readings: rows.map((row) => row.value as T),
      archiveComplete: archive.status === "fulfilled" && archive.value,
    };
  }

  async function latest(): Promise<T> {
    const day = today();
    const archive = ensureArchive(day).catch(() => false);
    await refreshCurrent(day).catch(() => undefined);
    const saved = await readLatest();
    if (saved) return saved;
    await archive;
    const fallback = await readLatest();
    if (!fallback) throw new Error(`No saved ${series} observations`);
    return fallback;
  }

  return { history, latest };
}

const inflation = createMarketHistory({
  series: "inflation", startsOn: "2013-09-17", seed: historicalInflation, load: loadInflationHistory, publicationLag: true,
});
const bankRate = createMarketHistory({
  series: "bank-rate", startsOn: "2013-09-17", seed: historicalRefinancing, load: loadBankRateHistory,
});
const ofz = createMarketHistory({
  series: "ofz", startsOn: "2003-01-04", load: loadOfzHistory, byYear: true,
});
const currencies = createMarketHistory({
  series: "exchange-rates", startsOn: "1992-07-01", load: loadExchangeRateHistory,
});

export const getInflationHistory = inflation.history;
export const getBankRateHistory = bankRate.history;
export const getOfzHistory = ofz.history;
export const getOfzYields = ofz.latest;
export const getExchangeRateHistory = currencies.history;

export async function getExchangeRates(): Promise<ExchangeRates> {
  const result = await currencies.latest();
  const { USD, EUR } = result.rublesPerUnit;
  if (!USD || !EUR) throw new Error("Missing current exchange rates");
  return { date: result.date, rublesPerUnit: { USD, EUR } };
}

export async function warmMarketHistory() {
  const results = await Promise.allSettled([inflation.history(), bankRate.history(), ofz.history(), currencies.history()]);
  for (const result of results) {
    if (result.status === "rejected") console.error("Could not initialize a market series:", result.reason);
  }
}
