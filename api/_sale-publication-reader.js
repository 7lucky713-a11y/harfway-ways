import {saleOwnersVerified} from './_sale-manual-owner.js';
import {createSaleReaderStorage} from './_ways-publication-storage.js';
import {readSalePublication} from '../lib/sale-publication-reader.mjs';
export function saleR2ReadEnabled(){return process.env.VERCEL_ENV==='production'&&process.env.SALE_PUBLICATION_READS_ENABLED==='1'}
export async function loadSalePublication(){
 if(!saleOwnersVerified()||!saleR2ReadEnabled())throw Error('sale_publication_gate');
 const storage=createSaleReaderStorage();
 try{return await readSalePublication(()=>storage.readVersion())}finally{storage.close()}
}
