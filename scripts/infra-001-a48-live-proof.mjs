import {neon} from '@neondatabase/serverless';
import {readPublicMediaAuthorization,readPublicSeoBundle,listPublicNotes} from '../lib/game-public-seo.js';
import {isDeepStrictEqual} from 'node:util';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a48-live-proof-20261204')throw Error('scope');
const sql=neon(process.env.DATABASE_URL),expectedBranchId='br-noisy-boat-awncea92';
const notes=await listPublicNotes(sql),bundle=await readPublicSeoBundle(sql,{expectedBranchId,notes:true});
if(!isDeepStrictEqual(notes,bundle.notes))throw Error('notes_parity');
const ids=await sql`SELECT id FROM core.contents WHERE source='harfway-media-library' AND content_type='media_asset' AND status<>'archived' LIMIT 100`;
let allowed=0,expected=0;
const norm=v=>v.startsWith('media-asset:')?v:'media-asset:'+v;
const valid=new Set(notes.flatMap(n=>n.mediaAssetIds||[]).map(norm));
for(const {id} of ids){const hit=await readPublicMediaAuthorization(sql,id,{expectedBranchId});const want=valid.has(id);if(want)expected++;if(hit)allowed++;if(Boolean(hit)!==want)throw Error('authorization_mismatch')}
console.log('PUBLIC_MEDIA_A48_LIVE '+JSON.stringify({notes:notes.length,notesSame:true,assets:ids.length,allowed,expected,denied:ids.length-allowed}));
