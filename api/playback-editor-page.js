const UPSTREAM = process.env.PLAYBACK_EDITOR_UPSTREAM || 'https://harfway-playback-editor.vercel.app';
const TYPE_MARKER_PREFIX = '__ways_type:';

const PATCH_STYLE = `
<style id="ways-content-type-style">
.ways-destination{margin:0;padding:14px;border:1px solid #596124;border-radius:12px;background:#15160f}
.ways-destination-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px}
.ways-destination-head strong{display:block;font-size:12px}.ways-destination-head small{display:block;margin-top:3px;color:#a7a77f;font-size:10px;line-height:1.45}
.ways-new{display:inline-flex;align-items:center;border:1px solid #596124;color:var(--a);border-radius:999px;padding:4px 7px;font-size:9px;font-weight:900}
.ways-destination-types{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ways-dest{border:1px solid #3b3e42;background:#0b0c0e;color:#b8bbc1;border-radius:10px;padding:11px 12px;text-align:left;cursor:pointer}
.ways-dest b{display:block;font-size:12px}.ways-dest span{display:block;color:#7f838a;font-size:10px;margin-top:4px;line-height:1.4}
.ways-dest.on{border-color:var(--a);box-shadow:inset 0 0 0 1px var(--a);background:#171a0e}.ways-dest.on b{color:var(--a)}
.ways-embed-field{margin:10px 0;padding:12px;border:1px solid #30343a;border-radius:10px;background:#0d0f11}
.ways-embed-field label{display:block;margin-bottom:6px;font-size:11px;font-weight:800}
.ways-embed-row{display:flex;gap:8px;align-items:center}.ways-embed-row input{flex:1;min-width:0;width:100%;font-size:12px}.ways-embed-row button{white-space:nowrap}
.ways-embed-code{display:block;width:100%;min-height:88px;margin:6px 0 8px;resize:vertical;font:11px/1.6 ui-monospace,monospace}.ways-embed-field .ways-embed-code-label{margin-top:12px}.ways-embed-note{display:block;margin-top:7px;color:#94949c;font-size:10px;line-height:1.5}
@media(max-width:700px){.ways-destination-types{grid-template-columns:1fr}.ways-embed-row{flex-wrap:wrap}.ways-embed-row input{flex-basis:100%}}
</style>`;

