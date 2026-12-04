// Authenticated bounded runtime diagnostics, no current-key writes.
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a41-runtime-probe-20261204'||!process.env.WAYS_EDITOR_ADMIN_KEY)throw Error('scope');
for(const transport of ['default','path']){
 try{
 const r=await fetch('https://ways.harf-way.com/api/ways-publication-owner',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({phase:'storage-check',transport,write:true}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(55000)});
 const b=await r.json();
 console.log('WAYS_A41_RUNTIME '+JSON.stringify({transport,http:r.status,ok:b.ok,operations:b.operations,current:b.current,failedPhase:b.failedPhase,cleanup:b.cleanup}));
 }catch(e){console.log('WAYS_A41_RUNTIME '+JSON.stringify({transport,error:e?.name||'Error'}))}
}
