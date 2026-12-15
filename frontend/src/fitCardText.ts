import type { Action } from 'svelte/action';

export const fitCardText: Action<HTMLElement, string | undefined> = (node) => {
  function fit() {
    const available = node.clientWidth;
    if (available < 2) return;

    node.style.removeProperty('font-size');
    const needed = node.scrollWidth;
    if (needed > available) {
      const size = Number.parseFloat(getComputedStyle(node).fontSize);
      node.style.fontSize = `${size * (available - 1) / needed}px`;
    }
  }

  // Fitting can change the line height, so only react to width changes here.
  let width = 0;
  const observer = new ResizeObserver(() => {
    if (width === node.clientWidth) return;
    width = node.clientWidth;
    fit();
  });
  observer.observe(node);
  document.fonts.addEventListener('loadingdone', fit);
  return {
    update: fit,
    destroy() {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    },
  };
};
