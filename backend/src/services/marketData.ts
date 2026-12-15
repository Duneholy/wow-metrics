import type { ExchangeRates, InflationReading } from "../../../shared/types.js";

const bank = "https://www.cbr.ru";
const moscowDate = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", year: "numeric",
});

export function parseExchangeRates(xml: string): ExchangeRates {
  const date = xml.match(/<ValCurs\b[^>]*\bDate="(\d{2})\.(\d{2})\.(\d{4})"/);
  const rates: Partial<ExchangeRates["rublesPerUnit"]> = {};
  for (const [, entry] of xml.matchAll(/<Valute\b[^>]*>([\s\S]*?)<\/Valute>/g)) {
    const code = entry.match(/<CharCode>([^<]+)<\/CharCode>/)?.[1];
    if (code !== "USD" && code !== "EUR") continue;
    const nominal = Number(entry.match(/<Nominal>([^<]+)<\/Nominal>/)?.[1]);
    const value = Number(entry.match(/<Value>([^<]+)<\/Value>/)?.[1].replace(",", "."));
    if (nominal > 0 && value > 0 && Number.isFinite(nominal) && Number.isFinite(value)) {
      rates[code] = value / nominal;
    }
  }
  if (!date || !rates.USD || !rates.EUR) throw new Error("Missing Bank of Russia exchange rates");
  return { date: `${date[3]}-${date[2]}-${date[1]}`, rublesPerUnit: { USD: rates.USD, EUR: rates.EUR } };
}

export function parseInflationHistory(html: string): InflationReading[] {
  const table = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)]
    .map(([, body]) => body)
    .find((body) => /<th[^>]*>\s*Инфляция,\s*%\s*г\/г\s*<\/th>/i.test(body));
  if (!table) throw new Error("Missing Bank of Russia inflation table");

  const readings = new Map<string, InflationReading>();
  for (const [, row] of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([^<]*)<\/td>/gi)].map(([, value]) => value.trim());
    const month = cells[0]?.match(/^(0[1-9]|1[0-2])\.(\d{4})$/);
    if (cells.length !== 4 || !month || !/^-?\d+(?:[,.]\d+)?$/.test(cells[2])) continue;
    const key = `${month[2]}-${month[1]}`;
    readings.set(key, { month: key, yearOverYearPercent: Number(cells[2].replace(",", ".")) });
  }
  if (!readings.size) throw new Error("Missing Bank of Russia inflation readings");
  return [...readings.values()].sort((a, b) => b.month.localeCompare(a.month));
}

async function fetchPublication(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`Bank of Russia returned HTTP ${response.status}`);
  return response.text();
}

function cachePublication<T>(load: () => Promise<T>) {
  let value: T | undefined;
  let refreshAt = 0;
  let pending: Promise<T> | undefined;
  return () => {
    if (value !== undefined && Date.now() < refreshAt) return Promise.resolve(value);
    pending ??= load().then((result) => {
      value = result;
      refreshAt = Date.now() + 60 * 60_000;
      return result;
    }).catch((error) => {
      if (value === undefined) throw error;
      refreshAt = Date.now() + 60_000;
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

export const getExchangeRates = cachePublication(async () =>
  parseExchangeRates(await fetchPublication(`${bank}/scripts/XML_daily.asp`)));

export const getInflationHistory = cachePublication(async () => {
  const range = new URLSearchParams({
    "UniDbQuery.Posted": "True",
    "UniDbQuery.From": "17.09.2013",
    "UniDbQuery.To": moscowDate.format(new Date()),
  });
  return parseInflationHistory(await fetchPublication(`${bank}/hd_base/infl/?${range}`));
});
