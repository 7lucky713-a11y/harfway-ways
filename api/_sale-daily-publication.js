import {createDailyPublicationSession} from '../lib/sale-daily-publication.js';
import {readSnapshot,writeSnapshot} from './_sales-snapshot-store.js';
// Release gate: no setting alone may activate this writer until ALL owners
// participate in the close protocol, and storage/CAS are verified. Do not
// replace this with an environment-only gate while external owners bypass it.
export function dailyPublicationSession(){
 if(process.env.SALE_PUBLICATION_ENABLED==='1'||process.env.SALE_PUBLICATION_WRITER_ENABLED==='1'){
   throw Error('daily_publication_release_gate_pending');
 }
 return createDailyPublicationSession({write:writeSnapshot,readCommitted:readSnapshot});
}
