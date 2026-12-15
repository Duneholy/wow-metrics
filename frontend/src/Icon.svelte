<script lang="ts">
  const paths = {
    add: 'M12 5v14M5 12h14',
    settings: 'M10 3h4l.7 2.5 1.3.8 2.5-.7 2 3.5-1.8 1.9v2l1.8 1.9-2 3.5-2.5-.7-1.3.8L14 21h-4l-.7-2.5-1.3-.8-2.5.7-2-3.5L5.3 13v-2L3.5 9.1l2-3.5 2.5.7 1.3-.8L10 3Zm5 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    home: 'm3 10 9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9Z',
    analytics: 'M4 20h16M6 17v-5m6 5V5m6 12V8',
    history: 'M4 11a8.5 8.5 0 1 1 2.1 6.7M4 6v5h5m3-3v4l2.8 1.8',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
    back: 'm14 5-7 7 7 7m-7-7h14',
    next: 'm9 6 6 6-6 6',
    diagonal: 'M6 18 18 6M8 6h10v10',
    close: 'm6 6 12 12M18 6 6 18',
    edit: 'm14 6 4 4M4 20l4.8-1 10-10a2.8 2.8 0 0 0-4-4l-10 10L4 20Z',
    phone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 3h2m-2 12h2',
    mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 2 9 6 9-6',
    logout: 'M10 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6m1-8H3m0 0 3-3m-3 3 3 3',
    DEPOSIT: 'M4 5h16v14H4zM4 9h16m-9 5h2',
    STOCK: 'M4 19h16M6 15l4-5 4 2 5-7m-4 0h4v4',
    CRYPTO: 'm12 3 8 9-8 9-8-9 8-9Zm-8 9h16',
    NON_FINANCIAL: 'M5 5h6v6H5zm8 0h6v6h-6zM5 13h6v6H5zm8 0h6v6h-6z',
  };
  let { name }: { name: keyof typeof paths } = $props();
</script>

<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d={paths[name]} /></svg>
