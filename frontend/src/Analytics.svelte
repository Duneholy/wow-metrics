<script lang="ts">
  import { onMount } from 'svelte';
  import type { BankRateReading, DisplayCurrency, ExchangeRateReading, ExchangeRates, InflationReading, OfzYields } from '../../shared/types';
  import { request } from './api';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';
  import { exchangeRate, formatDate, moscowCalendarDate } from './portfolio';

  let { displayCurrency, exchangeRates, rateError, retryRates }: {
    displayCurrency: DisplayCurrency;
    exchangeRates: ExchangeRates | null;
    rateError: boolean;
    retryRates: () => void;
  } = $props();

  const indicators = {
    inflation: { label: 'inflation', card: 'Current inflation', history: 'Inflation history', endpoint: '/inflation' },
    rate: { label: 'Bank of Russia rate', card: 'Current key rate', history: 'Bank of Russia rate history', endpoint: '/bank-rate' },
  } as const;
  const tabs = [
    { id: 'portfolio', label: 'Portfolio' },
    { id: 'economics', label: 'Economics' },
    { id: 'rates', label: 'Rates' },
  ] as const;
  type Indicator = keyof typeof indicators;
  type Tab = typeof tabs[number]['id'];
  type Reading = InflationReading | BankRateReading;
  type Archive = 'ofz' | 'fx';
  type History = Indicator | 'ofz' | DisplayCurrency;
  type HistoryMonth = { month: string; value?: string; yields?: OfzYields['yieldPercent']; label?: string };
  type ArchiveResponse<T> = { readings: T[]; archiveComplete: boolean };

  const currentMonth = moscowCalendarDate().slice(0, 7);
  const currentYear = Number(currentMonth.slice(0, 4));
  const period = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' });
  const percent = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 2 });
  const quoteNumber = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ofzMaturities = [1, 3, 5] as const;
  const currencies: readonly DisplayCurrency[] = ['RUB', 'USD', 'EUR'];
  const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);

  let active = $state<Tab>('economics');
  let history = $state<History | null>(null);
  let readingsByIndicator = $state.raw<Partial<Record<Indicator, Reading[]>>>({});
  let failures = $state<Record<Indicator, boolean>>({ inflation: false, rate: false });
  const controllers = new Map<Indicator, AbortController>();
  let ofzYields = $state.raw<OfzYields | null>(null);
  let ofzFailed = $state(false);
  let ofzRequest: AbortController | undefined;
  let currencyPairs = $derived(currencies.filter((base) => base !== displayCurrency));
  let ofzArchive = $state.raw<ArchiveResponse<OfzYields> | null>(null);
  let fxArchive = $state.raw<ArchiveResponse<ExchangeRateReading> | null>(null);
  const archiveRequests = new Map<Archive, AbortController>();
  const archiveErrors = $state<Record<Archive, boolean>>({ ofz: false, fx: false });
  let selectedArchive: Archive | null = $derived(history === 'ofz' ? 'ofz' : history && isCurrency(history) ? 'fx' : null);
  let archiveData = $derived(selectedArchive === 'ofz' ? ofzArchive : selectedArchive === 'fx' ? fxArchive : null);
  let years = $derived.by(() => {
    if (!history) return [];
    const groups = new Map<number, HistoryMonth[]>([[currentYear, []]]);
    for (const reading of historyMonths(history)) {
      const year = Number(reading.month.slice(0, 4));
      const months = groups.get(year) ?? [];
      months.push(reading);
      groups.set(year, months);
    }
    if (history === 'rate') groups.set(1991, []);
    return [...groups];
  });

  function isCurrency(key: History): key is DisplayCurrency {
    return key === 'RUB' || key === 'USD' || key === 'EUR';
  }

  function historyMonths(key: History): HistoryMonth[] {
    if (key === 'ofz') {
      return (ofzArchive?.readings ?? []).map((reading) => ({ month: reading.date.slice(0, 7), yields: reading.yieldPercent }));
    }
    if (isCurrency(key)) {
      return (fxArchive?.readings ?? []).flatMap((reading) => {
        const quote = exchangeRate(key, displayCurrency, reading);
        return quote === null ? [] : [{ month: reading.date.slice(0, 7), value: quoteNumber.format(quote) }];
      });
    }
    return (readingsByIndicator[key] ?? []).map((reading) => ({
      month: reading.month, value: formatReading(reading), label: detailLabel(reading),
    }));
  }

  function formatReading(reading: Reading) {
    const value = 'kind' in reading ? reading.valuePercent : reading.yearOverYearPercent ?? reading.monthOverMonthPercent;
    return percent.format(value / 100);
  }

  function detailLabel(reading: Reading) {
    if ('kind' in reading) return reading.kind === 'refinancing' ? 'Refinancing rate' : '';
    return reading.yearOverYearPercent === null ? 'Month over month' : '';
  }

  onMount(() => {
    void load('inflation');
    void load('rate');
    void loadOfz();
    return () => {
      controllers.forEach((request) => request.abort());
      archiveRequests.forEach((request) => request.abort());
      ofzRequest?.abort();
    };
  });

  function tabKey(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.id === active);
    const offset = event.key === 'ArrowLeft' ? -1 : 1;
    let nextIndex = (index + offset + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    active = tabs[nextIndex].id;
    document.getElementById(`analytics-tab-${active}`)?.focus();
  }

  async function load(indicator: Indicator) {
    controllers.get(indicator)?.abort();
    const pending = new AbortController();
    controllers.set(indicator, pending);
    failures[indicator] = false;
    try {
      const { readings } = await request<{ readings: Reading[] }>(indicators[indicator].endpoint, { signal: pending.signal });
      if (!pending.signal.aborted) {
        readingsByIndicator = { ...readingsByIndicator, [indicator]: readings };
        failures[indicator] = !readings.length;
      }
    } catch {
      if (!pending.signal.aborted) failures[indicator] = true;
    } finally {
      if (controllers.get(indicator) === pending) controllers.delete(indicator);
    }
  }

  async function loadOfz() {
    ofzRequest?.abort();
    const pending = new AbortController();
    ofzRequest = pending;
    ofzFailed = false;
    try {
      const yields = await request<OfzYields>('/ofz-yields', { signal: pending.signal });
      if (!pending.signal.aborted) ofzYields = yields;
    } catch {
      if (!pending.signal.aborted) ofzFailed = true;
    }
  }

  function openArchive(key: 'ofz' | DisplayCurrency) {
    history = key;
    const type = key === 'ofz' ? 'ofz' : 'fx';
    const existing = type === 'ofz' ? ofzArchive : fxArchive;
    if (!existing?.archiveComplete && !archiveRequests.has(type)) void loadArchive(type);
  }

  async function loadArchive(type: Archive) {
    archiveRequests.get(type)?.abort();
    const pending = new AbortController();
    archiveRequests.set(type, pending);
    archiveErrors[type] = false;
    try {
      if (type === 'ofz') {
        const result = await request<ArchiveResponse<OfzYields>>('/ofz-yields/history', { signal: pending.signal });
        if (!pending.signal.aborted) ofzArchive = result;
      } else {
        const result = await request<ArchiveResponse<ExchangeRateReading>>('/exchange-rates/history', { signal: pending.signal });
        if (!pending.signal.aborted) fxArchive = result;
      }
    } catch {
      if (!pending.signal.aborted) archiveErrors[type] = true;
    } finally {
      if (archiveRequests.get(type) === pending) archiveRequests.delete(type);
    }
  }
