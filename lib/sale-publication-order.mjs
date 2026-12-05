// Data-generation time is not publication order. Old objects have sequence 0.
export function publicationSequence(value){
 if(value===undefined)return 0;
 if(!Number.isSafeInteger(value)||value<0||value>=Number.MAX_SAFE_INTEGER)throw Error('publication_sequence_invalid');
 return value;
}
export function publicationFields(metadata){const sequence=publicationSequence(metadata?.publicationSequence);return sequence?{publicationSequence:sequence}:{}}
export function comparePublication(prior,next){
 const a=publicationSequence(prior?.publicationSequence),b=publicationSequence(next?.publicationSequence),old=Date.parse(prior?.generatedAt),fresh=Date.parse(next?.generatedAt);
 if(!Number.isFinite(old)||!Number.isFinite(fresh))throw Error('publication_time_invalid');
 if(b<a||fresh<old)return -1;
 if(a===b){if(a!==0&&fresh!==old)throw Error('publication_sequence_conflict');return fresh===old?0:1;}
 return 1;
}
export function nextPublicationSequence(previous){return publicationSequence(publicationSequence(previous?.metadata?.publicationSequence)+1)}
