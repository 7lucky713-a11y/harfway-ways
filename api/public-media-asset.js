import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { publicMediaAuthorization } from '../lib/game-public-seo.js';

const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
const fullId=v=>{const s=clean(v,180);return s?(s.startsWith('media-asset:')?s:`media-asset:${s}`):''};
function r2(){const accountId=process.env.R2_ACCOUNT_ID,accessKeyId=process.env.R2_ACCESS_KEY_ID,secretAccessKey=process.env.R2_SECRET_ACCESS_KEY;if(!accountId||!accessKeyId||!secretAccessKey)throw new Error('r2_credentials_not_configured');return new S3Client({region:'auto',endpoint:`https://${accountId}.r2.cloudflarestorage.com`,credentials:{accessKeyId,secretAccessKey}})}
function bucket(){const b=clean(process.env.R2_BUCKET,240);if(!b)throw new Error('r2_bucket_not_configured');return b}

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).end('Method Not Allowed');
 try{
  const id=fullId(req.query?.id);if(!id)return res.status(400).json({ok:false,error:'asset_id_required'});
  const row=await publicMediaAuthorization(id);if(!row)return res.status(404).json({ok:false,error:'public_asset_not_found'});
  const meta=row.metadata&&typeof row.metadata==='object'?row.metadata:{};const key=clean(meta.r2Key,1400);if(!key)return res.status(404).json({ok:false,error:'public_asset_not_found'});
  const obj=await r2().send(new GetObjectCommand({Bucket:bucket(),Key:key}));if(!obj.Body)return res.status(404).json({ok:false,error:'public_asset_not_found'});
  const bytes=Buffer.from(await obj.Body.transformToByteArray());
  res.setHeader('Content-Type',obj.ContentType||meta.mimeType||'application/octet-stream');
  res.setHeader('Content-Length',String(bytes.length));
  res.setHeader('Content-Disposition','inline');
  // Authorization is checked for every new request, not cached after withdrawal.
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  return res.status(200).send(bytes);
 }catch(error){console.error('[public-media-asset]',error?.message||error);return res.status(error?.status||500).json({ok:false,error:'public_media_failed'})}
}
