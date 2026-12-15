<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { title, close, children }: { title: string; close: () => void; children: Snippet } = $props();
  let element!: HTMLDialogElement;
  onMount(() => element.showModal());

  function dismiss(event: Event) {
    event.preventDefault();
    element.close();
    close();
  }
</script>

<dialog bind:this={element} aria-label={title} oncancel={dismiss}>
  <div class="modal-panel">
    <header class="modal-header">
      <h2>{title}</h2>
      <button class="icon-button" type="button" aria-label="Close" onclick={dismiss}><Icon name="close" /></button>
    </header>
    {@render children()}
  </div>
</dialog>
