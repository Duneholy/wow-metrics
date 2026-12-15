<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { fly } from 'svelte/transition';
  import type { Asset, AssetCategory, AssetProfitMode, CategoryComparisonPeriod, DashboardPayload, DisplayCurrency, ExchangeRates, User } from '../../shared/types';
  import { getApiToken, request, setApiToken, setSessionExpiredCallback } from './api';
  import { fitCardText } from './fitCardText';
  import { assetEmoji, assetProfit, categories, depositBalanceChange, formatDate, formatPortfolioDate, formatQuantity, formatReturn, moneyFormatter, moscowCalendarDate, portfolioSummary, upcomingDeposits, valueTone } from './portfolio';
  import AssetForm from './AssetForm.svelte';
  import Analytics from './Analytics.svelte';
  import AssetDetails from './AssetDetails.svelte';
  import CategoryTrend from './CategoryTrend.svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';
  import History from './History.svelte';
  import Profile from './Profile.svelte';

  const noAssets: Asset[] = [];
  const comparisons = {
    DAY: { option: 'Yesterday', short: 'DoD' },
    MONTH: { option: 'Previous month', short: 'MoM' },
    YEAR: { option: 'Previous year', short: 'YoY' },
  } as const;
  let token = $state(getApiToken());
  let dashboard = $state.raw<DashboardPayload | null>(null);
  let slug = $state(location.hash.slice(1));
  let page = $derived(slug === 'analytics' || slug === 'history' || slug === 'settings' ? slug : 'home');
  let current = $derived(categories.find((category) => category.slug === slug));
  let assets = $derived(dashboard?.assets ?? noAssets);
  let grouped = $derived(Object.fromEntries(categories.map(({ id }) => [id, assets.filter((asset) => asset.category === id)])));
  let selected = $derived(current ? grouped[current.id] : noAssets);
  let totals = $derived(portfolioSummary(selected));
  let notices = $derived(upcomingDeposits(assets));
  let detail = $state.raw<Asset | null>(null);
  let activeDetail = $derived(detail && (assets.find((asset) => asset.id === detail?.id) ?? detail));
  let adding = $state.raw<{ category: AssetCategory } | null>(null);
  let panel = $state<'profile' | 'notifications' | null>(null);
  let confirmSignOut = $state(false);
  let displayName = $derived(dashboard?.user.nickname || dashboard?.user.login || '');
  let loadError = $state('');
  let authError = $state('');
  let loading = $state(false);
  let authBusy = $state(false);
  let register = $state(false);
  let login = $state('');
  let password = $state('');
  let apiKey = $state<string | undefined>();
  let currencyDraft = $state<DisplayCurrency | undefined>();
  let comparisonDraft = $state<CategoryComparisonPeriod | undefined>();
  let profitModeDraft = $state<AssetProfitMode | undefined>();
  let exchangeRates = $state.raw<ExchangeRates | null>(null);
  let rateError = $state(false);
  let rateRequest: AbortController | undefined;
  let displayCurrency = $derived(dashboard?.user.displayCurrency ?? 'RUB');
  let comparison = $derived(dashboard?.user.categoryComparisonPeriod ?? 'MONTH');
  let profitMode = $derived(dashboard?.user.assetProfitMode ?? 'NOMINAL');
  let onAnalytics = $derived(page === 'analytics');
  let money = $derived(moneyFormatter(displayCurrency, exchangeRates));
  let cardMoney = $derived(moneyFormatter(displayCurrency, exchangeRates, 'whole'));
  let settingsBusy = $state(false);
  let settingsError = $state('');
  let settingsSaved = $state(false);
  let dashboardRevision = 0;
  let transitionDuration = $state(165);
  let today = $state(moscowCalendarDate());

  function updateToday() {
    const day = moscowCalendarDate();
    if (day === today) return;
    today = day;
    if (token) void loadDashboard();
  }

  $effect(() => {
    const showRates = onAnalytics;
    if (!token || (!showRates && displayCurrency === 'RUB')) return;
    loadExchangeRates();
    return () => rateRequest?.abort();
  });

  function loadExchangeRates() {
    rateRequest?.abort();
    const pending = new AbortController();
    rateRequest = pending;
    rateError = false;
    void request<ExchangeRates>('/exchange-rates', { signal: pending.signal })
      .then((rates) => { if (!pending.signal.aborted) exchangeRates = rates; })
      .catch(() => { if (!pending.signal.aborted) rateError = true; });
  }

  function navigate() {
    slug = location.hash.slice(1);
    detail = null;
    adding = null;
    panel = null;
    confirmSignOut = false;
    window.scrollTo(0, 0);
    void tick().then(() => document.getElementById('screen-title')?.focus({ preventScroll: true }));
  }

  async function loadDashboard() {
    const revision = ++dashboardRevision;
    loadError = '';
    loading = true;
    try {
      const result = await request<DashboardPayload>('/dashboard');
      if (revision === dashboardRevision) dashboard = result;
    } catch (error) {
      if (revision === dashboardRevision && token) loadError = error instanceof Error ? error.message : 'Could not load your portfolio.';
    } finally {
      if (revision === dashboardRevision) loading = false;
    }
  }

  function assetDeleted(assetId: string) {
    if (detail?.id === assetId) detail = null;
    if (dashboard) {
      dashboard = { ...dashboard, assets: dashboard.assets.filter(({ id }) => id !== assetId) };
    }
    void loadDashboard();
  }

  async function loadAuthStatus() {
    try {
      const status = await request<{ hasUsers: boolean }>('/auth/status');
      if (!token && !authBusy) register = !status.hasUsers;
    } catch { /* The sign-in form can retry independently. */ }
  }

  function signOut() {
    dashboardRevision++;
    setApiToken(null);
    token = null;
    dashboard = null;
    detail = null;
    adding = null;
    panel = null;
    confirmSignOut = false;
    apiKey = undefined;
    currencyDraft = undefined;
    comparisonDraft = undefined;
    profitModeDraft = undefined;
    exchangeRates = null;
    settingsError = '';
    settingsSaved = false;
    settingsBusy = false;
    loading = false;
    loadError = '';
    password = '';
    void loadAuthStatus();
  }

  onMount(() => {
    const preferences = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => { transitionDuration = preferences.matches ? 0 : 165; };
    updateMotion();
    preferences.addEventListener('change', updateMotion);
    const calendarTimer = window.setInterval(updateToday, 30_000);
    setSessionExpiredCallback(signOut);
    if (token) void loadDashboard();
    else void loadAuthStatus();
    return () => {
      preferences.removeEventListener('change', updateMotion);
      window.clearInterval(calendarTimer);
    };
  });

  async function authenticate(event: SubmitEvent) {
    event.preventDefault();
    if (authBusy) return;
    authBusy = true;
    authError = '';
    try {
      const result = await request<{ token: string }>(register ? '/auth/register' : '/auth/login', {
        method: 'POST', body: JSON.stringify({ login: login.trim(), password }),
      });
      setApiToken(result.token);
      token = result.token;
      password = '';
      await loadDashboard();
    } catch (error) {
      authError = error instanceof Error ? error.message : 'Could not sign in.';
    } finally { authBusy = false; }
  }

  function showSavedProfile(profile: User) {
    if (dashboard?.user.login !== profile.login) return;
    dashboard = { ...dashboard, user: { ...dashboard.user, ...profile } };
    if (loading) void loadDashboard();
  }

  async function saveSettings(event: SubmitEvent) {
    event.preventDefault();
    if (settingsBusy) return;
    settingsBusy = true;
    settingsError = '';
    settingsSaved = false;
    const session = token;
    const changes = {
      ...(apiKey !== undefined && { coingeckoApiKey: apiKey.trim() || null }),
      ...(currencyDraft !== undefined && { displayCurrency: currencyDraft }),
      ...(comparisonDraft !== undefined && { categoryComparisonPeriod: comparisonDraft }),
      ...(profitModeDraft !== undefined && { assetProfitMode: profitModeDraft }),
    };
    try {
      const user = await request<DashboardPayload['user']>('/settings', {
        method: 'PATCH', body: JSON.stringify(changes),
      });
      if (token !== session) return;
      if (dashboard) dashboard = { ...dashboard, user };
      apiKey = undefined;
      currencyDraft = undefined;
      comparisonDraft = undefined;
      profitModeDraft = undefined;
      settingsSaved = true;
      if (loading || 'coingeckoApiKey' in changes) void loadDashboard();
    } catch (error) {
      if (token === session) settingsError = error instanceof Error ? error.message : 'Could not save your settings.';
    } finally { if (token === session) settingsBusy = false; }
  }
