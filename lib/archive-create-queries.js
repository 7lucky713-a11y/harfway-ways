// Construct lazy Neon query objects; caller executes exactly one transaction.
// Ref collisions must abort, not silently reassign an existing game's refs.
export function buildArchiveCreateQueries(sql,{gameId,title,storeUrl,articleUrl,links}){
 const queries=[sql`
   INSERT INTO core.games (id,title,description,store_url,article_url,category,status,source_of_truth,updated_at)
   VALUES (${gameId},${title},'',${storeUrl},${articleUrl},'','active','archive-salvager',now())
 `];
 for(const link of links)queries.push(sql`
   INSERT INTO core.game_refs (service,external_id,game_id,external_url,metadata,updated_at)
   VALUES (${link.service},${link.externalId},${gameId},${link.url},${JSON.stringify({source:'archive-salvager',label:link.label,name:link.name||'',primary:!!link.primary})}::jsonb,now())
 `);
 queries.push(sql`SELECT id,title,store_url,article_url,category,status,source_of_truth,created_at,updated_at FROM core.games WHERE id=${gameId}`);
 return queries;
}
