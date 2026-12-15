import { describe, expect, it } from 'vitest';
import type { Asset } from '../../shared/types';
import { assetEmoji, assetProfit, depositBalanceChange, depositTerm, exchangeRate, moneyFormatter, portfolioSummary, upcomingDeposits } from './portfolio';

const asset = (fields: Partial<Asset> = {}): Asset => ({ id: 'one', name: 'Asset', category: 'STOCK', quantity: 13,
  pricingSource: 'MOEX', stockCostBasisRub: 100, currentValueRub: 125, inflationAdjustedRub: 110, ...fields });

describe('portfolio figures', () => {
  it('counts calendar days and clamps deposit progress outside the term', () => {
    expect(depositTerm('2024-02-28', '2024-03-01', '2024-02-29')).toEqual({ elapsedDays: 1, totalDays: 2, percent: 50 });
    expect(depositTerm('2026-03-01', '2026-03-11', '2026-02-28')?.percent).toBe(0);
    expect(depositTerm('2026-03-01', '2026-03-11', '2026-03-12')?.percent).toBe(100);
    expect(depositTerm('2026-03-01', null)).toBeNull();
  });

  it('shows the change in deposit balance against the starting amount', () => {
    const deposit = asset({ category: 'DEPOSIT', manualValueRub: 100, currentValueRub: 112, inflationAdjustedRub: 97 });
    expect(depositBalanceChange(deposit)).toBeCloseTo(0.12);
    expect(depositBalanceChange(deposit, true)).toBeCloseTo(-0.03);
    expect(depositBalanceChange({ ...deposit, manualValueRub: 0 })).toBeNull();
  });

  it('quotes one unit of the first currency in the selected second currency', () => {
    const rates = { date: '2026-12-15', rublesPerUnit: { USD: 80, EUR: 100 } };
    expect(exchangeRate('USD', 'RUB', rates)).toBe(80);
    expect(exchangeRate('EUR', 'RUB', rates)).toBe(100);
    expect(exchangeRate('RUB', 'USD', rates)).toBe(0.0125);
    expect(exchangeRate('EUR', 'USD', rates)).toBe(1.25);
    expect(exchangeRate('RUB', 'EUR', rates)).toBe(0.01);
    expect(exchangeRate('USD', 'EUR', rates)).toBe(0.8);
    expect(exchangeRate('EUR', 'USD', null)).toBeNull();
  });

  it('converts ruble amounts at the quoted rate and keeps rubles when no rate is available', () => {
    const rates = { date: '2026-12-15', rublesPerUnit: { USD: 80, EUR: 100 } };
    expect(moneyFormatter('RUB', rates)(1200)).toBe('1,200 ₽');
    expect(moneyFormatter('USD', rates)(1200)).toBe('$15.00');
    expect(moneyFormatter('EUR', rates)(-1200)).toBe('-€12.00');
    expect(moneyFormatter('EUR', rates)(null)).toBe('—');
    expect(moneyFormatter('EUR', null)(1200)).toBe('1,200 ₽');
  });
  it('rounds card amounts to whole units in each display currency', () => {
    const rates = { date: '2026-12-15', rublesPerUnit: { USD: 80, EUR: 100 } };
    expect(moneyFormatter('RUB', rates, 'whole')(1200.75)).toBe('1,201 ₽');
    expect(moneyFormatter('USD', rates, 'whole')(1240.50)).toBe('$16');
    expect(moneyFormatter('EUR', rates, 'whole')(1240.50)).toBe('€12');
    expect(moneyFormatter('EUR', rates, 'whole')(-25)).toBe('€0');
    expect(moneyFormatter('USD', null, 'whole')(1200.75)).toBe('1,201 ₽');
  });
  it('weights the category return by recorded cost and flags uncovered assets', () => {
    const result = portfolioSummary([asset(), asset({ stockCostBasisRub: 300, currentValueRub: 330, inflationAdjustedRub: 315 }),
      asset({ stockCostBasisRub: undefined, currentValueRub: 20, inflationAdjustedRub: 17 })]);
    expect(result).toEqual({ total: 475, nominalReturn: 55 / 400, inflationLoss: 33, partialReturn: true });
  });

  it('keeps unknown returns unknown, and uses the real cost basis where available', () => {
    expect(portfolioSummary([asset({ stockCostBasisRub: undefined })]).nominalReturn).toBeNull();
    expect(assetProfit(asset({ stockInflationAdjustedCostBasisRub: 105 }), true)).toBe(5);
    expect(assetProfit(asset({ category: 'NON_FINANCIAL', purchaseCostRub: 100 }), true)).toBe(10);
  });

  it('subtracts the tax on nominal deposit interest from nominal and real profit', () => {
    const deposit = asset({ category: 'DEPOSIT', manualValueRub: 100, taxProfitPercent: 20 });
    expect(assetProfit(deposit)).toBe(20);
    expect(assetProfit(deposit, true)).toBe(5);
  });

  it('keeps emoji stable and only lists deposits maturing in the next seven days', () => {
    expect(assetEmoji('abc')).toBe(assetEmoji('abc'));
    const later = asset({ id: 'late', category: 'DEPOSIT', depositCloseDate: '2026-12-24' });
    const soon = asset({ id: 'soon', category: 'DEPOSIT', depositCloseDate: '2026-12-18' });
    expect(upcomingDeposits([later, soon, asset()], new Date(2026, 11, 15))).toEqual([soon]);
  });
});