const PATCH_SCRIPT = `
<script id="ways-content-type-script">
(()=>{
  const PREFIX='${TYPE_MARKER_PREFIX}';
  const normalize=v=>String(v||'').toLowerCase()==='tip'?'tip':'discover';
  const current=()=>window.__peCur?.()||null;
  const state=()=>window.__peState?.()||{games:[]};
  const publicTags=g=>(Array.isArray(g?.tags)?g.tags:[]).filter(t=>!String(t||'').toLowerCase().startsWith(PREFIX));
  function kindOf(g){
    const marker=(Array.isArray(g?.tags)?g.tags:[]).find(t=>String(t||'').toLowerCase().startsWith(PREFIX));
    const markerKind=marker?String(marker).slice(PREFIX.length):'';
    return normalize(g?.contentType||g?.content_type||markerKind);
  }
  function setMarker(g,kind){
    const tags=publicTags(g);
    if(normalize(kind)==='tip')tags.push(PREFIX+'tip');
    g.tags=tags;
    g.contentType=normalize(kind);
  }
  function updateButtons(box,g){
    const kind=kindOf(g);
    box.querySelectorAll('[data-ways-kind]').forEach(btn=>{
      const shouldBeOn=btn.dataset.waysKind===kind;
      if(btn.classList.contains('on')!==shouldBeOn)btn.classList.toggle('on',shouldBeOn);
    });
  }
  function markDirty(){
    const input=document.querySelector('#editor [data-k="description"]');
    if(input) input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function setKind(kind){
    const g=current(); if(!g)return;
    setMarker(g,kind);
    markDirty();
    queueMicrotask(injectEditor);
    setTimeout(()=>{injectEditor();refreshLive();refreshListTypes();},0);
  }
  function makeBox(){
    const box=document.createElement('div');
    box.className='ways-destination';
    box.innerHTML='<div class="ways-destination-head"><div><strong>投稿先</strong><small>WAYS内でどの棚に表示するかを選びます。</small></div><span class="ways-new">NEW</span></div><div class="ways-destination-types"><button type="button" class="ways-dest" data-ways-kind="discover"><b>DISCOVER</b><span>ゲームを見つけてもらう通常のWAYS</span></button><button type="button" class="ways-dest" data-ways-kind="tip"><b>TIP</b><span>攻略・小ネタ・遊び方のヒント</span></button></div>';
    box.querySelectorAll('[data-ways-kind]').forEach(btn=>btn.addEventListener('click',()=>setKind(btn.dataset.waysKind)));
    return box;
  }
  function injectEditor(){
    const editor=document.querySelector('#editor'); const g=current(); if(!editor||!g)return;
    const description=editor.querySelector('[data-k="description"]')?.closest('.field'); if(!description)return;
    let box=editor.querySelector('.ways-destination');
    if(!box){box=makeBox();description.insertAdjacentElement('afterend',box)}
    const tagInput=editor.querySelector('[data-k="tags"]');
    if(tagInput){
      const visible=publicTags(g).join(', ');
      if(tagInput.value!==visible)tagInput.value=visible;
    }
    updateButtons(box,g);
  }
  function refreshLive(){
    const g=current(); const label=document.querySelector('#live .label'); if(!g||!label)return;
    const status=g.status==='published'?'PUBLISHED':'DRAFT PREVIEW';
    const next=(g.sponsored?'SPONSORED · ':'')+kindOf(g).toUpperCase()+' · '+status;
    if(label.textContent!==next)label.textContent=next;
  }
  function refreshListTypes(){
    const games=Array.isArray(state()?.games)?state().games:[];
    document.querySelectorAll('#list [data-id]').forEach(btn=>{
      const g=games.find(x=>String(x.id)===String(btn.dataset.id)); const small=btn.querySelector('small'); if(!g||!small)return;
      const category=String(g.category||'ジャンル未設定');
      const next=category+' / '+kindOf(g).toUpperCase();
      if(small.textContent!==next)small.textContent=next;
    });
  }
  function refreshEmbed(){
    const editor=document.querySelector('#editor'),g=current();if(!editor||!g)return;
    const videoField=editor.querySelector('[data-k="video"]')?.closest('.field');if(!videoField)return;
    let box=editor.querySelector('.ways-embed-field');
    if(!box){
      box=document.createElement('div');box.className='ways-embed-field';
      box.innerHTML='<label for="waysEmbedUrl">埋め込み用URL</label><div class="ways-embed-row"><input id="waysEmbedUrl" type="text" readonly placeholder="公開・保存後に生成"><button type="button" class="btn" data-ways-embed-copy="url" disabled>URLをコピー</button></div><label class="ways-embed-code-label" for="waysEmbedHtml">埋め込み用HTML（WordPress）</label><textarea id="waysEmbedHtml" class="ways-embed-code" readonly spellcheck="false" placeholder="公開・保存後に生成"></textarea><button type="button" class="btn primary" data-ways-embed-copy="html" disabled>埋め込みHTMLをコピー</button><small class="ways-embed-note" aria-live="polite"></small>';
      videoField.insertAdjacentElement('afterend',box);
      box.querySelectorAll('[data-ways-embed-copy]').forEach(button=>button.addEventListener('click',async()=>{
        const isHtml=button.dataset.waysEmbedCopy==='html';
        const field=box.querySelector(isHtml?'#waysEmbedHtml':'#waysEmbedUrl'),note=box.querySelector('small');
        if(button.disabled||!field.value)return;
        try{await navigator.clipboard.writeText(field.value);note.textContent=(isHtml?'埋め込みHTML':'埋め込み用URL')+'をコピーしました。'}
        catch{field.focus();field.select();note.textContent='出力を選択しました。Ctrl+Cでコピーしてください。'}
      }));
    }
    const field=box.querySelector('#waysEmbedUrl'),code=box.querySelector('#waysEmbedHtml'),note=box.querySelector('small');
    const status=String(document.querySelector('#state')?.textContent||'');
    const saved=status.startsWith('NEON 接続済み')||status==='NEON 保存済み';
    const eligible=Boolean(g.id&&g.status==='published'&&g.video&&/^https?:/i.test(g.video));
    const url=eligible&&saved?'https://ways.harf-way.com/embed/'+encodeURIComponent(String(g.id)):'';
    const html=url?'<div style="width:100%;max-width:560px;aspect-ratio:16/9;overflow:hidden"><iframe src="'+url+'" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen scrolling="no" style="display:block;width:100%;height:100%;border:0"></iframe></div>':'';
    const message=!eligible?'動画を設定し、公開状態にして保存すると利用できます。':!saved?'変更をNEONへ保存するとコピーできます。':'埋め込みHTMLをWordPressのカスタムHTMLブロックに貼り付けてください。';
    if(field.value!==url)field.value=url;
    if(code.value!==html)code.value=html;
    box.querySelectorAll('[data-ways-embed-copy]').forEach(button=>{if(button.disabled!==!url)button.disabled=!url});
    if(box.dataset.embedMessage!==message){box.dataset.embedMessage=message;note.textContent=message}
  }
  function refreshAll(){injectEditor();refreshEmbed();refreshLive();refreshListTypes()}
  const editor=document.querySelector('#editor'); if(editor)new MutationObserver(()=>queueMicrotask(refreshAll)).observe(editor,{childList:true,subtree:true});
  const list=document.querySelector('#list'); if(list)new MutationObserver(()=>queueMicrotask(refreshListTypes)).observe(list,{childList:true,subtree:true});
  const live=document.querySelector('#live'); if(live)new MutationObserver(()=>queueMicrotask(refreshLive)).observe(live,{childList:true,subtree:true});
  const embedState=document.querySelector('#state');if(embedState)new MutationObserver(refreshEmbed).observe(embedState,{childList:true,subtree:true,characterData:true});
  refreshAll();
})();
</script>`;

