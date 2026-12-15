<script lang="ts">
  import { onMount } from 'svelte';
  import type { InflationReading } from '../../shared/types';
  import { request } from './api';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  const currentYear = new Date().getFullYear();
  const period = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' });
  const percent = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 2 });
  const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
  const formatInflation = (reading: InflationReading) => percent.format(reading.yearOverYearPercent / 100);

  let readings = $state.raw<InflationReading[]>([]);
  let latest = $derived(readings[0]);
  let years = $derived.by(() => {
    const groups = new Map<number, InflationReading[]>([[currentYear, []]]);
    for (const reading of readings) {
      const year = Number(reading.month.slice(0, 4));
      const months = groups.get(year) ?? [];
      months.push(reading);
      groups.set(year, months);
    }
    return [...groups];
  });
  let busy = $state(true);
  let error = $state(false);
  let showHistory = $state(false);
  let controller: AbortController | undefined;

  onMount(() => {
    void load();
    return () => controller?.abort();
  });

  async function load() {
    controller?.abort();
    const pending = new AbortController();
    controller = pending;
    busy = true;
    error = false;
    try {
      const result = await request<{ readings: InflationReading[] }>('/inflation', { signal: pending.signal });
      if (!pending.signal.aborted) readings = result.readings;
    } catch {
      if (!pending.signal.aborted) error = true;
    } finally {
      if (!pending.signal.aborted) busy = false;
    }
  }
</script>

<section class="analytics-page" aria-labelledby="screen-title" aria-busy={busy}>
  <h1 id="screen-title" tabindex="-1">Analytics</h1>
  <button class="metric inflation-card" type="button" aria-haspopup="dialog" disabled={!latest} onclick={() => { showHistory = true; }}>
    <span class="inflation-card-title">Current inflation <Icon name="next" /></span>
    <strong>{latest ? formatInflation(latest) : '—'}</strong>
    <small>{latest ? `Russia · ${period.format(monthDate(latest.month))} · Year over year` : busy ? 'Loading inflation…' : 'Data unavailable'}</small>
  </button>
  {#if error}<div class="load-error" role="alert"><span>Could not load inflation data.</span><button class="text-button" type="button" onclick={load}>Retry</button></div>{/if}
</section>

{#if showHistory}
  <Modal title="Inflation history" close={() => { showHistory = false; }}>
    <p class="muted inflation-source">Russia · Year-over-year change in consumer prices · <a href="https://www.cbr.ru/hd_base/infl/" target="_blank" rel="noopener noreferrer">Bank of Russia</a></p>
    <div class="inflation-years">
      {#each years as [year, months] (year)}
        {@const december = months.find((reading) => reading.month.endsWith('-12'))}
        <details open={year === currentYear}>
          <summary>
            <strong>{year}</strong>
            {#if december}<span title="December, year over year">{formatInflation(december)}</span>{/if}
            <Icon name="next" />
          </summary>
          {#if months.length}
            <ul class="inflation-months">
              {#each months as reading (reading.month)}
                <li><time datetime={reading.month}>{monthName.format(monthDate(reading.month))}</time><strong>{formatInflation(reading)}</strong></li>
              {/each}
            </ul>
          {:else}
            <p class="muted inflation-empty">No readings published for this year yet.</p>
          {/if}
        </details>
      {/each}
    </div>
  </Modal>
{/if}
