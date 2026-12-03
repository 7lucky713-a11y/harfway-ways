// No related IDs means no catalog read. Preserve existing order and matching.
export async function relatedWaysEntries(ids,load){
 if(!Array.isArray(ids)||ids.length===0)return [];
 const catalog=await load();
 return ids.map(id=>catalog.find(item=>String(item.id)===String(id))).filter(Boolean);
}
