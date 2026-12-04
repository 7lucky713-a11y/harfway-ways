const TYPE_MARKER_PREFIX = '__ways_type:';
const LABEL_MARKER_PREFIX = '__ways_label:';

function normalizeType(raw) {
  return String(raw || '').toLowerCase() === 'tip' ? 'tip' : 'discover';
}

function splitTagsAndType(game) {
  const tags = Array.isArray(game?.tags) ? game.tags.map(v => String(v || '').trim()).filter(Boolean) : [];
  const marker = tags.find(tag => tag.toLowerCase().startsWith(TYPE_MARKER_PREFIX));
  const markerType = marker ? marker.slice(TYPE_MARKER_PREFIX.length) : '';
  const contentType = normalizeType(game?.contentType ?? game?.content_type ?? markerType);
  return {
    contentType,
    tags: tags.filter(tag => {
      const lower = tag.toLowerCase();
      return !lower.startsWith(TYPE_MARKER_PREFIX) && !lower.startsWith(LABEL_MARKER_PREFIX);
    })
  };
}

function normalizeGame(game, index) {
  const sortRaw = game?.sortOrder ?? game?.sort_order;
  const sortOrder = Number.isFinite(Number(sortRaw)) ? Number(sortRaw) : index;
  const width = Number(game?.videoWidth ?? game?.video_width ?? 0) || 0;
  const height = Number(game?.videoHeight ?? game?.video_height ?? 0) || 0;
  const duration = Number(game?.videoDuration ?? game?.video_duration ?? 0) || 0;
  const thumbnailUrl = game?.thumbnailUrl || game?.thumbnail || game?.thumbnail_url || '';
  const fastStartRaw = game?.fastStart ?? game?.fast_start;
  const typed = splitTagsAndType(game);
  return {
    id: String(game?.id || `game-${index}`),
    title: String(game?.title || ''),
    description: String(game?.description || ''),
    video: String(game?.video || game?.video_url || ''),
    tags: typed.tags,
    contentType: typed.contentType,
    articleUrl: String(game?.articleUrl || game?.article_url || ''),
    storeUrl: String(game?.storeUrl || game?.store_url || ''),
    category: game?.category === '通常' ? '' : String(game?.category || ''),
    thumbnailUrl: String(thumbnailUrl),
    fastStart: fastStartRaw == null ? false : Boolean(fastStartRaw),
    videoWidth: width,
    videoHeight: height,
    videoDuration: duration,
    videoOrientation: String(game?.videoOrientation || game?.video_orientation || ''),
    videoLayoutMode: String(game?.videoLayoutMode || game?.video_layout_mode || 'auto'),
    status: game?.status === 'published' ? 'published' : 'draft',
    sponsored: Boolean(game?.sponsored),
    sponsorName: String(game?.sponsorName || game?.sponsor_name || ''),
    sortOrder
  };
}


function preferText(coreValue, waysValue) {
  const value = String(coreValue || '').trim();
  return value || waysValue;
}

function steamId(value) {
  const match = String(value || '').match(/store\.steampowered\.com\/app\/(\d+)/i);
  return match ? match[1] : '';
}
function coreSteam(game) {
  const ref = (game?.refs || []).find(r => r?.service === 'steam' && /^\d+$/.test(String(r?.externalId || '')));
  return ref ? String(ref.externalId) : steamId(game?.storeUrl);
}
function normalizedTitle(value) {
  return String(value || '').trim().normalize('NFKC').toLocaleLowerCase('ja-JP').replace(/\s+/g, ' ');
}
function normalizedStore(value) {
  try {
    const url = new URL(String(value || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    url.hash = '';
    url.search = '';
    url.hostname = url.hostname.toLowerCase();
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    return `${url.protocol}//${url.host}${url.pathname}`;
  } catch { return ''; }
}
function uniqueMap(items, keyFn) {
  const buckets = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!key) continue;
    const bucket = buckets.get(key) || [];
    bucket.push(item);
    buckets.set(key, bucket);
  }
  const out = new Map();
  for (const [key, bucket] of buckets) if (bucket.length === 1) out.set(key, bucket[0]);
  return out;
}


const LABEL_PREFIX = '__ways_label:';

