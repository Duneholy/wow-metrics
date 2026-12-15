<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { title, close, children }: { title: string; close: () => void; children: Snippet } = $props();
  let element!: HTMLDialogElement;
  onMount(() => element.showModal());
</script>

<dialog bind:this={element} aria-label={title} onclose={close}>
  <div class="modal-panel">
    <header class="modal-header">
      <h2>{title}</h2>
      <form method="dialog"><button class="icon-button" type="submit" aria-label="Close"><Icon name="close" /></button></form>
    </header>
    {@render children()}
  </div>
</dialog>
