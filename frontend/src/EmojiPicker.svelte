<script lang="ts">
  import { onMount } from 'svelte';
  import type { AssetEmojiGroup } from '../../shared/types';
  import { request } from './api';
  import Modal from './Modal.svelte';

  let { selected, choose, close }: { selected: string | null; choose: (emoji: string | null) => void; close: () => void } = $props();
  let groups = $state.raw<AssetEmojiGroup[]>([]);
  let groupIndex = $state(0);
  let query = $state('');
  let activeIndex = $state(0);
  let grid = $state<HTMLUListElement>();
  let busy = $state(true);
  let error = $state(false);
  let controller: AbortController | undefined;

  let terms = $derived(query.toLowerCase().trim().split(/\s+/).filter(Boolean));
  let visible = $derived(terms.length
    ? groups.flatMap(({ items }) => items.filter(({ name, symbol }) => terms.every((term) => `${symbol} ${name.toLowerCase()}`.includes(term))))
    : groups[groupIndex]?.items ?? []);

  async function load() {
    const pending = new AbortController();
    controller = pending;
    busy = true;
    error = false;
    try {
      const catalog = await request<AssetEmojiGroup[]>('/asset-emojis', { signal: pending.signal });
      if (pending.signal.aborted) return;
      groups = catalog;
      const initialGroup = catalog.findIndex(({ items }) => items.some(({ symbol }) => symbol === selected));
      groupIndex = Math.max(0, initialGroup);
    } catch {
      if (!pending.signal.aborted) error = true;
    } finally {
      if (!pending.signal.aborted) busy = false;
    }
  }

  onMount(() => {
    void load();
    return () => controller?.abort();
  });

  function resetGrid() {
    activeIndex = 0;
    if (grid) grid.scrollTop = 0;
  }

  function navigateGrid(event: KeyboardEvent, index: number) {
    if (!grid || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const targets: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      Home: 0,
      End: visible.length - 1,
    };
    const next = targets[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    const target = Math.max(0, Math.min(visible.length - 1, next));
    grid.querySelectorAll('button')[target]?.focus();
  }
</script>

<Modal title="Choose emoji" {close}>
  <div class="emoji-picker form-stack" aria-busy={busy}>
    {#if busy}
      <p class="muted" role="status">Loading emoji…</p>
    {:else if error}
      <p class="error" role="alert">Could not load emoji.</p>
      <button class="text-button" type="button" onclick={load}>Retry</button>
    {:else}
      <div class="form-pair emoji-picker-controls">
        <input aria-label="Search emoji" type="search" placeholder="Search emoji" bind:value={query} oninput={resetGrid} />
        <select aria-label="Emoji category" bind:value={groupIndex} disabled={terms.length > 0} onchange={resetGrid}>
          {#each groups as group, index (group.name)}<option value={index}>{group.name}</option>{/each}
        </select>
      </div>
      <button class="text-button emoji-picker-reset" type="button" onclick={() => choose(null)}>Use automatic emoji</button>
      {#if visible.length}
        <ul class="emoji-picker-options" aria-label="Emoji" bind:this={grid}>
          {#each visible as item, index (item.symbol)}
            <li>
              <button type="button" aria-label={item.name} title={item.name} aria-pressed={selected === item.symbol}
                tabindex={index === activeIndex ? 0 : -1} onfocus={() => { activeIndex = index; }} onkeydown={(event) => navigateGrid(event, index)}
                onclick={() => choose(item.symbol)}>{item.symbol}</button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted" role="status">No matching emoji.</p>
      {/if}
    {/if}
  </div>
</Modal>
