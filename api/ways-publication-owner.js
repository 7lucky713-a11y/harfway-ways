import {timingSafeEqual} from 'node:crypto';
import {runtimeStorageProbe} from './_ways-runtime-storage-probe.js';
import {managerWaysOwner,managerWaysCheck} from './_ways-publication.js';
export const config={maxDuration:240};
export function ownerAuthorized(req,env=process.env){
 const expected=env.WAYS_EDITOR_ADMIN_KEY;
 const got=req.headers?.['x-showcase-admin-key'];
 if(!expected||typeof got!=='string')return false;
 const a=Buffer.from(got),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');
 if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});
 if(!ownerAuthorized(req))return res.status(401).json({ok:false,error:'unauthorized'});
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({ok:false,error:'invalid_body'})}
 if(body?.phase==='storage-check'){
  try{return res.status(200).json(await runtimeStorageProbe(body.transport,body.write===true))}catch{return res.status(503).json({ok:false,error:'ways_storage_probe_unavailable'})}
 }
 if(body?.phase==='check'){
  try{return res.status(200).json({ok:true,...await managerWaysCheck()})}catch{return res.status(503).json({ok:false,error:'ways_owner_unavailable'})}
 }
 const phase=body?.phase,revision=body?.revision,etag=body?.etag;
 if(!['prepare','commit'].includes(phase)||typeof revision!=='string'||!/^[-a-zA-Z0-9._:]{1,128}$/.test(revision)||(phase==='commit'&&(typeof etag!=='string'||!etag||etag.length>200)))return res.status(400).json({ok:false,error:'invalid_owner'});
 try{return res.status(200).json({ok:true,...await managerWaysOwner(phase,{revision,etag})})}
 catch{return res.status(503).json({ok:false,error:'ways_owner_unavailable'})}
}
