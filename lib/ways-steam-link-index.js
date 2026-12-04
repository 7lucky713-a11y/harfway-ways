// Compact public link index: same Steam identity used by the WAYS deep link.
export function steamLinkIndex(catalog){
 if(catalog?.ok!==true||catalog.source!=='published-ways-catalog'||!Array.isArray(catalog.entries)||catalog.entries.length>2000)throw Error('ways_catalog_not_ready');
 const ids=[...new Set(catalog.entries.filter(g=>g?.status==='published'&&g.video).map(g=>String(g.storeUrl||'').match(/store\.steampowered\.com\/app\/(\d+)/i)?.[1]||'').filter(id=>/^\d{1,12}$/.test(id)))].sort();
 return {ok:true,source:'published-ways-catalog',schema:'ways-steam-link-index-v1',updatedAt:catalog.updatedAt||null,count:ids.length,ids};
}
