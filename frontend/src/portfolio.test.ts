import { describe, expect, it } from 'vitest';
import type { Asset } from '../../shared/types';
import { assetEmoji, assetProfit, moneyFormatter, portfolioSummary, upcomingDeposits } from './portfolio';

const asset = (fields: Partial<Asset> = {}): Asset => ({ id: 'one', name: 'Asset', category: 'STOCK', quantity: 13,
  pricingSource: 'MOEX', stockCostBasisRub: 100, currentValueRub: 125, inflationAdjustedRub: 110, ...fields });

describe('portfolio figures', () => {
  it('converts ruble amounts at the quoted rate and keeps rubles when no rate is available', () => {
    const rates = { date: '2026-12-15', rublesPerUnit: { USD: 80, EUR: 100 } };
    expect(moneyFormatter('RUB', rates)(1200)).toBe('1,200 ₽');
    expect(moneyFormatter('USD', rates)(1200)).toBe('$15.00');
    expect(moneyFormatter('EUR', rates)(-1200)).toBe('-€12.00');
    expect(moneyFormatter('EUR', rates)(null)).toBe('—');
    expect(moneyFormatter('EUR', null)(1200)).toBe('1,200 ₽');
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
