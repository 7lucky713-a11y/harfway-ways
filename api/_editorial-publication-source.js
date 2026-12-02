import {noteFromRow,wordFromRow} from '../lib/game-public-seo.js';
import {playNotesPageSettingsFromRow} from '../lib/play-notes-page-settings.js';
export function decodeEditorialSources(row,expectedBranch='br-noisy-boat-awncea92'){
 if(!row||row.project_id!=='wispy-recipe-34518010'||row.branch_id!==expectedBranch)throw Error('editorial_database_identity');
 if(!Array.isArray(row.notes)||!Array.isArray(row.words)||!Array.isArray(row.settings)||row.notes.length>2000||row.words.length>2000||row.settings.length>1)throw Error('editorial_source_incomplete');
 return {notes:row.notes.map(noteFromRow),words:row.words.map(wordFromRow),settings:playNotesPageSettingsFromRow(row.settings[0]).settings,complete:{notes:true,words:true,settings:true}};
}
// No private body selected; originals are existence/status predicates only.
export async function readEditorialSources(sql,expectedBranch){
 const rows=await sql`
 WITH notes AS (
 SELECT p.id,p.title,p.excerpt,p.body_text,p.metadata,p.created_at,p.updated_at
 FROM core.contents p WHERE p.source='game-note-publications' AND p.content_type='game_note_public_snapshot' AND p.status='active'
 AND EXISTS (SELECT 1 FROM core.contents o WHERE o.id=CASE WHEN p.metadata->>'sourceKind'='clip' THEN 'private-clips:clip:'||(p.metadata->>'sourceClipId') ELSE 'game-notes:note:'||(p.metadata->>'sourceNoteId') END
 AND o.source=CASE WHEN p.metadata->>'sourceKind'='clip' THEN 'private-learning-clips' ELSE 'private-game-notes' END
 AND o.content_type=CASE WHEN p.metadata->>'sourceKind'='clip' THEN 'private_learning_clip' ELSE 'private_game_note' END AND o.status='active')
 ORDER BY COALESCE((p.metadata->>'publishedAt')::timestamptz,p.created_at) DESC,p.id LIMIT 2001
 ), words AS (
 SELECT p.id,p.title,p.excerpt,p.body_text,p.metadata,p.created_at,p.updated_at
 FROM core.contents p WHERE p.source='glossary-publications' AND p.content_type='glossary_public_snapshot' AND p.status='active'
 AND EXISTS (SELECT 1 FROM core.contents o WHERE o.id='game-notes:glossary:'||(p.metadata->>'sourceGlossaryId') AND o.source='private-game-notes' AND o.content_type='private_game_note_glossary' AND o.status='active')
 ORDER BY COALESCE((p.metadata->>'publishedAt')::timestamptz,p.created_at) DESC,p.id LIMIT 2001
 ), settings AS (
 SELECT metadata,updated_at FROM core.contents WHERE id='game-notes:public-page-settings:notes' AND source='game-note-publications' AND content_type='game_note_public_page_settings' AND status='active' LIMIT 2
 )
 SELECT current_setting('neon.project_id',true)::text AS project_id,current_setting('neon.branch_id',true)::text AS branch_id,
 COALESCE((SELECT jsonb_agg(to_jsonb(n) ORDER BY COALESCE((n.metadata->>'publishedAt')::timestamptz,n.created_at) DESC,n.id) FROM notes n),'[]'::jsonb) AS notes,
 COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY COALESCE((w.metadata->>'publishedAt')::timestamptz,w.created_at) DESC,w.id) FROM words w),'[]'::jsonb) AS words,
 COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM settings s),'[]'::jsonb) AS settings
 `;
 if(rows.length!==1)throw Error('editorial_source_incomplete');
 return decodeEditorialSources(rows[0],expectedBranch);
}
