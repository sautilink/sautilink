export function stickerPreviewText(value) {
  return String(value || '').replace(/\[\[sl-sticker:([a-z0-9-]{1,90})\]\]|:(slv-[a-z0-9-]{1,86}):/g,
    (_match, sticker) => {
      if (!sticker) return 'Animated emoji';
      const encoded = /^noto-([a-f0-9]+(?:-[a-f0-9]+){0,15})$/.exec(sticker)?.[1];
      if (!encoded) return 'Sticker';
      const points = encoded.split('-').map(part => parseInt(part, 16));
      const emojiPoint = n => (n >= 0x1f000 && n <= 0x1faff) || (n >= 0x2300 && n <= 0x2bff)
        || (n >= 0xe0020 && n <= 0xe007f) || (n >= 0x30 && n <= 0x39)
        || [0x23, 0x2a, 0xa9, 0xae, 0x200d, 0xfe0f, 0x20e3].includes(n);
      return points.every(emojiPoint) ? `${String.fromCodePoint(...points)} Sticker` : 'Sticker';
    }).replace(/\[\[sl-sticker:[a-z0-9-]*\]?\]?$/g, 'Sticker')
    .replace(/:slv-[a-z0-9-]*:?$/g, 'Animated emoji');
}