function decodeLabel(marker) {
  const raw = String(marker || '').slice(LABEL_PREFIX.length);
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function labelsOf(game) {
  const tags = Array.isArray(game?.tags) ? game.tags : [];
  const fromMarkers = tags
    .filter(tag => String(tag || '').toLowerCase().startsWith(LABEL_PREFIX))
    .map(decodeLabel);
  const explicit = Array.isArray(game?.labels) ? game.labels : [];
  return [...new Set([...explicit, ...fromMarkers].map(v => String(v || '').trim()).filter(Boolean))];
}


const LIMIT=2*1024*1024,MAX=2000,SCHEMA='ways-catalog-public-v1';
const idOk=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,499}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const coreIdOk=v=>typeof v==='string'&&v.length>0&&v.length<=500&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f]/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const str=(v,max=4000)=>typeof v==='string'?v.slice(0,max):'';
const textArray=v=>Array.isArray(v)?v.filter(x=>typeof x==='string').map(x=>str(x,500)).slice(0,100):[];
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.href.length<=4000?u.href:''}catch{return ''}};
const publicArticle=v=>{const url=safeUrl(v);if(!url)return '';const u=new URL(url);return ['harf-way.com','www.harf-way.com'].includes(u.hostname)&&!u.searchParams.has('preview')&&!u.searchParams.has('preview_id')&&!u.pathname.startsWith('/wp-admin')?url:''};
const numeric=v=>Number.isFinite(v)&&v>=0?v:0;
function assertIds(rows,valid=idOk){
 if(!Array.isArray(rows)||rows.length>MAX||rows.some(r=>!record(r)||!valid(r.id))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('ways_catalog_identity');
}
function publicEntry(e){
 const video=safeUrl(e.video);
 if(e.status!=='published'||!video||!idOk(e.id))throw Error('ways_catalog_entry_invalid');
 return {id:e.id,title:str(e.title),description:str(e.description),video,tags:textArray(e.tags).filter(t=>!t.toLowerCase().startsWith('__ways_')),contentType:normalizeType(e.contentType),
 articleUrl:publicArticle(e.articleUrl),storeUrl:safeUrl(e.storeUrl),category:str(e.category,500),thumbnailUrl:safeUrl(e.thumbnailUrl),
 fastStart:e.fastStart===true,videoWidth:numeric(e.videoWidth),videoHeight:numeric(e.videoHeight),videoDuration:numeric(e.videoDuration),videoOrientation:str(e.videoOrientation,40),videoLayoutMode:str(e.videoLayoutMode,40)||'auto',
 status:'published',sponsored:e.sponsored===true,sponsorName:str(e.sponsorName,500),sortOrder:Number.isFinite(e.sortOrder)?e.sortOrder:0,
 coreLinked:e.coreLinked===true,coreId:coreIdOk(e.coreId)?e.coreId:'',coreMatch:['id','steam','store','title'].includes(e.coreMatch)?e.coreMatch:''};
}
function validateLabels(catalog,entries){
 if(!record(catalog)||catalog.ok!==true||!Array.isArray(catalog.labels)||catalog.labels.length>MAX||!record(catalog.assignments))throw Error('ways_catalog_labels_invalid');
 const ids=new Set(entries.map(e=>e.id)),keys=new Set(),names=new Set();
 const labels=catalog.labels.map(l=>{
   if(!record(l)||typeof l.key!=='string'||!l.key||l.key.length>500||keys.has(l.key)||typeof l.name!=='string'||!l.name||l.name.length>500)throw Error('ways_catalog_labels_invalid');
   keys.add(l.key);names.add(l.name);return {key:l.key,name:l.name,description:str(l.description),count:0,managed:l.managed===true};
 });
 const assignments=Object.create(null),counts=new Map();
 for(const [id,values] of Object.entries(catalog.assignments)){
   if(!ids.has(id)||!Array.isArray(values)||values.length>100||values.some(v=>!names.has(v)))throw Error('ways_catalog_labels_invalid');
   assignments[id]=[...new Set(values)];
   for(const name of assignments[id])counts.set(name,(counts.get(name)||0)+1);
 }
 for(const l of labels)l.count=counts.get(l.name)||0;
 return {ok:true,labels,assignments,count:labels.length};
}
function mergeEntries(entries,games,data){
    const byId = new Map(games.map(game => [String(game?.id || ''), game]));
    const bySteam = uniqueMap(games, coreSteam);
    const byStore = uniqueMap(games, game => normalizedStore(game?.storeUrl));
    const byTitle = uniqueMap(games, game => normalizedTitle(game?.title));
    let matched = 0;
    const methods = { id: 0, steam: 0, store: 0, title: 0 };

    const merged = entries.map(entry => {
      let core = byId.get(entry.id), method = core ? 'id' : '';
      if (!core) { const sid = steamId(entry.storeUrl); if (sid) { core = bySteam.get(sid); if (core) method = 'steam'; } }
      if (!core) { const store = normalizedStore(entry.storeUrl); if (store) { core = byStore.get(store); if (core) method = 'store'; } }
      if (!core) { const title = normalizedTitle(entry.title); if (title) { core = byTitle.get(title); if (core) method = 'title'; } }
      if (!core) return { ...entry, coreLinked: false };
      matched += 1;
      methods[method] += 1;
      return {
        ...entry,
        coreId: String(core.id || ''),
        coreLinked: true,
        coreMatch: method,
        title: preferText(core.title, entry.title),
        description: preferText(core.description, entry.description),
        storeUrl: preferText(core.storeUrl, entry.storeUrl),
        articleUrl: preferText(core.articleUrl, entry.articleUrl),
        category: preferText(core.category, entry.category),
        tags: Array.isArray(core.tags) && core.tags.length ? core.tags : entry.tags
      };
    });

    return { entries: merged, core: { ok: true, matched, total: entries.length, version: String(data.version || ''), methods } };

}
function labelCatalog(games,definitions){
    const definitionByKey = new Map(definitions.map(item => [item.key, item]));
    const rawAssignments = Object.create(null);
    const counts = new Map();
    const order = [];

    for (const game of games) {
      if (game?.status !== 'published' || !(game?.video || game?.video_url)) continue;
      const rawLabels = labelsOf(game);
      if (!rawLabels.length) continue;
      const id = String(game?.id || '').trim();
      if (id) rawAssignments[id] = rawLabels;
      for (const label of rawLabels) {
        if (!counts.has(label)) order.push(label);
        counts.set(label, (counts.get(label) || 0) + 1);
      }
    }

    const labels = order.map(rawKey => {
      const definition = definitionByKey.get(rawKey);
      return {
        key: rawKey,
        name: definition?.name || rawKey,
        description: definition?.description || '',
        count: counts.get(rawKey) || 0,
        managed: Boolean(definition)
      };
    });
    const displayByKey = new Map(labels.map(item => [item.key, item.name]));
    const assignments = Object.fromEntries(Object.entries(rawAssignments).map(([id, rawLabels]) => [
      id,
      rawLabels.map(rawKey => displayByKey.get(rawKey) || rawKey)
    ]));

    return {ok:true,labels,assignments,count:labels.length};

}

export function buildWaysCatalog({editorGames,coreGames,definitions,complete,revision,generatedAt=new Date().toISOString()}){
 if(complete?.editor!==true||complete?.core!==true||complete?.labels!==true)throw Error('ways_catalog_source_incomplete');
 assertIds(editorGames);assertIds(coreGames,coreIdOk);
 if(!Array.isArray(definitions)||definitions.length>MAX||definitions.some(d=>!record(d)||typeof d.key!=='string'||!d.key||typeof d.name!=='string'||!d.name)||new Set(definitions.map(d=>d.key)).size!==definitions.length)throw Error('ways_catalog_definitions_invalid');
 if(editorGames.some(g=>!['published','draft'].includes(g.status)))throw Error('ways_catalog_status_invalid');
 // Existing normalization and precedence, but no silent source fallback.
 const eligible=editorGames.filter(g=>g.status==='published'&&(g.video||g.video_url));
 // Preserve the legacy index before filtering unpublished entries.
 const normalized=editorGames.map(normalizeGame).filter(g=>g.status==='published'&&g.video).sort((a,b)=>a.sortOrder-b.sortOrder);
 const entries=mergeEntries(normalized,coreGames,{}).entries.map(publicEntry);
 return validateWaysEnvelope({schema:SCHEMA,revision,status:'ready',generatedAt,entries,labelCatalog:labelCatalog(eligible,definitions)});
}
export function validateWaysEnvelope(v,now=Date.now()){
 if(!record(v)||v.schema!==SCHEMA||v.status!=='ready'||!idOk(v.revision)||typeof v.generatedAt!=='string'||!Number.isFinite(Date.parse(v.generatedAt))||Date.parse(v.generatedAt)>now+60000)throw Error('ways_catalog_not_ready');
 assertIds(v.entries);const entries=v.entries.map(publicEntry);
 return {schema:SCHEMA,revision:v.revision,status:'ready',generatedAt:v.generatedAt,entries,labelCatalog:validateLabels(v.labelCatalog,entries)};
}
export function parseWaysCatalog(raw,{now=Date.now(),random=Math.random}={}){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>LIMIT)throw Error('ways_catalog_size');
 let value;try{value=JSON.parse(raw)}catch{throw Error('ways_catalog_json')}
 const v=validateWaysEnvelope(value,now),entries=[...v.entries];
 for(let i=entries.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[entries[i],entries[j]]=[entries[j],entries[i]]}
 return {ok:true,schema:v.schema,source:'published-ways-catalog',updatedAt:v.generatedAt,entries,count:entries.length,labelCatalog:v.labelCatalog};
}
export function fixtureWaysCatalog(now=Date.now()){
 return JSON.stringify(buildWaysCatalog({editorGames:[{id:'sample-discover',title:'SAMPLE DISCOVER',description:'合成プレビュー',video:'https://example.invalid/sample.mp4',status:'published',tags:['__ways_label:sample','Puzzle']},{id:'sample-tip',title:'SAMPLE TIP',video:'https://example.invalid/tip.mp4',contentType:'tip',status:'published',labels:['sample']},{id:'sample-draft',status:'draft',video:'https://example.invalid/draft.mp4'}],coreGames:[],definitions:[{key:'sample',name:'SAMPLE LABEL',description:'検証用'}],complete:{editor:true,core:true,labels:true},revision:'synthetic-ways',generatedAt:new Date(now).toISOString()}));
}
export async function readWaysCatalog(read,opts){return parseWaysCatalog(await read(),opts)}
