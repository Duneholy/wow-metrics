<script lang="ts">
  import { onMount } from 'svelte';
  import type { Asset, CryptoTransaction } from '../../shared/types';
  import { request } from './api';
  import { assetEmoji, assetProfit, costBasis, formatDate, formatQuantity } from './portfolio';
  import Modal from './Modal.svelte';
  import AssetForm from './AssetForm.svelte';
  import DepositDetails from './DepositDetails.svelte';
  import Icon from './Icon.svelte';

  let { asset, money, close, refresh, deleted }: {
    asset: Asset; money: (value: number | null) => string; close: () => void; refresh: () => Promise<void>; deleted: (assetId: string) => void;
  } = $props();
  const transactionLabel = { BUY: 'Purchase', SELL: 'Sale', DIVIDEND: 'Dividend' };
  let transactions = $state<CryptoTransaction[]>([]);
  let loading = $state(false);
  let error = $state('');
  let editing = $state(false);

  onMount(() => {
    if (asset.category !== 'STOCK' && asset.category !== 'CRYPTO') return;
    const controller = new AbortController();
    loading = true;
    void request<CryptoTransaction[]>(`/assets/${encodeURIComponent(asset.id)}/transactions`, { signal: controller.signal })
      .then((result) => { transactions = result; })
      .catch(() => { if (!controller.signal.aborted) error = 'Could not load the transaction history.'; })
      .finally(() => { if (!controller.signal.aborted) loading = false; });
    return () => controller.abort();
  });
</script>

{#snippet actions()}
  <button class="icon-button" type="button" aria-label="Edit asset" title="Edit asset" aria-haspopup="dialog" onclick={() => { editing = true; }}><Icon name="edit" /></button>
{/snippet}

<Modal title={asset.name} {close} {actions}>
  {#if asset.category === 'DEPOSIT'}
    <DepositDetails {asset} {money} />
  {:else}
    <div class="asset-hero">
      <span class="asset-emoji" aria-hidden="true">{assetEmoji(asset.id, asset.emoji)}</span>
      <div>
        {#if asset.category === 'STOCK' || asset.category === 'CRYPTO'}<small>{formatQuantity(asset.quantity)} units{asset.ticker ? ` · ${asset.ticker}` : ''}</small>{/if}
        <strong>{money(asset.currentValueRub)}</strong>
      </div>
    </div>
    <dl class="detail-metrics">
      <div><dt>Profit</dt><dd>{money(assetProfit(asset))}</dd></div>
      <div><dt>Profit after inflation</dt><dd>{money(assetProfit(asset, true))}</dd></div>
    </dl>
    {#if asset.expectedPriceRub != null}
      <dl class="detail-metrics">
        <div><dt>Expected price</dt><dd>{money(asset.expectedPriceRub)}</dd></div>
      </dl>
    {/if}
    <section class="detail-section">
      <h3>Timeline</h3>
      {#if loading}
        <p class="muted" role="status">Loading transactions…</p>
      {:else if error}
        <p class="error" role="alert">{error}</p>
      {:else if transactions.length}
        <ol class="timeline">
          {#each transactions as transaction (transaction.id)}
            <li><div><strong>{transactionLabel[transaction.type]}</strong><small>{formatDate(transaction.executedAt)}{transaction.type !== 'DIVIDEND' ? ` · ${formatQuantity(transaction.quantity)} units` : ''}</small></div><strong>{money(transaction.totalRub)}</strong></li>
          {/each}
        </ol>
      {:else if asset.acquisitionDate}
        <ol class="timeline"><li><div><strong>Acquired</strong><small>{formatDate(asset.acquisitionDate)}</small></div><strong>{money(costBasis(asset))}</strong></li></ol>
      {:else}
        <p class="muted">No purchases recorded.</p>
      {/if}
    </section>
  {/if}
  <section class="detail-section">
    <h3>Notes</h3><p class="asset-note" class:muted={!asset.note?.trim()}>{asset.note?.trim() || 'No notes yet.'}</p>
  </section>
</Modal>

{#if editing}
  <AssetForm category={asset.category} {asset} {deleted} usesTrades={transactions.length > 0 || loading || !!error}
    close={() => { editing = false; }} saved={async () => { await refresh(); editing = false; }} />
{/if}
