(function(){
  const STORAGE_KEY = 'claim:reports';
  let reports = [];
  let currentType = 'lost';
  let currentFilter = 'all';
  let searchTerm = '';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function uid(){ return Math.random().toString(36).slice(2,7).toUpperCase(); }

  function showToast(msg){
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(()=>t.classList.remove('show'), 2600);
  }

  async function loadReports(){
    try{
      const res = await window.storage.get(STORAGE_KEY, true);
      reports = res ? JSON.parse(res.value) : seedData();
      if(!res){ await saveReports(); }
    }catch(e){
      reports = seedData();
      await saveReports();
    }
    render();
  }

  async function saveReports(){
    try{
      await window.storage.set(STORAGE_KEY, JSON.stringify(reports), true);
    }catch(e){
      console.error('Storage error', e);
    }
  }

  function seedData(){
    const now = Date.now();
    return [
      {id:uid(), type:'lost', title:'Silver AirPods case', category:'Electronics', location:'Cafeteria, Block B', desc:'White AirPods Pro case, small dent on the lid.', name:'Arjun M.', ts: now-1000*60*60*3, resolved:false, matchedWith:null},
      {id:uid(), type:'found', title:'Black umbrella', category:'Other', location:'Main gate', desc:'Compact black umbrella, left near the gate after the rain.', name:'Security desk', ts: now-1000*60*60*20, resolved:false, matchedWith:null},
    ];
  }

  function keywordsOf(r){
    return (r.title + ' ' + r.desc + ' ' + r.category).toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2);
  }

  function scoreMatch(a,b){
    if(a.type === b.type) return 0;
    let score = 0;
    if(a.category === b.category) score += 2;
    const kwA = new Set(keywordsOf(a));
    const kwB = keywordsOf(b);
    let overlap = 0;
    kwB.forEach(w=>{ if(kwA.has(w)) overlap++; });
    score += overlap;
    const locA = a.location.toLowerCase();
    const locB = b.location.toLowerCase();
    if(locA && locB && (locA.includes(locB.split(',')[0].trim()) || locB.includes(locA.split(',')[0].trim()))) score += 1;
    return score;
  }

  function findMatches(item){
    return reports
      .filter(r=>!r.resolved && r.id!==item.id && r.type!==item.type)
      .map(r=>({r, score: scoreMatch(item, r)}))
      .filter(x=>x.score >= 3)
      .sort((a,b)=>b.score-a.score);
  }

  function fmtTime(ts){
    const diff = Date.now() - ts;
    const mins = Math.floor(diff/60000);
    if(mins < 60) return mins<=1 ? 'just now' : mins+'m ago';
    const hrs = Math.floor(mins/60);
    if(hrs < 24) return hrs+'h ago';
    return Math.floor(hrs/24)+'d ago';
  }

  function render(){
    renderStats();
    renderBoard();
    renderAdmin();
    renderMatchBanners();
  }

  function renderStats(){
    const open = reports.filter(r=>!r.resolved).length;
    const resolved = reports.filter(r=>r.resolved).length;
    let matchCount = 0;
    reports.filter(r=>!r.resolved).forEach(r=>{ if(findMatches(r).length) matchCount++; });
    matchCount = Math.floor(matchCount/2);
    $('#stat-open').textContent = open;
    $('#stat-matches').textContent = matchCount;
    $('#stat-resolved').textContent = resolved;
    $('#admin-stat-open').textContent = open;
    $('#admin-stat-resolved').textContent = resolved;
    $('#admin-stat-categories').textContent = new Set(reports.map(r=>r.category)).size;
  }

  function renderMatchBanners(){
    const holder = $('#match-banners');
    holder.innerHTML = '';
    const seen = new Set();
    reports.filter(r=>!r.resolved).forEach(r=>{
      if(seen.has(r.id)) return;
      const matches = findMatches(r);
      if(matches.length){
        const m = matches[0].r;
        seen.add(r.id); seen.add(m.id);
        const div = document.createElement('div');
        div.className = 'match-banner';
        div.innerHTML = `<span class="icon">🔗</span> <span><b>${escapeHtml(r.title)}</b> (${r.type}) looks like it could match <b>${escapeHtml(m.title)}</b> (${m.type}) near ${escapeHtml(m.location)}. Worth reaching out to <b>${escapeHtml(r.type==='lost'?m.name:r.name)}</b>.</span>`;
        holder.appendChild(div);
      }
    });
  }

  function escapeHtml(s){
    return (s||'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function cardHtml(r, adminMode){
    const hasMatch = !r.resolved && findMatches(r).length > 0;
    return `
      <div class="card ${r.resolved?'resolved':''}" data-id="${r.id}">
        <div class="top-row">
          <span class="badge ${r.type}">${r.type} · ${fmtTime(r.ts)}</span>
          <span class="id-tag">#${r.id}</span>
        </div>
        <h3>${escapeHtml(r.title)}</h3>
        <div class="meta">${escapeHtml(r.category)} · ${escapeHtml(r.location)}</div>
        <div class="desc">${escapeHtml(r.desc || 'No extra details provided.')}</div>
        ${hasMatch ? '<div style="font-size:11.5px; color:var(--teal); font-weight:600;">🔗 possible match on the board</div>' : ''}
        <div class="foot">
          <span class="meta">by ${escapeHtml(r.name || 'Anonymous')}</span>
          ${!r.resolved ? `<button class="resolve-btn" data-action="resolve" data-id="${r.id}">${adminMode?'Mark resolved':'Reunited? Close it'}</button>` : ''}
        </div>
      </div>`;
  }

  function renderBoard(){
    let list = reports.slice().sort((a,b)=>b.ts-a.ts);
    if(currentFilter !== 'all') list = list.filter(r=>r.type===currentFilter);
    if(searchTerm){
      const s = searchTerm.toLowerCase();
      list = list.filter(r => (r.title+' '+r.desc+' '+r.location+' '+r.category).toLowerCase().includes(s));
    }
    const grid = $('#board-grid');
    if(!list.length){
      grid.innerHTML = '<div class="empty">Nothing here yet. Be the first to report a lost or found item.</div>';
      return;
    }
    grid.innerHTML = list.map(r=>cardHtml(r,false)).join('');
  }

  function renderAdmin(){
    let list = reports.slice().sort((a,b)=> (a.resolved-b.resolved) || b.ts-a.ts);
    const grid = $('#admin-grid');
    if(!list.length){
      grid.innerHTML = '<div class="empty">No reports yet.</div>';
      return;
    }
    grid.innerHTML = list.map(r=>cardHtml(r,true)).join('');
  }

  // ---- events: grid clicks (resolve) ----
  document.addEventListener('click', async (e)=>{
    const btn = e.target.closest('[data-action="resolve"]');
    if(btn){
      const id = btn.getAttribute('data-id');
      const item = reports.find(r=>r.id===id);
      if(item){
        item.resolved = true;
        await saveReports();
        render();
        showToast('Marked as resolved — glad it worked out!');
      }
    }
  });

  // ---- tabs ----
  $$('.tab-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      $$('.tab-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.getAttribute('data-tab');
      $('#view-board').style.display = tab==='board' ? '' : 'none';
      $('#view-admin').style.display = tab==='admin' ? '' : 'none';
    });
  });

  // ---- filters + search ----
  $$('.chip').forEach(chip=>{
    chip.addEventListener('click', ()=>{
      $$('.chip').forEach(c=>c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.getAttribute('data-filter');
      renderBoard();
    });
  });
  $('#search-input').addEventListener('input', (e)=>{
    searchTerm = e.target.value;
    renderBoard();
  });

  // ---- modal ----
  function openModal(type){
    currentType = type;
    $('#sel-lost').classList.toggle('active', type==='lost');
    $('#sel-found').classList.toggle('active', type==='found');
    $('#modal-title').textContent = type==='lost' ? 'Report something lost' : 'Report something found';
    $('#f-title').value=''; $('#f-location').value=''; $('#f-desc').value=''; $('#f-name').value='';
    $('#f-category').selectedIndex = 0;
    $('#overlay').classList.add('show');
    $('#f-title').focus();
  }
  function closeModal(){ $('#overlay').classList.remove('show'); }

  $('#btn-report-lost').addEventListener('click', ()=>openModal('lost'));
  $('#btn-report-found').addEventListener('click', ()=>openModal('found'));
  $('#modal-cancel').addEventListener('click', closeModal);
  $('#overlay').addEventListener('click', (e)=>{ if(e.target.id==='overlay') closeModal(); });
  $('#sel-lost').addEventListener('click', ()=>openModal('lost'));
  $('#sel-found').addEventListener('click', ()=>openModal('found'));

  $('#modal-submit').addEventListener('click', async ()=>{
    const title = $('#f-title').value.trim();
    const location = $('#f-location').value.trim();
    if(!title){ showToast('Give the item a name first.'); return; }
    if(!location){ showToast('Add roughly where this happened.'); return; }
    const newItem = {
      id: uid(),
      type: currentType,
      title,
      category: $('#f-category').value,
      location,
      desc: $('#f-desc').value.trim(),
      name: $('#f-name').value.trim() || 'Anonymous',
      ts: Date.now(),
      resolved: false,
      matchedWith: null
    };
    reports.push(newItem);
    await saveReports();
    closeModal();
    render();
    const matches = findMatches(newItem);
    if(matches.length){
      showToast('Report submitted — and we found a possible match already!');
    } else {
      showToast('Report submitted. We\'ll flag it the moment a match shows up.');
    }
  });

  loadReports();
})();
