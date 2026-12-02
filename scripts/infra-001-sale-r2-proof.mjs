import {createSaleProofStorage} from '../api/_sale-publication-r2.js';
import {runPublicationChange,beginPublicationChange} from '../lib/sale-publication-writer.js';
import {readPublication,inspectPublication} from '../lib/sale-publication.js';
import {previewInput} from '../lib/sale-daily-view.js';
import {randomUUID} from 'node:crypto';
const storage=createSaleProofStorage(),now=Date.now(),clock=()=>now;
let snapshot,sourceWrites=0,checks=0;
function pass(name,ok){if(!ok)throw Error('proof_assertion_'+name);checks++;console.log('SALE_R2_PASS '+name)}
async function fails(fn,code){try{await fn();return false}catch(e){return e.message===code}}
const read=()=>readPublication({read:async()=>(await storage.readVersion()).raw,now});
const commit=async revision=>{
 const closed=inspectPublication((await storage.readVersion()).raw);
 pass('closed_before_source',closed.status==='closed'&&closed.revision===revision);
 pass('closed_reader_rejects',await fails(read,'publication_not_ready'));
 sourceWrites++;
 const daily=previewInput(now);
 daily.rows[0].internalSecret='synthetic-private-marker';
 snapshot={daily,metadata:{publicationRevision:revision,publicationKind:'daily',manualDirtyIds:[],waysDirtyIds:[],scrapDirtyIds:[]}};
 return {committed:true,kind:'daily',revision,daily};
};
try{
 pass('initial_missing',await storage.readVersionOrMissing()===null);
 pass('bootstrap_guard',await fails(()=>beginPublicationChange({storage}),'publication_bootstrap_required'));
 const result=await runPublicationChange({storage,kind:'daily',commit,readCommitted:async()=>snapshot,allowBootstrap:true,revision:randomUUID(),clock});
 pass('writer_published',result.status==='published'&&sourceWrites===1);
 const v=await read();
 pass('public_projection',v.source==='published-snapshot'&&v.rows.length===3&&!JSON.stringify(v).includes('synthetic-private-marker'));
 pass('price_projection',v.prices['266210'].finalYen===100&&v.products['1249480'].price===300);
 pass('stored_freshness',v.updatedAt===snapshot.daily.generatedAt);
 pass('one_object_reader',inspectPublication((await storage.readVersion()).raw).status==='ready');
 console.log('SALE_R2_SUMMARY passed='+checks+'/9 synthetic_fixture_retained=true');
}catch(e){console.log('SALE_R2_FAIL '+(String(e?.message||'').startsWith('proof_assertion_')?e.message:'storage_or_protocol_error'));process.exitCode=1}
