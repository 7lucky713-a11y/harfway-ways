import {validArticleBase} from './sale-article-commit.mjs';
export async function runScopedArticleMutation({enabled,revision,url,mutate,verify,read,loadCatalog,reconcile,commit,mirror,finish,clock=Date.now}){
 if(!enabled)return {mutation:await mutate({production:false}),publication:{status:'disabled'}};
 const startedAt=clock();
 await verify();
 let result;
 try{result=await mutate({production:true,revision,captureAffected:true});}catch(e){throw e;}
 try{
  const e=await read();
  if(!validArticleBase(e,revision,clock()))throw Error('article_base_pending');
  if(!Array.isArray(result?.affectedIds)||result.affectedIds.length>100)throw Error('article_affected_scope');
  const allowed=new Set(result.affectedIds);
  const next=allowed.size?await reconcile(e.snapshot,await loadCatalog(),revision,{allowedChangedIds:allowed,url,deadline:startedAt+170000}):{status:'candidate_only',revision,plan:{changed:[]},steamRequested:[],fanRequested:[],daily:e.snapshot.daily,states:e.snapshot.states};
  if(clock()>startedAt+200000)throw Error('article_commit_budget');
  const receipt=await commit(e,revision,next);
  if(receipt.kind==='unchanged')return {mutation:result.content,publication:{status:'unchanged',steamRequested:0,fanRequested:0}};
  const publication=await mirror(receipt,startedAt);
  return {mutation:result.content,publication:{...publication,steamRequested:next.steamRequested.length,fanRequested:next.fanRequested.length}};
 }catch(e){
  let leaseReleased=false;try{leaseReleased=await finish(revision)}catch{}
  return {mutation:result.content,publication:{status:'pending',reason:String(e?.message||'article_publication_failed').slice(0,100),leaseReleased}};
 }
}
