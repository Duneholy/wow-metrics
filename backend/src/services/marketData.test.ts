import assert from "node:assert/strict";
import { test } from "node:test";
import { historicalInflation, historicalRefinancing } from "./marketArchive.js";
import { parseCurrencyHistory, parseInflationHistory, parseKeyRateHistory, parseOfzHistory } from "./marketData.js";

test("historical exchange rates use rubles per unit and account for the 1998 redenomination", () => {
  const usd = `<ValCurs ID="R01235">
    <Record Date="30.12.1997" Id="R01235"><Nominal>1</Nominal><Value>5960,0000</Value></Record>
    <Record Date="01.01.1998" Id="R01235"><Nominal>1</Nominal><Value>5,9600</Value></Record>
    <Record Date="15.12.2026" Id="R01235"><Nominal>10</Nominal><Value>800,5</Value></Record>
  </ValCurs>`;
  assert.deepEqual(parseCurrencyHistory(usd, "USD"), [
    { date: "1997-12-30", rublesPerUnit: { USD: 5.96 } },
    { date: "1998-01-01", rublesPerUnit: { USD: 5.96 } },
    { date: "2026-12-15", rublesPerUnit: { USD: 80.05 } },
  ]);
  assert.throws(() => parseCurrencyHistory(usd, "EUR"));
});

test("OFZ yields match the published maturities and use the latest complete observation", () => {
  const html = `<table class="data spaced">
    <tr><th rowspan="2">Дата</th><th colspan="5">Срок до погашения, лет</th></tr>
    <tr><th>0,5</th><th>1</th><th>2</th><th>3</th><th>5</th></tr>
    <tr><td><a href="zcyc/">30.11.2026</a></td><td>12,00</td><td>13,00</td><td>14,00</td><td>15,00</td><td>16,00</td></tr>
    <tr><td><a href="zcyc/">11.12.2026</a></td><td>12,00</td><td>13,00</td><td>14,00</td><td>15,00</td><td>16,00</td></tr>
    <tr><td><a href="zcyc/">14.12.2026</a></td><td>12,00</td><td>13,01</td><td>14,00</td><td>15,03</td><td>16,05</td></tr>
    <tr><td><a href="zcyc/">15.12.2026</a></td><td>12,00</td><td>13,00</td><td>14,00</td><td>—</td><td>16,00</td></tr>
  </table>`;
  assert.deepEqual(parseOfzHistory(html), [
    { date: "2026-12-14", yieldPercent: { 1: 13.01, 3: 15.03, 5: 16.05 } },
    { date: "2026-11-30", yieldPercent: { 1: 13, 3: 15, 5: 16 } },
  ]);
  assert.throws(() => parseOfzHistory(html.replace("<th>3</th>", "<th>4</th>")));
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

test("the historical CPI archive distinguishes early monthly figures from cumulative annual inflation", () => {
  assert.equal(historicalInflation[0].month, "2013-08");
  assert.equal(historicalInflation.length, (2013 - 1991) * 12 + 8);
  assert.deepEqual(historicalInflation.at(-1), { month: "1991-01", yearOverYearPercent: null, monthOverMonthPercent: 6.2 });
  assert.deepEqual(historicalInflation.find((reading) => reading.month === "1991-12"), {
    month: "1991-12", yearOverYearPercent: 160.4,
  });
  assert.deepEqual(historicalInflation.find((reading) => reading.month === "1992-01"), {
    month: "1992-01", yearOverYearPercent: 746.67,
  });
});

test("the rate archive uses month-end refinancing rates and the last published daily key rate", () => {
  assert.deepEqual(historicalRefinancing[0], { month: "2013-08", date: "2013-08-31", valuePercent: 8.25, kind: "refinancing" });
  assert.deepEqual(historicalRefinancing.at(-1), { month: "1992-01", date: "1992-01-31", valuePercent: 20, kind: "refinancing" });
  assert.equal(historicalRefinancing.find((reading) => reading.month === "1998-06")?.valuePercent, 80);

  const html = `<table>
    <tr><th>Дата</th><th>Ставка</th></tr>
    <tr><td>12.12.2026</td><td>14,50</td></tr>
    <tr><td>30.11.2026</td><td>14,50</td></tr>
    <tr><td>15.12.2026</td><td>14,00</td></tr>
  </table>`;
  assert.deepEqual(parseKeyRateHistory(html), [
    { month: "2026-12", date: "2026-12-15", valuePercent: 14, kind: "key" },
    { month: "2026-11", date: "2026-11-30", valuePercent: 14.5, kind: "key" },
  ]);
});
