<script lang="ts">
  import { onMount } from 'svelte';
  import type { Asset, AssetActivity } from '../../shared/types';
  import { request } from './api';
  import Icon from './Icon.svelte';
  import { assetEmoji, formatDate, formatQuantity } from './portfolio';

  let { assets, money }: { assets: Asset[]; money: (value: number | null) => string } = $props();
  let assetEmojis = $derived(new Map(assets.map(({ id, emoji }) => [id, emoji])));

  let items = $state.raw<AssetActivity[]>([]);
  let cursor = $state<string | null>(null);
  let busy = $state(true);
  let error = $state('');
  let controller: AbortController | undefined;
  const labels = { ASSET_ADDED: 'Asset added', ASSET_UPDATED: 'Asset updated', ASSET_REMOVED: 'Asset removed',
    TRADE_RECORDED: 'Transaction recorded', TRADE_UPDATED: 'Transaction updated', TRADE_REMOVED: 'Transaction removed' };
  const trades = { BUY: 'Purchase', SELL: 'Sale', DIVIDEND: 'Dividend' };

  onMount(() => {
    void load();
    return () => controller?.abort();
  });

  async function load(next?: string) {
    controller?.abort();
    const pending = new AbortController();
    controller = pending;
    busy = true;
    error = '';
    try {
      const page = await request<{ items: AssetActivity[]; nextCursor: string | null }>(next ? `/history?cursor=${encodeURIComponent(next)}` : '/history', { signal: pending.signal });
      if (pending.signal.aborted) return;
      items = next ? [...items, ...page.items] : page.items;
      cursor = page.nextCursor;
    } catch {
      if (!pending.signal.aborted) error = 'Could not load your history.';
    } finally {
      if (!pending.signal.aborted) busy = false;
    }
  }
</script>

<section aria-labelledby="screen-title" class="history-page" aria-busy={busy}>
  <h1 id="screen-title" tabindex="-1">History</h1>
  {#if items.length}
    <ul class="asset-list activity-list">
      {#each items as item, index (item.id)}
        {#if index === 0 || item.occurredAt.slice(0, 10) !== items[index - 1].occurredAt.slice(0, 10)}
          <li class="activity-day"><time datetime={item.occurredAt.slice(0, 10)}>{formatDate(item.occurredAt)}</time></li>
        {/if}
        <li class="activity-row">
          <span class="asset-emoji" aria-hidden="true">{assetEmoji(item.assetId, assetEmojis.get(item.assetId))}</span>
          <div class="activity-text"><strong>{item.assetName}</strong><small>{item.kind === 'TRADE_RECORDED' && item.transactionType ? trades[item.transactionType] : labels[item.kind]}{item.details ? ` · ${item.details}` : ''}</small></div>
          {#if item.amountRub !== null}<div class="activity-value"><strong>{money(item.amountRub)}</strong>{#if item.quantity !== null && item.quantity !== 0}<small>{formatQuantity(item.quantity)} units</small>{/if}</div>{/if}
        </li>
      {/each}
    </ul>
  {:else if !busy && !error}
    <div class="empty-state activity-empty"><Icon name="history" /><p>No asset activity yet.</p></div>
  {/if}
  {#if error}<div class="load-error" role="alert"><span>{error}</span><button class="text-button" onclick={() => load(cursor ?? undefined)}>Retry</button></div>{/if}
  {#if busy}<p class="muted history-loading" role="status">Loading history…</p>
  {:else if cursor && !error}<button class="text-button history-more" onclick={() => load(cursor ?? undefined)}>Load more</button>{/if}
</section>
