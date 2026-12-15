<script lang="ts">
  import type { Asset } from '../../shared/types';
  import { depositTerm, formatDate, moscowCalendarDate, valueTone } from './portfolio';

  let { asset, money }: { asset: Asset; money: (value: number | null) => string } = $props();

  const segments = Array.from({ length: 19 }, (_, index) => index);
  let opened = $derived(asset.acquisitionDate?.slice(0, 10) ?? (asset.createdAt ? moscowCalendarDate(new Date(asset.createdAt)) : null));
  let closes = $derived(asset.depositCloseDate?.slice(0, 10) ?? null);
  let term = $derived(depositTerm(opened, closes));
  let elapsedPercent = $derived(term ? Math.floor(term.percent) : undefined);
  let principal = $derived(asset.manualValueRub ?? null);
  let maturityValue = $derived(asset.depositMaturityValueRub ?? null);
  let maturityProfit = $derived(maturityValue !== null && principal !== null ? maturityValue - principal : null);
  let realProfit = $derived(principal === null ? null : asset.inflationAdjustedRub - principal);

  function signedAmount(value: number | null) {
    return value !== null && value > 0 ? `+${money(value)}` : money(value);
  }
</script>

<section class="deposit-detail" aria-label="Deposit overview">
  <div class="deposit-balance">
    <span>Current value</span>
    <strong>{money(asset.currentValueRub)}</strong>
  </div>

  <div class="deposit-term">
    <div class="deposit-progress-heading">
      <span>{term ? `${term.elapsedDays} / ${term.totalDays} days` : 'Deposit term'}</span>
      {#if term}<strong>{elapsedPercent}% elapsed</strong>{/if}
    </div>
    <div class="deposit-markers" aria-hidden="true">
      {#each [0, 50, 100] as mark (mark)}
        <span class:reached={term && term.percent >= mark}>{mark}%</span>
      {/each}
    </div>
    <div class="deposit-progress" role="progressbar" aria-label="Deposit term elapsed"
      aria-valuenow={elapsedPercent}
      aria-valuetext={term ? `${term.elapsedDays} of ${term.totalDays} days` : 'Dates unavailable'}>
      {#each segments as segment (segment)}
        <span style:--filled={`${Math.max(0, Math.min(100, (term?.percent ?? 0) * segments.length - segment * 100))}%`}></span>
      {/each}
    </div>
    <dl class="deposit-dates">
      <div>
        <dt>Opened</dt>
        <dd>{#if opened}<time datetime={opened}>{formatDate(opened)}</time>{:else}—{/if}</dd>
      </div>
      <div>
        <dt>Matures</dt>
        <dd>{#if closes}<time datetime={closes}>{formatDate(closes)}</time>{:else}—{/if}</dd>
      </div>
    </dl>
  </div>

  <dl class="deposit-terms-card">
    <div><dt>Starting amount</dt><dd>{money(principal)}</dd></div>
    <div><dt>Annual rate</dt><dd>{asset.depositRateAnnual == null ? '—' : `${asset.depositRateAnnual}%`}<small>{asset.depositInterestMode === 'AT_MATURITY' ? 'At maturity' : 'Monthly'}</small></dd></div>
    <div><dt>Balance at maturity / profit</dt><dd class="deposit-final-values"><span>{money(maturityValue)}</span> <span class="deposit-profit" data-tone={valueTone(maturityProfit)}>/ {signedAmount(maturityProfit)}</span></dd></div>
    <div><dt>Profit after inflation (today)</dt><dd class="deposit-profit" data-tone={valueTone(realProfit)}>{signedAmount(realProfit)}</dd></div>
  </dl>
</section>
