<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { title, close, children, actions, beforeClose, compact = false }: {
    title: string; close: () => void; children: Snippet; actions?: Snippet; beforeClose?: () => boolean; compact?: boolean;
  } = $props();
  let element!: HTMLDialogElement;
  let pressedOutside = false;

  function dismiss(event: Event) {
    event.preventDefault();
    if (beforeClose && !beforeClose()) return;
    element.close();
    close();
  }

  function isBackdrop(event: MouseEvent) {
    if (event.target !== element) return false;
    const bounds = element.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX >= bounds.right
      || event.clientY < bounds.top || event.clientY >= bounds.bottom;
  }

  onMount(() => {
    const dialog = element;
    function press(event: PointerEvent) {
      pressedOutside = isBackdrop(event);
    }

    function click(event: MouseEvent) {
      const dismissBackdrop = pressedOutside && isBackdrop(event);
      pressedOutside = false;
      if (dismissBackdrop) dismiss(event);
    }

    dialog.addEventListener('pointerdown', press);
    dialog.addEventListener('click', click);
    dialog.showModal();
    return () => {
      dialog.removeEventListener('pointerdown', press);
      dialog.removeEventListener('click', click);
    };
  });
</script>

<dialog bind:this={element} class:compact aria-label={title} oncancel={dismiss}>
  <div class="modal-panel">
    <header class="modal-header">
      <h2>{title}</h2>
      <div class="modal-actions">
        {#if actions}{@render actions()}{/if}
        <button class="icon-button" type="button" aria-label="Close" onclick={dismiss}><Icon name="close" /></button>
      </div>
    </header>
    {@render children()}
  </div>
</dialog>
