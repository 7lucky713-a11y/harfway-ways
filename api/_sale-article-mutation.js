// Independent atomic article mutation. Do not start publication until the
// daily/manual ownership contract is integrated and tested.
export const manualArticlePublicationEnabled=()=>false;
export async function runArticleMutation(sql,production,mutate){
 if(typeof production!=='boolean'||typeof mutate!=='function')throw Error('archive_environment_required');
 // production:false here means "no sale-source fence", not a different DB.
 // The authenticated route has already selected the correct SQL connection.
 return {mutation:await mutate({production:false}),publication:{status:'disabled'}};
}