</script>

<svelte:window onhashchange={navigate} onfocus={updateToday} />

{#if !token}
  <main class="auth-shell">
    <section class="auth-card">
      <img class="brand-mark" src="/titan-portfolio-logo.png" alt="" width="38" height="38" />
      <h1>Titan Portfolio</h1>
      <p class="muted">{register ? 'Create your account' : 'Sign in to your portfolio'}</p>
      <form class="form-stack" onsubmit={authenticate}>
        <label>Username<input bind:value={login} autocomplete="username" required /></label>
        <label>Password<input type="password" bind:value={password} autocomplete={register ? 'new-password' : 'current-password'} required /></label>
        {#if authError}<p class="error" role="alert">{authError}</p>{/if}
        <button class="primary-button" disabled={authBusy}>{authBusy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
      </form>
      <button class="text-button" onclick={() => { register = !register; authError = ''; }}>{register ? 'Already have an account? Sign in' : 'Create an account'}</button>
    </section>
  </main>
{:else}
  <div class="app-shell">
    <header class="topbar">
      <button class="topbar-profile" type="button" aria-label={displayName ? `Profile for ${displayName}` : 'Profile'}
        aria-haspopup="dialog" disabled={!dashboard} onclick={() => { panel = 'profile'; }}>
        <span class="profile-picture" aria-hidden="true">
          {#if dashboard?.user.avatarDataUrl}<img src={dashboard.user.avatarDataUrl} alt="" />{:else}{displayName.slice(0, 1).toUpperCase() || 'U'}{/if}
        </span>
        <span class="topbar-name">{displayName}</span>
        <Icon name="next" />
      </button>
      <button class="icon-button notification-button" type="button" aria-label={notices.length ? `Notifications (${notices.length})` : 'Notifications'} title="Notifications" aria-haspopup="dialog" onclick={() => { panel = 'notifications'; }}><Icon name="bell" />{#if notices.length}<span class="notification-dot"></span>{/if}</button>
    </header>

    <main class="main-content" class:portfolio-home={page === 'home' && !current} aria-busy={loading && !dashboard}>
      {#if loadError}<div class="load-error" role="alert"><span>{loadError}</span><button class="text-button" type="button" onclick={loadDashboard}>Retry</button></div>{/if}
      {#if page !== 'analytics' && displayCurrency !== 'RUB' && !exchangeRates}
        <div class="load-error" role="status">
          <span>{rateError ? 'Exchange rates are unavailable. Amounts are shown in RUB.' : 'Loading exchange rates…'}</span>
          {#if rateError}<button class="text-button" type="button" onclick={loadExchangeRates}>Retry</button>{/if}
        </div>
      {/if}
      {#key current?.id ?? page}
        <div in:fly={{ y: 7, duration: transitionDuration }}>
          {#if current}
            {@const balance = dashboard ? cardMoney(totals.total) : '—'}
            {@const profit = formatReturn(totals.nominalReturn)}
            {@const inflationLoss = dashboard ? cardMoney(totals.inflationLoss) : '—'}
            <div class="category-heading">
              <a class="icon-button back-button" href="#home" aria-label="Back to portfolio"><Icon name="back" /></a>
              <h1 id="screen-title" tabindex="-1">{current.name}</h1>
              <button class="icon-button add-asset-button" type="button" aria-label={current.id === 'DEPOSIT' ? 'Add deposit' : 'Add asset'}
                aria-haspopup="dialog" disabled={!dashboard} onclick={() => { if (current) adding = { category: current.id }; }}><Icon name="add" /></button>
            </div>
            <!-- svelte-ignore a11y_no_noninteractive_tabindex (Summary cards scroll horizontally on phones.) -->
            <section class="metrics" aria-label="Category summary" tabindex="0"
              style:--balance-photo={`url('/images/category-metrics/${current.slug}-balance.png')`}
              style:--profit-photo={`url('/images/category-metrics/${current.slug}-profit.png')`}
              style:--inflation-photo={`url('/images/category-metrics/${current.slug}-inflation.png')`}>
              <article class="metric metric-value"><span use:fitCardText>Total assets</span><strong use:fitCardText={balance}>{balance}</strong></article>
              <article class="metric metric-profit">
                <span use:fitCardText>Profit</span>
                <div>
                  <strong use:fitCardText={profit}>{profit}</strong>
                  {#if totals.partialReturn}<small use:fitCardText>Based on recorded costs</small>{/if}
                </div>
              </article>
              <article class="metric metric-inflation"><span use:fitCardText>Lost to inflation</span><strong use:fitCardText={inflationLoss}>{inflationLoss}</strong></article>
            </section>
            <section class="asset-section" aria-labelledby="asset-heading">
              <div class="asset-section-heading"><h2 id="asset-heading">Assets</h2>{#if dashboard}<span>{selected.length}</span>{/if}</div>
              {#if !dashboard && loading}<p class="empty-state" role="status">Loading assets…</p>
              {:else if dashboard && !selected.length}<p class="empty-state">No assets in this category yet.</p>
              {:else}
                <ul class="asset-list">
                  {#each selected as asset (asset.id)}
                    {@const deposit = asset.category === 'DEPOSIT'}
                    {@const market = asset.category === 'STOCK' || asset.category === 'CRYPTO'}
                    {@const quoteMissing = market && asset.quantity > 0 && asset.pricingSource === 'MANUAL' && asset.manualValueRub == null}
                    {@const profit = quoteMissing ? null : deposit ? depositBalanceChange(asset, profitMode === 'REAL') : assetProfit(asset, profitMode === 'REAL')}
                    <li><button class="asset-row" type="button" onclick={() => { detail = asset; }}>
                      <span class="asset-emoji" aria-hidden="true">{assetEmoji(asset.id, asset.emoji)}</span>
                      <span class="asset-position">
                        {#if market}<span class="asset-quantity" title={`Quantity: ${formatQuantity(asset.quantity)}`}>{formatQuantity(asset.quantity)}</span>{/if}
                        <span class="asset-name" title={market ? asset.name : undefined}>{asset.name}</span>
                      </span>
                      <span class="asset-figures">
                        <span class="asset-profit" data-tone={valueTone(profit, deposit ? 0.0005 : 0.005)}
                          title={profitMode === 'REAL' ? 'Inflation-adjusted profit' : 'Profit'}>
                          {deposit ? formatReturn(profit) : profit === null ? '—' : `${profit > 0 ? '+' : ''}${money(profit)}`}
                        </span>
                        <strong class="asset-amount">{money(quoteMissing ? null : asset.currentValueRub)}</strong>
                      </span>
                    </button></li>
                  {/each}
                </ul>
              {/if}
            </section>
          {:else if page === 'analytics'}
            <Analytics {displayCurrency} {exchangeRates} {rateError} retryRates={loadExchangeRates} />
          {:else if page === 'history'}
            <History {assets} {money} />
          {:else if page === 'settings'}
            <section class="settings-page" aria-labelledby="screen-title">
              <h1 id="screen-title" tabindex="-1">Settings</h1>
              <form class="form-stack settings-form" onsubmit={saveSettings}>
                <label>Currency
                  <select value={currencyDraft ?? displayCurrency} disabled={settingsBusy || !dashboard} onchange={(event) => { currencyDraft = event.currentTarget.value as DisplayCurrency; settingsSaved = false; }}>
                    <option value="RUB">Russian ruble (RUB)</option>
                    <option value="USD">US dollar (USD)</option>
                    <option value="EUR">Euro (EUR)</option>
                  </select>
                </label>
                {#if displayCurrency !== 'RUB' && exchangeRates}
                  <p class="muted">Bank of Russia exchange rates · {formatDate(exchangeRates.date)}</p>
                {/if}
                <label>Home card comparison
                  <select value={comparisonDraft ?? comparison} disabled={settingsBusy || !dashboard} onchange={(event) => { comparisonDraft = event.currentTarget.value as CategoryComparisonPeriod; settingsSaved = false; }}>
                    <option value="DAY">{comparisons.DAY.option}</option>
                    <option value="MONTH">{comparisons.MONTH.option}</option>
                    <option value="YEAR">{comparisons.YEAR.option}</option>
                  </select>
                </label>
                <label>Profit in asset lists
                  <select value={profitModeDraft ?? profitMode} disabled={settingsBusy || !dashboard} onchange={(event) => { profitModeDraft = event.currentTarget.value as AssetProfitMode; settingsSaved = false; }}>
                    <option value="NOMINAL">Standard</option>
                    <option value="REAL">After inflation</option>
                  </select>
                </label>
                <label>CoinGecko API key<input value={apiKey ?? dashboard?.user.coingeckoApiKey ?? ''} type="password" autocomplete="off" disabled={settingsBusy || !dashboard} oninput={(event) => { apiKey = event.currentTarget.value; settingsSaved = false; }} /></label>
                {#if settingsError}<p class="error" role="alert">{settingsError}</p>{/if}
                {#if settingsSaved}<p class="muted" role="status">Settings saved.</p>{/if}
                <button class="primary-button" disabled={settingsBusy || !dashboard}>{settingsBusy ? 'Saving…' : 'Save settings'}</button>
              </form>
            </section>
          {:else}
            <h1 class="visually-hidden" id="screen-title" tabindex="-1">Portfolio</h1>
            <time class="portfolio-date" datetime={today}>{formatPortfolioDate(today)}</time>
            <nav class="categories" aria-label="Asset categories">
              {#each categories as category (category.id)}
                {@const change = dashboard?.categoryChanges?.[comparison]?.[category.id] ?? null}
                {@const balance = dashboard ? cardMoney(portfolioSummary(grouped[category.id]).total) : '—'}
                <a class="category-card" href={`#${category.slug}`} style:--tone={category.color}>
                  <span class="card-heading"><span>{category.name}</span><span class="card-symbol"><Icon name={category.id} /></span></span>
                  <CategoryTrend category={category.id} {change} />
                  <span class="card-bottom">
                    <span class="card-figures">
                      <strong use:fitCardText={balance}>{balance}</strong>
                      <span class="card-change" title={change === null ? 'No comparable asset value for the comparison date' : 'Change in combined asset value in RUB before inflation'}>
                        <b data-tone={valueTone(change, 0.0005)}>{formatReturn(change)}</b> <span>({comparisons[comparison].short})</span>
                      </span>
                    </span>
                    <span class="card-link"><Icon name="diagonal" /></span>
                  </span>
                </a>
              {/each}
            </nav>
          {/if}
        </div>
      {/key}
    </main>
    <footer>Titan Portfolio © <a href="https://github.com/Duneholy">Yury Mikhno</a></footer>
    <nav class="bottom-nav" aria-label="Main navigation">
      <a href="#home" aria-label="Home" title="Home" aria-current={page === 'home' ? 'page' : undefined}><Icon name="home" /></a>
      <a href="#analytics" aria-label="Analytics" title="Analytics" aria-current={page === 'analytics' ? 'page' : undefined}><Icon name="analytics" /></a>
      <a href="#history" aria-label="History" title="History" aria-current={page === 'history' ? 'page' : undefined}><Icon name="history" /></a>
      <a href="#settings" aria-label="Settings" title="Settings" aria-current={page === 'settings' ? 'page' : undefined}><Icon name="settings" /></a>
    </nav>
  </div>
{/if}

{#if activeDetail}
  {#key activeDetail.id}<AssetDetails asset={activeDetail} {money} refresh={loadDashboard} deleted={assetDeleted} close={() => { detail = null; }} />{/key}
{:else if panel === 'profile' && dashboard}
  <Profile user={dashboard.user} close={() => { if (panel === 'profile') panel = null; }} saved={showSavedProfile} confirmSignOut={() => { confirmSignOut = true; }} />
{:else if panel === 'notifications'}
  <Modal title="Notifications" close={() => { if (panel === 'notifications') panel = null; }}>
    {#if notices.length}
      <ul class="notification-list">
        {#each notices as notice (notice.id)}<li><strong>{notice.name}</strong><small>Matures {formatDate(notice.depositCloseDate!)}</small></li>{/each}
      </ul>
    {:else}<p class="muted">No new notifications.</p>{/if}
  </Modal>
{/if}

{#if adding}
  {@const entry = adding}
  <AssetForm category={entry.category} close={() => { if (adding === entry) adding = null; }}
    saved={() => { if (adding === entry) adding = null; void loadDashboard(); }} />
{/if}

{#if confirmSignOut}
  <Modal title="Log out?" close={() => { confirmSignOut = false; }}>
    <p class="muted">You’ll need to sign in again to view your portfolio.</p>
    <div class="confirmation-actions">
      <button class="secondary-button" type="button" onclick={() => { confirmSignOut = false; }}>Cancel</button>
      <button class="primary-button" type="button" onclick={signOut}>Log Out</button>
    </div>
  </Modal>
{/if}