</script>

<section class="analytics-page" aria-labelledby="screen-title">
  <h1 id="screen-title" tabindex="-1">Analytics</h1>
  <div class="analytics-tabs" role="tablist" aria-label="Analytics sections">
    {#each tabs as tab (tab.id)}
      <button id={`analytics-tab-${tab.id}`} type="button" role="tab" aria-selected={tab.id === active}
        aria-controls={`analytics-panel-${tab.id}`} tabindex={tab.id === active ? 0 : -1} onclick={() => { active = tab.id; }} onkeydown={tabKey}>
        {tab.label}
      </button>
    {/each}
  </div>
  <div id="analytics-panel-portfolio" role="tabpanel" aria-labelledby="analytics-tab-portfolio" hidden={active !== 'portfolio'} tabindex="0"></div>
  <div id="analytics-panel-economics" role="tabpanel" aria-labelledby="analytics-tab-economics" hidden={active !== 'economics'}>
    <div class="analytics-cards">
      {#each (['inflation', 'rate'] as const) as key}
        {@const indicator = indicators[key]}
        {@const latest = readingsByIndicator[key]?.[0]}
        <div>
          <button class="metric analytics-card" class:rate-card={key === 'rate'} type="button"
            aria-haspopup="dialog" disabled={!latest} onclick={() => { history = key; }}>
            <span class="analytics-card-title">{indicator.card} <Icon name="next" /></span>
            <strong>{latest ? formatReading(latest) : '—'}</strong>
            <small>
              {#if latest}
                {#if 'kind' in latest}
                  Bank of Russia · {formatDate(latest.date)}
                {:else}
                  Russia · {period.format(monthDate(latest.month))} · Year over year
                {/if}
              {:else}
                {failures[key] ? 'Data unavailable' : 'Loading…'}
              {/if}
            </small>
          </button>
          {#if failures[key]}<div class="load-error" role="alert"><span>Could not load {indicator.label} data.</span><button class="text-button" type="button" onclick={() => load(key)}>Retry</button></div>{/if}
        </div>
      {/each}
      <div class="ofz-panel">
        <button class="metric analytics-card ofz-card" type="button" aria-haspopup="dialog" onclick={() => openArchive('ofz')}>
          <span class="analytics-card-title">Government bond yields (OFZ) <Icon name="next" /></span>
          <span class="ofz-yields">
            {#each ofzMaturities as years (years)}
              <span>
                <small>{years} {years === 1 ? 'year' : 'years'}</small>
                <strong>{ofzYields ? percent.format(ofzYields.yieldPercent[years] / 100) : '—'}</strong>
              </span>
            {/each}
          </span>
          <small>
            {#if ofzYields}
              {formatDate(ofzYields.date)} · Bank of Russia
            {:else}
              {ofzFailed ? 'Data unavailable' : 'Loading…'}
            {/if}
          </small>
        </button>
        {#if ofzFailed}<div class="load-error" role="alert"><span>Could not load government bond yields.</span><button class="text-button" type="button" onclick={loadOfz}>Retry</button></div>{/if}
      </div>
    </div>
  </div>
  <div id="analytics-panel-rates" role="tabpanel" aria-labelledby="analytics-tab-rates" hidden={active !== 'rates'}>
    <div class="analytics-cards">
      {#each currencyPairs as base (base)}
        {@const value = exchangeRate(base, displayCurrency, exchangeRates)}
        <button class="metric analytics-card exchange-card" type="button" aria-label={`${base}/${displayCurrency}`}
          aria-haspopup="dialog" onclick={() => openArchive(base)}>
          <span class="analytics-card-title">{base}/{displayCurrency} <Icon name="next" /></span>
          <strong>{value === null ? '—' : quoteNumber.format(value)}</strong>
          <small>
            {#if exchangeRates && value !== null}
              {formatDate(exchangeRates.date)} · Bank of Russia rates
            {:else}
              {rateError ? 'Data unavailable' : 'Loading…'}
            {/if}
          </small>
        </button>
      {/each}
      {#if rateError && !exchangeRates}<div class="load-error exchange-error" role="alert"><span>Could not load exchange rates.</span><button class="text-button" type="button" onclick={retryRates}>Retry</button></div>{/if}
    </div>
  </div>
</section>

{#if history}
  {#key history}
    <Modal title={history === 'ofz' ? 'Government bond yield history (OFZ)' : isCurrency(history)
      ? `${history}/${displayCurrency} history` : indicators[history].history} close={() => { history = null; }}>
      {#if history === 'inflation'}
        <p class="muted analytics-source">Year-over-year change in consumer prices in Russia. Earlier readings use monthly <a href="https://rosstat.gov.ru/statistics/price" target="_blank" rel="noopener noreferrer">Rosstat</a> indices. From September 2013, readings come from the <a href="https://www.cbr.ru/hd_base/infl/" target="_blank" rel="noopener noreferrer">Bank of Russia</a>.</p>
      {:else if history === 'rate'}
        <p class="muted analytics-source">Rate at month end, or latest available date for the current month. <a href="https://www.cbr.ru/hd_base/KeyRate/" target="_blank" rel="noopener noreferrer">Key rate</a> since September 2013 and <a href="https://www.cbr.ru/statistics/idkp_br/refinancing_rates1/" target="_blank" rel="noopener noreferrer">refinancing rate</a> before then.</p>
      {:else if history === 'ofz'}
        <p class="muted analytics-source">Annual yields on the last published date of each month. <a href="https://www.cbr.ru/hd_base/zcyc_params/" target="_blank" rel="noopener noreferrer">Bank of Russia yield curve</a>.</p>
      {:else}
        <p class="muted analytics-source">The last published exchange rate for each month, in {displayCurrency} per 1 {history}.
          {#if history === 'RUB' || displayCurrency === 'RUB'}Rates before 1998 use redenominated rubles.{/if}
          <a href="https://www.cbr.ru/currency_base/dynamics/" target="_blank" rel="noopener noreferrer">Bank of Russia exchange rates</a>.
        </p>
      {/if}
      {#if selectedArchive && !archiveData && !archiveErrors[selectedArchive]}
        <p class="muted" role="status">Loading history…</p>
      {/if}
      {#if selectedArchive && (archiveErrors[selectedArchive] || archiveData && !archiveData.archiveComplete)}
        <div class="load-error" role="alert">
          <span>{archiveData?.readings.length ? 'Some archived months are unavailable.' : 'Could not load the history.'}</span>
          <button class="text-button" type="button" onclick={() => { if (selectedArchive) void loadArchive(selectedArchive); }}>Retry</button>
        </div>
      {/if}
      {#if !selectedArchive || archiveData?.readings.length}
        <div class="analytics-years" class:ofz-history={history === 'ofz'}>
          {#each years as [year, months] (year)}
            {@const december = months.find((reading) => reading.month.endsWith('-12'))}
            {@const current = year === currentYear}
            <details open={current} class:current-year={current}>
              <summary aria-current={current ? 'date' : undefined}>
                <strong>{year}</strong>
                {#if december?.value}<span class="december-value" title="December reading"><small>Dec</small> {december.value}</span>{/if}
                <Icon name="next" />
              </summary>
              {#if months.length || current}
                {#if history === 'inflation' && year === 1991}
                  <p class="muted analytics-year-note">January through November compare prices with the previous month.</p>
                {/if}
                <ul class="analytics-months">
                  {#if current && !months.some((reading) => reading.month === currentMonth)}
                    <li class="current-month" aria-current="date"><time datetime={currentMonth}>{monthName.format(monthDate(currentMonth))}</time><small>Awaiting publication</small></li>
                  {/if}
                  {#each months as reading (reading.month)}
                    {@const isCurrentMonth = reading.month === currentMonth}
                    <li class:current-month={isCurrentMonth} aria-current={isCurrentMonth ? 'date' : undefined}>
                      <span><time datetime={reading.month}>{monthName.format(monthDate(reading.month))}</time>{#if reading.label}<small>{reading.label}</small>{/if}</span>
                      {#if reading.yields}
                        <dl class="ofz-month-values">
                          {#each ofzMaturities as maturity (maturity)}
                            <div><dt>{maturity}Y</dt><dd>{percent.format(reading.yields[maturity] / 100)}</dd></div>
                          {/each}
                        </dl>
                      {:else}<strong>{reading.value}</strong>{/if}
                    </li>
                  {/each}
                </ul>
              {:else}
                <p class="muted analytics-year-note">{history === 'rate' && year === 1991 ? 'The Bank of Russia refinancing rate archive begins in January 1992.' : 'No readings published for this year yet.'}</p>
              {/if}
            </details>
          {/each}
        </div>
      {/if}
    </Modal>
  {/key}
{/if}
