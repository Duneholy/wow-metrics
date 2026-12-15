<script lang="ts">
  import type { AssetCategory } from '../../shared/types';

  let { category, change }: { category: AssetCategory; change: number | null } = $props();

  const width = 17;
  const height = 7;
  const profiles = {
    DEPOSIT: { seed: 13, phase: 0.6, frequency: 3.4, peaks: [-0.62, 0.55], spread: 0.32 },
    STOCK: { seed: 31, phase: 2.6, frequency: 4.7, peaks: [-0.15, 0.68], spread: 0.25 },
    CRYPTO: { seed: 53, phase: 4.1, frequency: 6.2, peaks: [-0.68, 0.13, 0.77], spread: 0.21 },
    NON_FINANCIAL: { seed: 79, phase: 5.3, frequency: 2.9, peaks: [-0.35, 0.44], spread: 0.39 },
  } satisfies Record<AssetCategory, { seed: number; phase: number; frequency: number; peaks: number[]; spread: number }>;

  function noise(index: number, seed: number) {
    const sample = Math.sin(index * 127.1 + seed * 311.7) * 43758.5453;
    return sample - Math.floor(sample);
  }

  let strength = $derived(change === null || Math.abs(change) < 0.0005 ? 0
    : Math.sign(change) * (Math.abs(change) >= 0.05 ? 2 : 1));
  let label = $derived(change === null ? 'No comparison data'
    : ['Strong decline', 'Decline', 'Neutral', 'Growth', 'Strong growth'][strength + 2]);
  let dots = $derived.by(() => {
    const { seed, phase, frequency, peaks, spread } = profiles[category];
    return Array.from({ length: width * height }, (_, i) => {
      const column = i % width;
      const row = Math.floor(i / width);
      const x = (2 * column) / (width - 1) - 1;
      const ridge = 3 - x * strength * 1.05 + Math.sin(x * frequency + phase) * 0.95;
      const cluster = Math.max(...peaks.map((peak) => Math.exp(-((x - peak) ** 2) / spread ** 2)));
      const grain = noise(i, seed);
      const distance = Math.abs(row - ridge);
      const weight = Math.max(0, 1 - distance / (1.45 + cluster * 1.8 + grain * 0.6));
      const density = weight * (0.28 + cluster * 0.72) * (0.45 + grain * 0.55);
      return {
        density: grain < 0.13 && distance > 0.6 ? 0 : density,
        x: `${(noise(i, seed + 1) - 0.5) * 42}%`,
        y: `${(noise(i, seed + 2) - 0.5) * 46}%`,
      };
    });
  });
</script>

<span class="trend-dots" class:unavailable={change === null} role="img" aria-label={label} title={label}>
  {#each dots as dot}
    <span aria-hidden="true" style:--density={dot.density} style:--dot-x={dot.x} style:--dot-y={dot.y}></span>
  {/each}
</span>
