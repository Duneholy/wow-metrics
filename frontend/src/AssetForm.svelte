<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Asset, AssetCategory, DepositInterestMode } from '../../shared/types';
  import { getApiToken, request } from './api';
  import EmojiPicker from './EmojiPicker.svelte';
  import Modal from './Modal.svelte';
  import { assetEmoji, moscowCalendarDate } from './portfolio';

  let { category, asset, usesTrades = false, close, saved, deleted }: {
    category: AssetCategory; asset?: Asset; usesTrades?: boolean; close: () => void; saved: () => void | Promise<void>;
    deleted?: (assetId: string) => void;
  } = $props();
  const labels = { DEPOSIT: 'Add deposit', STOCK: 'Add stock', CRYPTO: 'Add crypto', NON_FINANCIAL: 'Add asset' };
  const editLabels = { DEPOSIT: 'Edit deposit', STOCK: 'Edit stock', CRYPTO: 'Edit crypto', NON_FINANCIAL: 'Edit asset' };
  let isDeposit = $derived(category === 'DEPOSIT');
  let isMarket = $derived(category === 'STOCK' || category === 'CRYPTO');
  const initial = untrack(() => ({
    name: asset?.name ?? '',
    emoji: asset?.emoji ?? null,
    opened: asset?.acquisitionDate?.slice(0, 10) ?? (asset ? '' : moscowCalendarDate()),
    maturity: asset?.depositCloseDate?.slice(0, 10) ?? '',
    principal: asset?.manualValueRub ?? undefined,
    interestMode: asset?.depositInterestMode ?? 'MONTHLY' satisfies DepositInterestMode,
    rate: asset?.depositRateAnnual ?? undefined,
    tax: asset?.taxProfitPercent ?? undefined,
    quantity: asset?.quantity,
    symbol: (category === 'CRYPTO' ? asset?.coingeckoId ?? asset?.ticker : asset?.ticker) ?? '',
    cost: asset?.purchaseCostRub ?? undefined,
    expected: asset?.expectedPriceRub ?? undefined,
    note: asset?.note ?? '',
  }));
  let form = $state({ ...initial });
  let error = $state('');
  let saving = $state(false);
  let confirmingCancel = $state(false);
  let choosingEmoji = $state(false);
  let emojiButton = $state<HTMLButtonElement>();
  let confirmingDelete = $state(false);
  let deleting = $state(false);
  let deleteError = $state('');
  let deleteButton = $state<HTMLButtonElement>();

  function closePicker() {
    choosingEmoji = false;
    void tick().then(() => emojiButton?.focus({ preventScroll: true }));
  }

  function beforeClose() {
    if (saving || deleting) return false;
    if (!asset) return true;
    confirmingCancel = true;
    return false;
  }

  function closeDelete() {
    confirmingDelete = false;
    void tick().then(() => deleteButton?.focus({ preventScroll: true }));
  }

  async function deleteAsset() {
    if (!asset || !deleted || deleting || saving) return;
    const assetId = asset.id;
    const token = getApiToken();
    deleteError = '';
    deleting = true;
    try {
      await request(`/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
      if (token === getApiToken()) deleted(assetId);
    } catch (reason) {
      deleteError = reason instanceof Error ? reason.message : 'Could not delete the asset.';
    } finally { deleting = false; }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (saving || deleting) return;
    if (!form.name.trim() || (isMarket && !form.symbol.trim())) {
      error = 'Enter a name and fill in the required fields.';
      return;
    }
    if (isDeposit && form.opened && form.maturity <= form.opened && (!asset || initial.opened !== form.opened || initial.maturity !== form.maturity)) {
      error = 'The maturity date must be after the opening date.';
      return;
    }

    const token = getApiToken();
    const payload = (values: typeof initial) => ({
      name: values.name.trim(), acquisitionDate: values.opened || null, note: values.note.trim() || null,
      ...(!asset && { category }),
      ...(asset && { emoji: values.emoji }),
      ...(!usesTrades && { quantity: isMarket ? values.quantity : 1 }),
      ...(category === 'STOCK' && { ticker: values.symbol.trim().toUpperCase() }),
      ...(category === 'CRYPTO' && { coingeckoId: values.symbol.trim().toLowerCase() }),
      ...(values.principal !== undefined || asset ? { manualValueRub: values.principal ?? null } : {}),
      ...(!isDeposit && !usesTrades && { purchaseCostRub: values.cost ?? null }),
      ...(category === 'NON_FINANCIAL' && { expectedPriceRub: values.expected ?? null }),
      ...(isDeposit && {
        depositRateAnnual: values.rate, depositCloseDate: values.maturity, depositInterestMode: values.interestMode, taxProfitPercent: values.tax ?? null,
      }),
    });
    const data = payload(form);
    const original = payload(initial);
    const patch = Object.fromEntries(Object.entries(data).filter(([field, value]) => value !== original[field as keyof typeof original]));
    if (asset && !Object.keys(patch).length) {
      close();
      return;
    }

    error = '';
    saving = true;
    try {
      await request(asset ? `/assets/${encodeURIComponent(asset.id)}` : '/assets', {
        method: asset ? 'PATCH' : 'POST',
        body: JSON.stringify(asset ? patch : data),
      });
      if (token === getApiToken()) await saved();
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not save the asset.';
    } finally { saving = false; }
  }
</script>

<Modal title={asset ? editLabels[category] : labels[category]} {close} {beforeClose}>
  <form class="form-stack add-asset-form" onsubmit={submit}>
    <label>Name <input bind:value={form.name} maxlength="120" required /></label>
    {#if asset}
      <button bind:this={emojiButton} class="emoji-picker-trigger" type="button" aria-haspopup="dialog" disabled={saving} onclick={() => { choosingEmoji = true; }}>
        <span class="asset-emoji" aria-hidden="true">{assetEmoji(asset.id, form.emoji)}</span> Choose emoji
      </button>
    {/if}
    {#if isMarket}
      <div class="form-pair">
        <label>{category === 'STOCK' ? 'MOEX ticker' : 'CoinGecko ID'}
          <input bind:value={form.symbol} placeholder={category === 'STOCK' ? 'SBER' : 'bitcoin'} required />
        </label>
        <label>Quantity <input type="number" min="0" step="any" bind:value={form.quantity} required disabled={usesTrades} /></label>
      </div>
      {#if usesTrades}<p class="muted">Quantity and purchase cost come from recorded transactions.</p>{/if}
    {:else}
      <label>{isDeposit ? 'Starting amount (RUB)' : 'Current value (RUB)'}
        <input type="number" min={isDeposit && !asset ? 0.01 : 0} step="any" bind:value={form.principal} required />
      </label>
    {/if}
    {#if isDeposit}
      <label>Interest crediting
        <select bind:value={form.interestMode}>
          <option value="MONTHLY">Monthly</option>
          <option value="AT_MATURITY">At maturity</option>
        </select>
      </label>
      <div class="form-pair">
        <label>Annual rate (%) <input type="number" min="0" max="100" step="any" bind:value={form.rate} required /></label>
        <label>Tax on interest (%) <input type="number" min="0" max="100" step="any" bind:value={form.tax} placeholder="Optional" /></label>
      </div>
      <div class="form-pair">
        <label>Opening date <input type="date" bind:value={form.opened} required={!asset} /></label>
        <label>Maturity date <input type="date" bind:value={form.maturity} min={form.opened} required /></label>
      </div>
    {:else}
      <div class="form-pair">
        {#if !usesTrades}<label>Purchase cost (RUB) <input type="number" min="0" step="any" bind:value={form.cost} placeholder="Optional" /></label>{/if}
        <label>Acquisition date <input type="date" bind:value={form.opened} /></label>
      </div>
      {#if asset && isMarket}
        <label>Fallback value (RUB) <input type="number" min="0" step="any" bind:value={form.principal} placeholder="Optional" /></label>
      {:else if asset && category === 'NON_FINANCIAL'}
        <label>Expected price (RUB) <input type="number" min="0" step="any" bind:value={form.expected} placeholder="Optional" /></label>
      {/if}
    {/if}
    <label>Notes <textarea bind:value={form.note} rows="2"></textarea></label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="primary-button" disabled={saving}>{saving ? 'Saving…' : asset ? 'Save changes' : labels[category]}</button>
    {#if asset && deleted}
      <button bind:this={deleteButton} class="discard-button" type="button" aria-haspopup="dialog" disabled={saving || deleting}
        onclick={() => { deleteError = ''; confirmingDelete = true; }}>Delete Asset</button>
    {/if}
  </form>
</Modal>

{#if choosingEmoji}
  <EmojiPicker selected={form.emoji} close={closePicker} choose={(emoji) => { form.emoji = emoji; closePicker(); }} />
{/if}

{#if asset && confirmingDelete}
  <Modal title="Delete asset?" compact close={closeDelete} beforeClose={() => !deleting}>
    <p class="muted">Delete <strong>{asset.name}</strong> and its recorded transactions from your portfolio? This action is permanent.</p>
    {#if deleteError}<p class="error" role="alert">{deleteError}</p>{/if}
    <div class="confirmation-actions">
      <button class="secondary-button" type="button" disabled={deleting} onclick={closeDelete}>Cancel</button>
      <button class="discard-button" type="button" disabled={deleting} onclick={deleteAsset}>{deleting ? 'Deleting…' : 'Delete Asset'}</button>
    </div>
  </Modal>
{/if}

{#if confirmingCancel}
  <Modal title="Cancel editing?" compact close={() => { confirmingCancel = false; }}>
    <p class="muted">Any unsaved changes will be lost.</p>
    <div class="confirmation-actions">
      <button class="secondary-button" type="button" onclick={() => { confirmingCancel = false; }}>Keep editing</button>
      <button class="discard-button" type="button" onclick={close}>Discard changes</button>
    </div>
  </Modal>
{/if}
