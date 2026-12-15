import type { BankRateReading, ExchangeRateReading, InflationReading, OfzYields } from "../../../shared/types.js";

const bank = "https://www.cbr.ru";

function findTable(html: string, header: RegExp) {
  for (const [, body] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    if (header.test(body)) return body;
  }
}

export function parseInflationHistory(html: string, allowEmpty = false): InflationReading[] {
  const table = findTable(html, /<th[^>]*>\s*Инфляция,\s*%\s*г\/г\s*<\/th>/i);
  if (!table && allowEmpty && html.includes('id="UniDbQuery_form"') && html.includes("Инфляция и ключевая ставка")) return [];
  if (!table) throw new Error("Missing Bank of Russia inflation table");

  const readings = new Map<string, InflationReading>();
  for (const [, row] of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([^<]*)<\/td>/gi)].map(([, value]) => value.trim());
    const month = cells[0]?.match(/^(0[1-9]|1[0-2])\.(\d{4})$/);
    if (cells.length !== 4 || !month || !/^-?\d+(?:[,.]\d+)?$/.test(cells[2])) continue;
    const key = `${month[2]}-${month[1]}`;
    readings.set(key, { month: key, yearOverYearPercent: Number(cells[2].replace(",", ".")) });
  }
  if (!readings.size && !allowEmpty) throw new Error("Missing Bank of Russia inflation readings");
  return [...readings.values()].sort((a, b) => b.month.localeCompare(a.month));
}

export function parseKeyRateHistory(html: string, allowEmpty = false): BankRateReading[] {
  const table = findTable(html, /<th[^>]*>\s*Дата\s*<\/th>\s*<th[^>]*>\s*Ставка\s*<\/th>/i);
  if (!table && allowEmpty && html.includes('id="UniDbQuery_form"') && html.includes("Ключевая ставка Банка России")) return [];
  if (!table) throw new Error("Missing Bank of Russia key rate table");

  const readings = new Map<string, BankRateReading>();
  for (const [, day, month, year, value] of table.matchAll(
    /<td[^>]*>\s*(\d{2})\.(0[1-9]|1[0-2])\.(\d{4})\s*<\/td>\s*<td[^>]*>\s*(\d+(?:[,.]\d+)?)\s*<\/td>/g,
  )) {
    const period = `${year}-${month}`;
    const date = `${period}-${day}`;
    const existing = readings.get(period);
    if (!existing || date > existing.date) {
      readings.set(period, { month: period, date, valuePercent: Number(value.replace(",", ".")), kind: "key" });
    }
  }
  if (!readings.size && !allowEmpty) throw new Error("Missing Bank of Russia key rate readings");
  return [...readings.values()].sort((a, b) => b.month.localeCompare(a.month));
}

export function parseOfzHistory(html: string): OfzYields[] {
  const table = findTable(html, /<th[^>]*>\s*Срок до погашения,\s*лет\s*<\/th>/i);
  if (!table) throw new Error("Missing Bank of Russia government bond yield curve");

  const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) => row);
  const maturities = rows.map((row) => [...row.matchAll(/<th\b[^>]*>([^<]*)<\/th>/gi)]
    .map(([, value]) => Number(value.trim().replace(",", "."))))
    .find((header) => [1, 3, 5].every((years) => header.includes(years)));
  if (!maturities) throw new Error("Missing government bond maturities");

  const [oneYear, threeYears, fiveYears] = [1, 3, 5].map((years) => maturities.indexOf(years));
  const readings = new Map<string, OfzYields>();
  for (const row of rows) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map(([, value]) => value.replace(/<[^>]*>/g, "").trim());
    const date = cells.shift()?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (!date || cells.length !== maturities.length) continue;

    const values = [cells[oneYear], cells[threeYears], cells[fiveYears]];
    if (!values.every((value) => /^-?\d+(?:[,.]\d+)?$/.test(value))) continue;
    const [one, three, five] = values.map((value) => Number(value.replace(",", ".")));
    const day = `${date[3]}-${date[2]}-${date[1]}`;
    const month = day.slice(0, 7);
    if (!readings.has(month) || day > readings.get(month)!.date) {
      readings.set(month, { date: day, yieldPercent: { 1: one, 3: three, 5: five } });
    }
  }
  return [...readings.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function parseCurrencyHistory(xml: string, currency: "USD" | "EUR"): ExchangeRateReading[] {
  const id = currency === "USD" ? "R01235" : "R01239";
  if (!new RegExp(`<ValCurs\\b[^>]*\\bID="${id}"`, "i").test(xml)) throw new Error(`Missing Bank of Russia ${currency} history`);
  const readings: ExchangeRateReading[] = [];
  for (const [, day, month, year, entry] of xml.matchAll(/<Record\b[^>]*\bDate="(\d{2})\.(\d{2})\.(\d{4})"[^>]*>([\s\S]*?)<\/Record>/g)) {
    const nominal = Number(entry.match(/<Nominal>([^<]+)<\/Nominal>/)?.[1]);
    const value = Number(entry.match(/<Value>([^<]+)<\/Value>/)?.[1].replace(",", "."));
    if (!Number.isFinite(nominal) || !Number.isFinite(value) || nominal <= 0 || value <= 0) continue;
    // The 1998 redenomination converted 1,000 old rubles into one modern ruble.
    const normalization = year < "1998" ? 1_000 : 1;
    readings.push({ date: `${year}-${month}-${day}`, rublesPerUnit: { [currency]: value / nominal / normalization } });
  }
  return readings;
}

async function fetchPublication(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Bank of Russia returned HTTP ${response.status}`);
  return response.text();
}

const bankDate = (date: string, separator = ".") => date.split("-").reverse().join(separator);
function bankHistoryUrl(path: string, from: string, to: string) {
  const range = new URLSearchParams({
    "UniDbQuery.Posted": "True",
    "UniDbQuery.From": bankDate(from),
    "UniDbQuery.To": bankDate(to),
  });
  return `${bank}/hd_base/${path}/?${range}`;
}

export const loadInflationHistory = async (from: string, to: string) =>
  parseInflationHistory(await fetchPublication(bankHistoryUrl("infl", from, to)), true);

export const loadBankRateHistory = async (from: string, to: string) =>
  parseKeyRateHistory(await fetchPublication(bankHistoryUrl("KeyRate", from, to)), true);

export const loadOfzHistory = async (from: string, to: string) =>
  parseOfzHistory(await fetchPublication(bankHistoryUrl("zcyc_params", from, to)));

export async function loadExchangeRateHistory(from: string, to: string): Promise<ExchangeRateReading[]> {
  async function load(currency: "USD" | "EUR") {
    const query = new URLSearchParams({
      date_req1: bankDate(from, "/"),
      date_req2: bankDate(to, "/"),
      VAL_NM_RQ: currency === "USD" ? "R01235" : "R01239",
    });
    return parseCurrencyHistory(await fetchPublication(`${bank}/scripts/XML_dynamic.asp?${query}`), currency);
  }
  const [dollars, euros] = await Promise.all([load("USD"), to >= "1999-01-01" ? load("EUR") : []]);
  // Both components must be in force on the same date for a cross-rate.
  const byMonth = new Map<string, ExchangeRateReading>();
  const rates: ExchangeRateReading["rublesPerUnit"] = {};
  for (const reading of [...dollars, ...euros].sort((a, b) => a.date.localeCompare(b.date))) {
    Object.assign(rates, reading.rublesPerUnit);
    byMonth.set(reading.date.slice(0, 7), { date: reading.date, rublesPerUnit: { ...rates } });
  }
  return [...byMonth.values()];
}
