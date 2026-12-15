import assert from "node:assert/strict";
import { test } from "node:test";
import { parseExchangeRates, parseInflationHistory } from "./marketData.js";

test("exchange rates use the quote date and rubles per unit, including quoted multiples", () => {
  const usd = "<Valute ID=\"1\"><CharCode>USD</CharCode><Nominal>10</Nominal><Value>800,5</Value></Valute>";
  const eur = "<Valute ID=\"2\"><CharCode>EUR</CharCode><Nominal>1</Nominal><Value>94,25</Value></Valute>";
  assert.deepEqual(parseExchangeRates(`<ValCurs Date="15.12.2026">${usd}${eur}</ValCurs>`), {
    date: "2026-12-15", rublesPerUnit: { USD: 80.05, EUR: 94.25 },
  });
  assert.throws(() => parseExchangeRates(`<ValCurs Date="15.12.2026">${usd}</ValCurs>`));
});

test("inflation history reads the year-over-year column and keeps only published months", () => {
  const html = `<table>
    <tr><th>Дата</th><th>Ключевая ставка</th><th>Инфляция, % г/г</th><th>Цель</th></tr>
    <tr><td>12.2025</td><td>12,00</td><td>4,25</td><td>4,0</td></tr>
    <tr><td>10.2026</td><td>10,00</td><td>-0,5</td><td>4,0</td></tr>
    <tr><td>11.2026</td><td>10,00</td><td>—</td><td>4,0</td></tr>
  </table>`;
  assert.deepEqual(parseInflationHistory(html), [
    { month: "2026-10", yearOverYearPercent: -0.5 },
    { month: "2025-12", yearOverYearPercent: 4.25 },
  ]);
  assert.throws(() => parseInflationHistory("<table><tr><td>10.2026</td></tr></table>"));
});
