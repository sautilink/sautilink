// Reviewed static assets shipped with the web release; never proxy the remote sticker service.
export function createStickerCatalog({origin, fetcher = fetch} = {}) {
  const root = '/app/assets/stickers';
  let loading;
  const load = () => loading ||= fetcher(root + '/catalog.json', {credentials:'omit', redirect:'error'})
    .then(response => {if (!response.ok) throw Error('Sticker catalog unavailable'); return response.json();})
    .then(catalog => {
      if (catalog.schema_version !== 1 || !Array.isArray(catalog.stickers) || !Array.isArray(catalog.packs)) throw Error('Invalid sticker catalog');
      return catalog;
    }).catch(error => {loading = null; throw error;});
  return async (path, signal) => {
    signal?.throwIfAborted();
    const catalog = await load(); signal?.throwIfAborted();
    const url = new URL(path, origin);
    if (url.origin !== origin || !['/api/v1/packs','/api/v1/stickers'].includes(url.pathname)) throw Error('Unknown sticker query');
    if (url.pathname.endsWith('/packs')) return {data:catalog.packs};
    const ids = url.searchParams.has('ids') ? new Set(url.searchParams.get('ids').split(',')) : null;
    const pack = url.searchParams.get('pack'), q = (url.searchParams.get('q') || '').normalize('NFKC').toLocaleLowerCase();
    const limit = Math.max(1, Math.min(80, Number(url.searchParams.get('limit')) || 60));
    const data = catalog.stickers.filter(s => (!ids || ids.has(s.id)) && (!pack || s.pack_id === pack)
      && (!q || [s.title,s.emoji,...s.tags].join(' ').normalize('NFKC').toLocaleLowerCase().includes(q)))
      .sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id.localeCompare(b.id)).slice(0,limit)
      .map(s => ({...s, asset_url:new URL(root + s.asset_path,origin).href,
        ...(s.preview_path ? {preview_url:new URL(root + s.preview_path,origin).href} : {})}));
    return {data};
  };
}
