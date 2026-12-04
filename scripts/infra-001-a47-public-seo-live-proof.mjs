// Actual read-only parity. No private text or credentials printed.
import {neon} from '@neondatabase/serverless';
import {isDeepStrictEqual} from 'node:util';
import {listPublicNotes,listPublicWords,readPublicSeoBundle} from '../lib/game-public-seo.js';
import {loadPlayNotesPageSettings} from '../lib/play-notes-page-settings.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a47-public-seo-live-proof-20261204'||!process.env.DATABASE_URL)throw Error('scope');
const sql=neon(process.env.DATABASE_URL),expectedBranchId='br-noisy-boat-awncea92';
const both=await readPublicSeoBundle(sql,{expectedBranchId,notes:true,words:true,settings:true});
const [notes,words,settings]=await Promise.all([listPublicNotes(sql),listPublicWords(sql),loadPlayNotesPageSettings(sql)]);
const eq={notes:isDeepStrictEqual(both.notes,notes),words:isDeepStrictEqual(both.words,words),settings:isDeepStrictEqual(both.settings,settings.settings)};
const only=await readPublicSeoBundle(sql,{expectedBranchId,words:true});
console.log('PUBLIC_SEO_A47_LIVE '+JSON.stringify({notes:notes.length,words:words.length,equal:eq,scope:only.notes.length===0&&isDeepStrictEqual(only.words,words)}));
if(!Object.values(eq).every(Boolean)||only.notes.length||!isDeepStrictEqual(only.words,words))throw Error('parity');
