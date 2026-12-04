// Offline operator tool. Not invoked by Vercel, cron, or HTTP handlers.
import {readFile} from 'node:fs/promises';
import {neon} from '@neondatabase/serverless';
import {createWaysMaintenanceStorage} from '../api/_ways-publication-storage.js';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {runWaysMaintenance} from '../lib/ways-maintenance.js';
import {readMaintenanceGuard,assertFrozenEmpty} from '../lib/ways-maintenance-guard.js';
let storage;
try{
 const [mode,...args]=process.argv.slice(2);
 if(!['status','bootstrap','recover'].includes(mode)|| (mode==='status'?args.length!==0:args.length!==2||args[0]!=='--apply'||!args[1]))throw Error('usage');
 if(!process.env.DATABASE_URL||process.env.WAYS_DATABASE_URL||process.env.WAYS_EDITOR_URL||process.env.HARFWAY_CORE_API_URL)throw Error('ways_maintenance_source_config');
 storage=createWaysMaintenanceStorage();
 const sql=neon(process.env.DATABASE_URL);
 const manifest=mode==='status'?undefined:JSON.parse(await readFile(args[1],'utf8'));
 const guard=await readMaintenanceGuard(sql);
 if(mode!=='status')await assertFrozenEmpty(sql);
 const result=await runWaysMaintenance({mode,storage,readSources:async()=>{if(mode!=='status')await assertFrozenEmpty(sql);return readWaysPublicationSources(sql)},manifest,apply:mode!=='status'});
 if(mode!=='status')await assertFrozenEmpty(sql);
 console.log(JSON.stringify({...result,guard}));
}catch(e){
 // Never dump a SQL/client error object or connection URL.
 const code=typeof e?.message==='string'&&/^(ways_[a-z_]+|usage)$/.test(e.message)?e.message:'ways_maintenance_failed';
 console.error(code);process.exitCode=1;
}finally{storage?.close()}