function patchEditorHtml(source) {
  let html = source;
  const apiConst = "const A='/api/proxy?target=',K='hw-playback-editor-admin-key';";
  const curFn = "function cur(){return S.games.find(x=>x.id===sel)}";
  const normTail = "g.sponsorName=g.sponsorName||g.sponsor_name||'';return g}";
  const tagInputExpr = "g.tags.join(', ')";
  const tagEventExpr = "g[e.dataset.k]=e.dataset.k==='tags'?e.value.split(',').map(x=>x.trim()).filter(Boolean):e.value;";

  if (!html.includes(apiConst) || !html.includes(curFn) || !html.includes(normTail) || !html.includes(tagInputExpr) || !html.includes(tagEventExpr)) {
    throw new Error('upstream_editor_shape_changed');
  }

  html = html.replace(apiConst, "const A='/api/playback-editor-proxy?target=',K='hw-playback-editor-admin-key';");
  html = html.replace("fetch('/api/genre'", "fetch('/api/playback-editor-genre'");
  html = html.replaceAll("fetch('/api/process-video'", "fetch('/api/playback-editor-process-video'");
  html = html.replace(curFn, `${curFn}window.__peCur=cur;window.__peState=()=>S;`);
  html = html.replace(normTail, "g.sponsorName=g.sponsorName||g.sponsor_name||'';{const mt=(g.tags||[]).find(t=>String(t||'').toLowerCase().startsWith('__ways_type:'));const mk=mt?String(mt).slice('__ways_type:'.length):'';g.contentType=String(g.contentType||g.content_type||mk||'').toLowerCase()==='tip'?'tip':'discover'}return g}");
  html = html.replace(tagInputExpr, "g.tags.filter(t=>!String(t||'').toLowerCase().startsWith('__ways_type:')).join(', ')");
  html = html.replace(tagEventExpr, "g[e.dataset.k]=e.dataset.k==='tags'?[...e.value.split(',').map(x=>x.trim()).filter(Boolean),...(g.tags||[]).filter(x=>String(x||'').toLowerCase().startsWith('__ways_type:'))]:e.value;");
  html = html.replace("g.tags.slice(0,4)", "g.tags.filter(t=>!String(t||'').toLowerCase().startsWith('__ways_type:')).slice(0,4)");
  html = html.replace("sponsored:false,sponsorName:''});sel=id;", "sponsored:false,sponsorName:'',contentType:'discover'});sel=id;");
  html = html.replace('</head>', `${PATCH_STYLE}</head>`);
  html = html.replace('</body>', `${PATCH_SCRIPT}</body>`);
  return html;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).send('Method Not Allowed');
  try {
    const upstream = await fetch(`${UPSTREAM}/`, { method: 'GET', cache: 'no-store', headers: { accept: 'text/html' } });
    if (!upstream.ok) throw new Error(`upstream_editor_${upstream.status}`);
    const source = await upstream.text();
    const html = patchEditorHtml(source);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(200).send(html);
  } catch (error) {
    console.error('[playback-editor-page]', error);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(502).send('PLAYBACK EDITOR bridge is temporarily unavailable.');
  }
}
