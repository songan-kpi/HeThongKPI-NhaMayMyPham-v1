// ---------- KPI app frontend ----------
let ME = null, KPIS = [], VALUES = [], DEPTS = [], ROLLUP = {}, PILLARS = [];
const $ = s => document.querySelector(s);
function pillarOf(id){ return PILLARS.find(p=>p.id===id) || {id, name:'(không rõ)', icon:'📌', color:'#0f3460'}; }

function api(path, opts) {
  return fetch(path, Object.assign({ headers:{'Content-Type':'application/json'} }, opts))
    .then(async r => { const d = await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||'Lỗi'); return d; });
}
function toast(msg, ok=true){ const t=$('#toast'); t.textContent=msg; t.className='toast'; t.style.background=ok?'#27ae60':'#c0392b'; setTimeout(()=>t.className='',2200); }

// ---- ISO week helpers ----
// Trả về {year, week} theo chuẩn ISO-8601 từ 1 Date
function isoWeekOf(date){
  const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  const day=d.getUTCDay()||7; d.setUTCDate(d.getUTCDate()+4-day);
  const yStart=new Date(Date.UTC(d.getUTCFullYear(),0,1));
  const week=Math.ceil((((d-yStart)/86400000)+1)/7);
  return {year:d.getUTCFullYear(), week};
}
function weekStr(date){ const {year,week}=isoWeekOf(date); return `${year}-W${String(week).padStart(2,'0')}`; }
function curWeek(){ return weekStr(new Date()); }
// Trả về Date thứ Hai của tuần ISO (year, week)
function mondayOfISOWeek(year, week){
  const simple=new Date(Date.UTC(year,0,1+(week-1)*7));
  const day=simple.getUTCDay()||7;
  const monday=new Date(simple); monday.setUTCDate(simple.getUTCDate()-(day-1));
  return monday;
}
// Từ chuỗi "2026-W28" -> {start:'dd/mm', end:'dd/mm', startISO, endISO}
function weekRange(wstr){
  const [y,w]=wstr.split('-W').map(Number);
  const mon=mondayOfISOWeek(y,w); const sun=new Date(mon); sun.setUTCDate(mon.getUTCDate()+6);
  const fmt=d=>`${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}`;
  const iso=d=>`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
  return { start:fmt(mon), end:fmt(sun), startISO:iso(mon), endISO:iso(sun) };
}
function weekLabel(wstr){ const r=weekRange(wstr); return `${wstr} (${r.start}–${r.end})`; }
function curMonth(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function curYear(){ return String(new Date().getFullYear()); }
const FREQ_LABEL = { week:'Tuần', month:'Tháng', year:'Năm' };
function curPeriodFor(freq){ return freq==='month'?curMonth():freq==='year'?curYear():curWeek(); }
// tạo danh sách kỳ gần đây cho 1 tần suất
function recentPeriods(freq, n=12){
  const out=[]; const d=new Date();
  if(freq==='year'){ for(let i=0;i<n;i++) out.push(String(d.getFullYear()-i)); }
  else if(freq==='month'){ for(let i=0;i<n;i++){ const m=new Date(d.getFullYear(),d.getMonth()-i,1); out.push(`${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}`);} }
  else { // week: dựng từ curWeek lùi dần đơn giản
    let [y,w]=curWeek().split('-W').map(Number);
    for(let i=0;i<n;i++){ let ww=w-i, yy=y; while(ww<=0){ ww+=52; yy--; } out.push(`${yy}-W${String(ww).padStart(2,'0')}`); }
  }
  return out;
}

// ---------- LOGIN ----------
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('#loginErr').textContent='';
  try {
    const d = await api('/api/login',{method:'POST',body:JSON.stringify({username:$('#lu').value.trim(),password:$('#lp').value,remember:$('#lremember').checked})});
    ME = d.user; await boot();
  } catch(err){ $('#loginErr').textContent = err.message; }
});
$('#logoutBtn').addEventListener('click', async ()=>{ await api('/api/logout',{method:'POST'}); location.reload(); });

// ---------- NAV ----------
document.querySelectorAll('#nav a').forEach(a=>a.addEventListener('click',()=>{
  const p=a.dataset.page;
  document.querySelectorAll('#nav a').forEach(x=>x.classList.toggle('active',x===a));
  ['dashboard','table','input','admin'].forEach(pg=>$('#page-'+pg).classList.toggle('hidden',pg!==p));
  if(p==='dashboard') renderDashboard();
  if(p==='table'){ api('/api/rollup').then(r=>{ ROLLUP=r.rollup; renderTable(); }).catch(()=>renderTable()); }
  if(p==='input') renderInput();
  if(p==='admin') renderAdmin();
}));

async function boot(){
  $('#loginView').classList.add('hidden'); $('#appView').classList.remove('hidden');
  $('#uName').textContent = ME.name; $('#uRole').textContent = ME.role + (ME.scope!=='*'?(' · '+ME.scope):'');
  $('#navAdmin').classList.toggle('hidden', !ME.perms.admin);
  if(!ME.perms.input && !ME.perms.edit && Object.keys(ME.kpiGrants||{}).length===0) document.querySelector('[data-page=input]').classList.add('hidden');
  const [k,v,d,r] = await Promise.all([api('/api/kpis'), api('/api/values'), api('/api/depts'), api('/api/rollup')]);
  KPIS=k.kpis; PILLARS=k.pillars||[]; VALUES=v.values; DEPTS=d.depts; ROLLUP=r.rollup; renderDashboard();
}

function latestVal(kpiId){
  const vs = VALUES.filter(v=>v.kpiId===kpiId).sort((a,b)=>b.ts-a.ts);
  return vs.length?vs[0]:null;
}
function statusBadge(kpi,val){
  if(val==null) return '<span class="badge b-grey">chưa có</span>';
  let red=false;
  if(kpi.redOp==='<') red = val < kpi.red;
  else if(kpi.redOp==='>') red = val > kpi.red;
  if(kpi.id==='thuhoi'||kpi.id==='loinguoi') red = kpi.redOp==='>' ? val>kpi.red : red;
  return red ? '<span class="badge b-red">⚠ Ngưỡng đỏ</span>' : '<span class="badge b-green">✓ Đạt</span>';
}

// ---------- DASHBOARD ----------
let DASH_VIEW = 'direct'; // direct | month | year
let DASH_PERIOD = ''; // '' = kỳ mới nhất; hoặc 1 period cụ thể
function viewBucket(){ return DASH_VIEW==='direct'?'direct':DASH_VIEW; }
function bucketPeriods(view){
  // gom tất cả period của mọi KPI trong 1 bucket, sort tăng dần
  const set=new Set();
  Object.values(ROLLUP).forEach(r=>{ const b=r&&r[view]; if(b) Object.keys(b).forEach(p=>{ if(b[p]&&b[p].value!=null) set.add(p); }); });
  return [...set].sort();
}
function rollupVal(kpiId){
  const r = ROLLUP[kpiId]; if(!r) return null;
  const bucket = r[viewBucket()]||{};
  const avail = Object.keys(bucket).filter(p=>bucket[p] && bucket[p].value!=null).sort();
  if(!avail.length) return null;
  const p = (DASH_PERIOD && bucket[DASH_PERIOD] && bucket[DASH_PERIOD].value!=null) ? DASH_PERIOD : avail[avail.length-1];
  return { value: bucket[p].value, period: p, measured: bucket[p].measured, total: bucket[p].total };
}
function isRed(kpi,val){
  if(val==null) return false;
  if(kpi.redOp==='<') return val < kpi.red;
  if(kpi.redOp==='>') return val > kpi.red;
  return false;
}
function renderDashboard(){
  const vlabel = {direct:'Kỳ gần nhất (như đã nhập)', month:'Cộng dồn theo Tháng', year:'Cộng dồn theo Năm'};
  // tính danh sách báo động
  const alerts=[];
  KPIS.forEach(k=>{ const v=rollupVal(k.id); if(v && isRed(k,v.value)) alerts.push({k,v}); });
  let html = `<div class="page-title">📊 Bảng điều khiển KPI</div>
    <div class="page-sub">⭐ = chỉ số trọng yếu · Phân theo tôn chỉ nhà máy</div>`;
  // BANNER BÁO ĐỘNG
  if(alerts.length){
    html += `<div class="alert-banner"><div class="ab-head">🚨 BÁO ĐỘNG: ${alerts.length} chỉ số KHÔNG ĐẠT</div>
      <div class="ab-list">${alerts.map(a=>`<span class="ab-item">${a.k.star?'⭐ ':''}${a.k.name}: <b>${a.v.value}${a.k.unit==='%'?'%':''}</b> (MT: ${a.k.target})</span>`).join('')}</div></div>`;
  } else {
    html += `<div class="alert-ok">✅ Không có chỉ số nào ở ngưỡng báo động</div>`;
  }
  // bộ chọn kỳ cụ thể theo bucket hiện tại
  const perList = bucketPeriods(viewBucket());
  const perOpts = `<option value="">— Kỳ mới nhất —</option>` + perList.slice().reverse().map(p=>`<option value="${p}" ${DASH_PERIOD===p?'selected':''}>${/-W/.test(p)?weekLabel(p):p}</option>`).join('');
  html += `<div class="row"><label>Xem theo:</label>
      <select class="cell" id="dashView" style="max-width:210px">
        <option value="direct" ${DASH_VIEW==='direct'?'selected':''}>Tuần (như đã nhập)</option>
        <option value="month" ${DASH_VIEW==='month'?'selected':''}>Tháng (cộng dồn)</option>
        <option value="year" ${DASH_VIEW==='year'?'selected':''}>Năm (cộng dồn)</option>
      </select>
      <label>Kỳ:</label>
      <select class="cell" id="dashPeriod" style="max-width:210px">${perOpts}</select></div>`;
  PILLARS.forEach(P=>{
    const list = KPIS.filter(k=>k.pillar===P.id);
    if(!list.length) return;
    html += `<div class="pillar"><div class="pillar-head" style="background:${P.color}">${P.icon} ${P.name.toUpperCase()} <span style="font-size:13px;font-weight:600;opacity:.9">(${list.length} chỉ số)</span></div><div class="kpi-grid">`;
    list.forEach(k=>{
      const v = rollupVal(k.id);
      const val = v?v.value:null;
      const red = isRed(k,val);
      const mt = (v && v.measured!=null && v.total!=null) ? `<div class="kmeta"><span>Đo: ${v.measured}</span><span>Tổng: ${v.total}</span></div>` : '';
      // progress bar cho KPI dạng %
      let bar='';
      if(k.unit==='%' && val!=null){
        const pct=Math.max(0,Math.min(100,val));
        bar=`<div class="kbar"><div class="kbar-fill" style="width:${pct}%;background:${red?'var(--red)':'var(--green)'}"></div></div>`;
      }
      html += `<div class="kpi-card ${red?'card-red':''}">
        ${k.star?'<span class="star">⭐</span>':''}
        <div class="kname">${k.name}</div>
        <div><span class="kval" style="color:${red?'var(--red)':(val!=null?'var(--navy)':'#9fb2c4')}">${val!=null?val:'—'}</span> <span class="kunit">${k.unit}</span></div>
        ${bar}
        <div style="margin-top:6px">${statusBadge(k,val)}</div>
        ${mt}
        <div class="kmeta"><span>MT: ${k.target}</span><span>${v?(/-W/.test(v.period)?weekLabel(v.period):v.period):'—'}</span></div>
      </div>`;
    });
    html += `</div></div>`;
  });
  // ---- KHU VỰC PHÂN TÍCH THEO KHOẢNG THỜI GIAN ----
  const kpiOpts = KPIS.map(k=>`<option value="${k.id}" ${ANL.kpi===k.id?'selected':''}>${k.star?'⭐ ':''}${k.name}</option>`).join('');
  const pilOpts = PILLARS.map(p=>`<option value="p${p.id}" ${ANL.kpi==='p'+p.id?'selected':''}>${p.icon} ${p.name} (cả tôn chỉ)</option>`).join('');
  const gran = ANL.gran;
  const allP = bucketPeriods(gran==='month'?'month':gran==='year'?'year':'direct');
  const fromOpts = allP.map(p=>`<option value="${p}" ${ANL.from===p?'selected':''}>${/-W/.test(p)?weekLabel(p):p}</option>`).join('');
  const toOpts = allP.map(p=>`<option value="${p}" ${ANL.to===p?'selected':''}>${/-W/.test(p)?weekLabel(p):p}</option>`).join('');
  html += `<div class="page-title" style="margin-top:22px">📈 Phân tích theo khoảng thời gian</div>
    <div style="background:#fff;border-radius:12px;padding:16px;border:1px solid #e5ebf2">
      <div class="row">
        <label>Đối tượng:</label>
        <select class="cell" id="anlKpi" style="max-width:280px"><optgroup label="Tôn chỉ">${pilOpts}</optgroup><optgroup label="Chỉ số">${kpiOpts}</optgroup></select>
        <label>Theo:</label>
        <select class="cell" id="anlGran" style="max-width:120px">
          <option value="week" ${gran==='week'?'selected':''}>Tuần</option>
          <option value="month" ${gran==='month'?'selected':''}>Tháng</option>
          <option value="year" ${gran==='year'?'selected':''}>Năm</option>
        </select>
      </div>
      <div class="row">
        <label>Từ kỳ:</label><select class="cell" id="anlFrom" style="max-width:200px">${fromOpts}</select>
        <label>Đến kỳ:</label><select class="cell" id="anlTo" style="max-width:200px">${toOpts}</select>
      </div>
      <canvas id="anlChart" height="90"></canvas>
    </div>`;

  $('#page-dashboard').innerHTML = html;
  const dv=$('#dashView'); if(dv) dv.addEventListener('change',()=>{ DASH_VIEW=dv.value; DASH_PERIOD=''; renderDashboard(); });
  const dp=$('#dashPeriod'); if(dp) dp.addEventListener('change',()=>{ DASH_PERIOD=dp.value; renderDashboard(); });
  ['anlKpi','anlGran','anlFrom','anlTo'].forEach(id=>{ const el=$('#'+id); if(el) el.addEventListener('change',()=>{
    ANL.kpi=$('#anlKpi').value; const g=$('#anlGran').value;
    if(g!==ANL.gran){ ANL.gran=g; ANL.from=''; ANL.to=''; } else { ANL.from=$('#anlFrom').value; ANL.to=$('#anlTo').value; }
    renderDashboard();
  }); });
  drawAnalysis();
}
// state phân tích
const ANL = { kpi:'', gran:'week', from:'', to:'' };
let chartRef=null;
function drawAnalysis(){
  const ctx=$('#anlChart'); if(!ctx) return;
  if(!ANL.kpi) ANL.kpi = KPIS[0]?('p'+KPIS[0].pillar):'';
  const gran=ANL.gran, bucket = gran==='month'?'month':gran==='year'?'year':'direct';
  let all=bucketPeriods(bucket);
  if(!all.length){ if(chartRef){chartRef.destroy();chartRef=null;} return; }
  let from=ANL.from||all[0], to=ANL.to||all[all.length-1];
  const periods=all.filter(p=>p>=from && p<=to);
  const labels=periods.map(p=>/-W/.test(p)?weekRange(p).start:p);
  // đối tượng: 1 chỉ số hoặc cả tôn chỉ (nhiều chỉ số)
  let datasets=[];
  const colors=['#27ae60','#2d9cdb','#e07b28','#c0392b','#0f3460','#9b59b6','#16a085','#d35400'];
  const valAt=(kid,p)=>{ const b=ROLLUP[kid]&&ROLLUP[kid][bucket]; return (b&&b[p]&&b[p].value!=null)?b[p].value:null; };
  let title='';
  if(ANL.kpi.startsWith('p')){
    const pid=Number(ANL.kpi.slice(1)); const P=pillarOf(pid); title=P.icon+' '+P.name;
    KPIS.filter(k=>k.pillar===pid).forEach((k,i)=>datasets.push({label:k.name,borderColor:colors[i%8],backgroundColor:colors[i%8]+'22',tension:.3,data:periods.map(p=>valAt(k.id,p))}));
  } else {
    const k=KPIS.find(x=>x.id===ANL.kpi); if(k){ title=k.name; datasets.push({label:k.name,borderColor:'#2d9cdb',backgroundColor:'#2d9cdb22',tension:.3,fill:true,data:periods.map(p=>valAt(k.id,p))}); }
  }
  if(chartRef) chartRef.destroy();
  chartRef=new Chart(ctx,{type:'line',data:{labels,datasets},options:{responsive:true,plugins:{legend:{position:'bottom',labels:{boxWidth:12,font:{size:11}}},title:{display:true,text:title+` (${FREQ_LABEL[gran]})`,font:{size:14}}},scales:{y:{beginAtZero:false}}}});
}

// ---------- INPUT ----------
// Quyền của TÔI trên 1 chỉ số: act = 'input' | 'edit' | 'del'
function meCanKpi(kpiId, act){
  if(!ME) return false;
  if(ME.perms && ME.perms.admin) return true;
  const hasGrants = ME.kpiGrants && Object.keys(ME.kpiGrants).length>0;
  if(hasGrants){
    const g = ME.kpiGrants[kpiId];
    return !!(g && g[act]);
  }
  if(act==='input' && ME.perms && ME.perms.input) return true;
  if(act==='edit'  && ME.perms && ME.perms.edit)  return true;
  if(act==='del'   && ME.perms && ME.perms.edit)  return true;
  return false;
}
// ---------- BẢNG CHỈ SỐ (so sánh nhiều kỳ) ----------
let TABLE_FREQ='month', TABLE_N=6, TABLE_DEPT='', TABLE_PILLAR='';
// đọc giá trị 1 kpi ở 1 kỳ từ ROLLUP; freq: week->direct, month->month, year->year
function tableVal(kpiId, freq, period){
  const r=ROLLUP[kpiId]; if(!r) return null;
  // đọc từ bucket chính, nếu trống thì thử 'direct' (chỉ số nhập trực tiếp theo kỳ đó)
  const pick=(bucket)=>{ const c=bucket&&bucket[period]; return c&&c.value!=null?c.value:null; };
  if(freq==='week') return pick(r.direct);
  if(freq==='month'){ let v=pick(r.month); if(v==null) v=pick(r.direct); return v; }
  let v=pick(r.year); if(v==null) v=pick(r.direct); return v;
}
function cellColor(kpi,val){
  if(val==null) return '';
  let red=false;
  if(kpi.redOp==='<') red = val < kpi.red;
  else if(kpi.redOp==='>') red = val > kpi.red;
  return red ? 'background:#fde8e8;color:#c0392b;font-weight:700' : 'background:#eafaf0;color:#1e7e45';
}
function renderTable(){
  const periods = recentPeriods(TABLE_FREQ, TABLE_N).slice().reverse(); // cũ -> mới
  const colLabel = p => TABLE_FREQ==='week'?p.replace(/^\d+-/,''):(TABLE_FREQ==='year'?p:p);
  const deptOpts = `<option value="">Tất cả phòng</option>`+DEPTS.map(d=>`<option value="${d.id}" ${TABLE_DEPT===d.id?'selected':''}>${d.name}</option>`).join('');
  const pillarOpts = `<option value="">Tất cả tôn chỉ</option>`+PILLARS.map(p=>`<option value="${p.id}" ${String(TABLE_PILLAR)===String(p.id)?'selected':''}>${p.icon} ${p.name}</option>`).join('');
  let html = `<div class="page-title">📋 Bảng chỉ số — So sánh theo kỳ</div>
    <div class="page-sub">Mỗi hàng là 1 chỉ số, mỗi cột là 1 kỳ. Ô <span style="background:#eafaf0;color:#1e7e45;padding:1px 6px;border-radius:4px">xanh</span> = đạt, <span style="background:#fde8e8;color:#c0392b;padding:1px 6px;border-radius:4px">đỏ</span> = dưới ngưỡng.</div>
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
      <label>Tần suất:</label><select class="cell" id="t_freq" style="max-width:130px">${['week','month','year'].map(x=>`<option value="${x}" ${TABLE_FREQ===x?'selected':''}>${FREQ_LABEL[x]}</option>`).join('')}</select>
      <label>Số kỳ:</label><select class="cell" id="t_n" style="max-width:90px">${[3,4,6,8,12].map(x=>`<option value="${x}" ${TABLE_N===x?'selected':''}>${x}</option>`).join('')}</select>
      <label>Phòng:</label><select class="cell" id="t_dept" style="max-width:200px">${deptOpts}</select>
      <label>Tôn chỉ:</label><select class="cell" id="t_pillar" style="max-width:200px">${pillarOpts}</select>
    </div>`;

  let list = KPIS.slice();
  if(TABLE_DEPT) list=list.filter(k=>k.deptId===TABLE_DEPT);
  if(TABLE_PILLAR) list=list.filter(k=>String(k.pillar)===String(TABLE_PILLAR));

  html += `<div style="overflow-x:auto;margin-top:12px;border:1px solid #e5ebf2;border-radius:10px">
    <table style="min-width:640px;font-size:13.5px"><thead><tr>
      <th style="text-align:left;position:sticky;left:0;background:#0f3460;color:#fff;min-width:200px">Chỉ số</th>
      <th style="background:#0f3460;color:#fff">ĐV</th>
      ${periods.map(p=>`<th style="background:#0f3460;color:#fff;white-space:nowrap">${colLabel(p)}</th>`).join('')}
      <th style="background:#0f3460;color:#fff">Xu hướng</th>
    </tr></thead><tbody>`;

  if(!list.length){ html+=`<tr><td colspan="${periods.length+3}" style="padding:16px;color:#7a8aa0">Không có chỉ số nào khớp bộ lọc.</td></tr>`; }
  list.forEach(k=>{
    const vals = periods.map(p=>tableVal(k.id,TABLE_FREQ,p));
    // xu hướng: so ô cuối vs ô áp cuối có dữ liệu
    const known = vals.filter(v=>v!=null);
    let trend='—';
    if(known.length>=2){ const a=known[known.length-2], b=known[known.length-1];
      if(b>a) trend = k.dir==='up'?'<span style="color:#1e7e45">▲</span>':'<span style="color:#c0392b">▲</span>';
      else if(b<a) trend = k.dir==='up'?'<span style="color:#c0392b">▼</span>':'<span style="color:#1e7e45">▼</span>';
      else trend='<span style="color:#7a8aa0">▬</span>'; }
    html += `<tr><td style="text-align:left;position:sticky;left:0;background:#fff;font-weight:600">${k.star?'⭐ ':''}${k.name}</td>
      <td style="text-align:center;color:#7a8aa0">${k.unit}</td>
      ${vals.map(v=>`<td style="text-align:center;${cellColor(k,v)}">${v==null?'<span style="color:#cbd5e1">–</span>':v}</td>`).join('')}
      <td style="text-align:center;font-size:16px">${trend}</td></tr>`;
  });
  html += `</tbody></table></div>`;
  $('#page-table').innerHTML = html;

  $('#t_freq').addEventListener('change',e=>{ TABLE_FREQ=e.target.value; renderTable(); });
  $('#t_n').addEventListener('change',e=>{ TABLE_N=Number(e.target.value); renderTable(); });
  $('#t_dept').addEventListener('change',e=>{ TABLE_DEPT=e.target.value; renderTable(); });
  $('#t_pillar').addEventListener('change',e=>{ TABLE_PILLAR=e.target.value; renderTable(); });
}

let INPUT_DEPT = null; // phòng đang chọn ở trang nhập liệu
function renderInput(){
  const canEdit = ME.perms.input || ME.perms.edit || Object.keys(ME.kpiGrants||{}).length>0;
  if(!canEdit){ $('#page-input').innerHTML='<div class="page-title">Bạn không có quyền nhập liệu</div>'; return; }
  // phòng mặc định: phòng của user, hoặc phòng đầu tiên
  if(INPUT_DEPT===null) INPUT_DEPT = (ME.deptId && DEPTS.some(d=>d.id===ME.deptId)) ? ME.deptId : (DEPTS[0]?DEPTS[0].id:'');
  const selDept = INPUT_DEPT;
  const deptOpts = DEPTS.map(d=>`<option value="${d.id}" ${selDept===d.id?'selected':''}>${d.name}</option>`).join('');
  let html = `<div class="page-title">✏️ Nhập số liệu</div>
    <div class="page-sub">Chọn <b>Phòng / Tổ</b> để chỉ hiện các chỉ số của phòng đó. Với chỉ số dạng <b>tỷ lệ (%)</b>: nhập <b>Số liệu đo lường</b> và <b>Tổng</b> → Tỷ lệ tự tính.</div>
    <div class="row"><label>Phòng / Tổ:</label>
      <select class="cell" id="dept" style="max-width:280px">${deptOpts||'<option value="">(chưa có — Admin tạo)</option>'}</select></div>`;

  let anyShown = false;
  ['week','month','year'].forEach(freq=>{
    const list = KPIS.filter(k=>(k.inputFreq||'week')===freq)
                     .filter(k=> !selDept || k.deptId===selDept)
                     .filter(k=> meCanKpi(k.id,'input') || meCanKpi(k.id,'edit') || meCanKpi(k.id,'del'));
    if(!list.length) return;
    anyShown = true;
    const periods = recentPeriods(freq);
    html += `<div class="pillar" data-freq="${freq}">
      <div class="pillar-head" style="background:var(--navy)">🗓️ Nhập theo ${FREQ_LABEL[freq]} <span style="font-size:13px;font-weight:600;opacity:.9">(${list.length} chỉ số)</span></div>
      <div style="background:#fff;border:1px solid #e5ebf2;border-top:none;border-radius:0 0 12px 12px;padding:14px;overflow-x:auto">
        <div class="row"><label>Kỳ (${FREQ_LABEL[freq]}):</label>
          <select class="cell period-sel" data-freq="${freq}" style="max-width:230px">
            ${periods.map(p=>`<option value="${p}">${freq==='week'?weekLabel(p):p}</option>`).join('')}
          </select>
          ${freq==='week'?`<label>hoặc chọn theo ngày:</label><input type="date" class="cell week-date" data-freq="week" style="max-width:170px">
            <span class="week-range" data-freq="week" style="font-size:13px;color:var(--navy);font-weight:600"></span>`:''}
        </div>
        <table><thead><tr><th style="width:32px"></th><th>Chỉ số</th><th style="width:130px">Số liệu đo lường</th><th style="width:110px">Tổng</th><th style="width:110px">Tỷ lệ / Giá trị</th><th style="width:70px">ĐV</th><th style="width:120px">Chỉ tiêu</th><th style="width:60px"></th></tr></thead><tbody>`;
    list.forEach(k=>{
      const delBtn = meCanKpi(k.id,'del')
        ? `<button class="btn sm del-val" data-kpi="${k.id}" data-freq="${freq}" style="background:#c0392b" title="Xoá số liệu kỳ này">🗑</button>`
        : '';
      if(k.isRatio){
        html += `<tr><td>${k.star?'⭐':''}</td><td>${k.name}</td>
          <td><input class="cell m-measured" data-kpi="${k.id}" data-freq="${freq}" type="number" step="any" placeholder="đo lường"></td>
          <td><input class="cell m-total" data-kpi="${k.id}" data-freq="${freq}" type="number" step="any" placeholder="tổng"></td>
          <td><b class="m-ratio" data-kpi="${k.id}">—</b> %</td>
          <td>${k.unit}</td><td>${k.target}</td><td>${delBtn}</td></tr>`;
      } else {
        html += `<tr><td>${k.star?'⭐':''}</td><td>${k.name}</td>
          <td colspan="2" style="text-align:center;color:#9fb2c4;font-size:13px">— (nhập giá trị trực tiếp) —</td>
          <td><input class="cell m-value" data-kpi="${k.id}" data-freq="${freq}" type="number" step="any" placeholder="giá trị"></td>
          <td>${k.unit}</td><td>${k.target}</td><td>${delBtn}</td></tr>`;
      }
    });
    html += `</tbody></table>
      <button class="btn" style="max-width:220px;margin-top:14px" data-save="${freq}">💾 Lưu nhóm ${FREQ_LABEL[freq]}</button>
      </div></div>`;
  });
  if(!anyShown){
    const dn=(DEPTS.find(d=>d.id===selDept)||{}).name||'';
    html += `<div style="margin-top:16px;padding:16px;border:1px dashed #cbd5e1;border-radius:10px;color:#7a8aa0">
      Phòng <b>${dn}</b> chưa có chỉ số nào được giao cho bạn. Kiểm tra: chỉ số đã được gán phòng này chưa, và bạn đã được cấp quyền nhập chưa.</div>`;
  }
  $('#page-input').innerHTML = html;

  // đổi phòng → render lại danh sách chỉ số của phòng đó
  const depSel=$('#dept'); if(depSel) depSel.addEventListener('change',()=>{ INPUT_DEPT=depSel.value; renderInput(); });

  // auto-calc ratio
  document.querySelectorAll('.m-measured,.m-total').forEach(inp=>inp.addEventListener('input',()=>recalcRatio(inp.dataset.kpi)));
  document.querySelectorAll('.period-sel').forEach(sel=>{
    loadPeriodInto(sel.dataset.freq, sel.value);
    updateWeekRange(sel.dataset.freq);
    sel.addEventListener('change', ()=>{ loadPeriodInto(sel.dataset.freq, sel.value); updateWeekRange(sel.dataset.freq); });
  });
  // chọn tuần theo ngày
  document.querySelectorAll('.week-date').forEach(dp=>dp.addEventListener('change',()=>{
    if(!dp.value) return;
    const w=weekStr(new Date(dp.value+'T00:00:00'));
    const sel=document.querySelector(`.period-sel[data-freq="week"]`);
    // đảm bảo option tồn tại
    if(![...sel.options].some(o=>o.value===w)){ const o=document.createElement('option'); o.value=w; o.textContent=weekLabel(w); sel.insertBefore(o,sel.firstChild); }
    sel.value=w; loadPeriodInto('week', w); updateWeekRange('week');
    toast(`Đã chọn ${weekLabel(w)}`);
  }));
  document.querySelectorAll('[data-save]').forEach(btn=>btn.addEventListener('click',()=>saveInputs(btn.dataset.save)));
  // nút xoá số liệu kỳ đang chọn
  document.querySelectorAll('.del-val').forEach(btn=>btn.addEventListener('click',async()=>{
    const freq=btn.dataset.freq, kpiId=btn.dataset.kpi;
    const sel=document.querySelector(`.period-sel[data-freq="${freq}"]`);
    const period=sel?sel.value:null;
    const dept=($('#dept')&&$('#dept').value)||'';
    if(!period){ toast('Chưa chọn kỳ',false); return; }
    if(!confirm(`Xoá số liệu kỳ "${freq==='week'?weekLabel(period):period}" của chỉ số này?`)) return;
    try{ const r=await api('/api/values',{method:'DELETE',body:JSON.stringify({kpiId,period,dept})});
      toast(r.removed? 'Đã xoá số liệu' : 'Không có số liệu để xoá');
      loadPeriodInto(freq, period);
    }catch(e){ toast(e.message,false); }
  }));
}
function updateWeekRange(freq){
  if(freq!=='week') return;
  const sel=document.querySelector(`.period-sel[data-freq="week"]`);
  const span=document.querySelector(`.week-range[data-freq="week"]`);
  if(!sel||!span) return;
  const r=weekRange(sel.value);
  span.textContent = `📅 ${r.start} → ${r.end}`;
}
function recalcRatio(kpiId){
  const m=document.querySelector(`.m-measured[data-kpi="${kpiId}"]`);
  const t=document.querySelector(`.m-total[data-kpi="${kpiId}"]`);
  const out=document.querySelector(`.m-ratio[data-kpi="${kpiId}"]`);
  if(!m||!t||!out) return;
  const mv=parseFloat(m.value), tv=parseFloat(t.value);
  out.textContent = (isFinite(mv)&&isFinite(tv)&&tv!==0) ? (mv/tv*100).toFixed(2) : '—';
}
function loadPeriodInto(freq, per){
  document.querySelectorAll(`.m-measured[data-freq="${freq}"],.m-total[data-freq="${freq}"],.m-value[data-freq="${freq}"]`).forEach(inp=>{
    const v = VALUES.find(x=>x.kpiId===inp.dataset.kpi && x.period===per);
    if(inp.classList.contains('m-measured')) inp.value = v&&v.measured!=null?v.measured:'';
    else if(inp.classList.contains('m-total')) inp.value = v&&v.total!=null?v.total:'';
    else inp.value = v?v.value:'';
  });
  document.querySelectorAll(`.m-ratio`).forEach(o=>recalcRatio(o.dataset.kpi));
}
async function saveInputs(freq){
  const sel = document.querySelector(`.period-sel[data-freq="${freq}"]`);
  const per = sel.value.trim(), dept=$('#dept').value;
  if(!per){ toast('Chọn kỳ',false); return; }
  const rows={};
  document.querySelectorAll(`.m-measured[data-freq="${freq}"],.m-total[data-freq="${freq}"],.m-value[data-freq="${freq}"]`).forEach(inp=>{
    if(inp.value==='') return; const id=inp.dataset.kpi; rows[id]=rows[id]||{kpiId:id,period:per,dept};
    if(inp.classList.contains('m-measured')) rows[id].measured=inp.value;
    else if(inp.classList.contains('m-total')) rows[id].total=inp.value;
    else rows[id].value=inp.value;
  });
  const list=Object.values(rows);
  if(!list.length){ toast('Chưa nhập giá trị nào',false); return; }
  let ok=0;
  for(const body of list){
    try{ await api('/api/values',{method:'POST',body:JSON.stringify(body)}); ok++; }
    catch(e){ toast(e.message,false); }
  }
  const [v,r]=await Promise.all([api('/api/values'),api('/api/rollup')]); VALUES=v.values; ROLLUP=r.rollup;
  toast(`Đã lưu ${ok} chỉ số ${FREQ_LABEL[freq]} cho kỳ ${per}`);
}

// ---------- ADMIN ----------
async function renderAdmin(){
  if(!ME.perms.admin){ $('#page-admin').innerHTML='<div class="page-title">Chỉ Admin</div>'; return; }
  const d = await api('/api/users'); const users=d.users;
  let html=`<div class="page-title">⚙️ Quản trị tài khoản & phân quyền</div>
    <div class="page-sub">Cấp/khoá quyền Xem · Nhập · Sửa · Admin cho từng tài khoản. Tổng: <b>${users.length}</b> tài khoản.</div>
    <div class="row"><button class="btn sm" id="addUser">+ Thêm tài khoản</button>
      <button class="btn sm" id="bulkSA" style="background:#27ae60">👥 Tạo 200 TK (SA001-SA200)</button>
      <input class="cell" id="userSearch" placeholder="🔍 Tìm tài khoản..." style="max-width:220px"></div>
    <div style="max-height:420px;overflow:auto;border:1px solid #e5ebf2;border-radius:10px">
    <table><thead><tr><th>Tài khoản</th><th>Họ tên</th><th>Vai trò</th><th>🏢 Phòng</th><th>Xem</th><th>Nhập</th><th>Sửa</th><th>Admin</th><th>Trạng thái</th><th></th></tr></thead><tbody id="userRows">`;
  users.forEach(u=>{
    const pk=(b)=>b?'<span class="tag on">✓</span>':'<span class="tag off">✗</span>';
    const D=DEPTS.find(d=>d.id===u.deptId);
    html+=`<tr class="urow" data-s="${(u.username+' '+u.name+' '+(D?D.name:'')).toLowerCase()}"><td><b>${u.username}</b></td><td>${u.name}</td><td>${u.role}</td><td>${D?D.name:'<span style="color:#9fb2c4">—</span>'}</td>
      <td>${pk(u.perms.view)}</td><td>${pk(u.perms.input)}</td><td>${pk(u.perms.edit)}</td><td>${pk(u.perms.admin)}</td>
      <td>${u.active?'<span class="tag on">Hoạt động</span>':'<span class="tag off">Khoá</span>'}</td>
      <td><button class="btn sm editU" data-id="${u.id}">Sửa</button></td></tr>`;
  });
  html+=`</tbody></table></div>`;

  // ---- Quản lý Tôn chỉ ----
  html+=`<div class="page-title" style="margin-top:28px">🎯 Tôn chỉ (nhóm chỉ số)</div>
    <div class="page-sub">Thêm/sửa/xoá tôn chỉ. Mỗi chỉ số thuộc 1 tôn chỉ.</div>
    <div class="row"><input class="cell" id="newPillarIcon" placeholder="🎯" style="max-width:60px" maxlength="2">
      <input class="cell" id="newPillarName" placeholder="Tên tôn chỉ mới" style="max-width:260px">
      <input class="cell" id="newPillarColor" type="color" value="#0f3460" style="max-width:56px;padding:2px">
      <button class="btn sm" id="addPillar">+ Thêm</button></div>
    <table><thead><tr><th style="width:60px">Icon</th><th>Tên tôn chỉ</th><th style="width:70px">Màu</th><th style="width:100px">Số KPI</th><th style="width:170px"></th></tr></thead><tbody>`;
  PILLARS.forEach(p=>{
    const cnt=KPIS.filter(k=>k.pillar===p.id).length;
    html+=`<tr><td><input class="cell pil-icon" data-id="${p.id}" value="${p.icon}" maxlength="2" style="width:48px;text-align:center"></td>
      <td><input class="cell pil-name" data-id="${p.id}" value="${p.name}" style="max-width:320px"></td>
      <td><input class="cell pil-color" data-id="${p.id}" type="color" value="${p.color}" style="width:46px;padding:2px"></td>
      <td>${cnt}</td>
      <td><button class="btn sm savePil" data-id="${p.id}">Lưu</button>
      <button class="btn sm delPil" data-id="${p.id}" style="background:#c0392b">Xoá</button></td></tr>`;
  });
  html+=`</tbody></table>`;

  // ---- Danh mục chỉ số: Thêm / Sửa / Xoá ----
  html+=`<div class="page-title" style="margin-top:28px">📋 Danh mục chỉ số (Thêm / Sửa / Xoá)</div>
    <div class="page-sub">Tổng <b>${KPIS.length}</b> chỉ số. Bấm Sửa để đổi tên/tôn chỉ/đơn vị, hoặc Xoá.</div>
    <button class="btn sm" id="addKpi" style="margin-bottom:12px;background:#27ae60">+ Thêm chỉ số</button>
    <table><thead><tr><th style="width:32px"></th><th>Chỉ số</th><th>Tôn chỉ</th><th>🏢 Phòng</th><th style="width:70px">ĐV</th><th style="width:120px">Chỉ tiêu</th><th style="width:150px"></th></tr></thead><tbody>`;
  KPIS.forEach(k=>{
    const P=pillarOf(k.pillar);
    const D=DEPTS.find(d=>d.id===k.deptId);
    html+=`<tr><td>${k.star?'⭐':''}</td><td>${k.name} ${k.isRatio?'<span class="tag on">tỷ lệ</span>':''}</td>
      <td>${P.icon} ${P.name}</td><td>${D?D.name:'<span style="color:#c0392b">— chưa gán —</span>'}</td><td>${k.unit}</td><td>${k.target}</td>
      <td><button class="btn sm editKpi" data-id="${k.id}">Sửa</button>
      <button class="btn sm delKpi" data-id="${k.id}" style="background:#c0392b">Xoá</button></td></tr>`;
  });
  html+=`</tbody></table>`;

  // ---- Quản lý Phòng/Tổ ----
  html+=`<div class="page-title" style="margin-top:28px">🏢 Danh sách Phòng / Tổ</div>
    <div class="page-sub">Người dùng sẽ chọn Phòng/Tổ từ danh sách này khi nhập liệu.</div>
    <div class="row"><input class="cell" id="newDept" placeholder="Tên Phòng/Tổ mới" style="max-width:260px">
      <button class="btn sm" id="addDept">+ Thêm</button></div>
    <table><thead><tr><th>Tên Phòng/Tổ</th><th style="width:180px">Thao tác</th></tr></thead><tbody>`;
  DEPTS.forEach(d=>{
    html+=`<tr><td><input class="cell dept-name" data-id="${d.id}" value="${d.name}" style="max-width:340px"></td>
      <td><button class="btn sm saveDept" data-id="${d.id}">Lưu</button>
      <button class="btn sm delDept" data-id="${d.id}" style="background:#c0392b">Xoá</button></td></tr>`;
  });
  html+=`</tbody></table>`;

  // ---- Cấu hình KPI: tần suất + chỉ tiêu ----
  html+=`<div class="page-title" style="margin-top:28px">🗓️ Cấu hình chỉ số: Tần suất & Chỉ tiêu</div>
    <div class="page-sub">Đặt tần suất nhập (Tuần/Tháng/Năm), Chỉ tiêu (mục tiêu) và Ngưỡng đỏ cho từng chỉ số.</div>
    <table><thead><tr><th style="width:32px"></th><th>Chỉ số</th><th>Tôn chỉ</th><th style="width:120px">Tần suất</th><th style="width:150px">Chỉ tiêu</th><th style="width:130px">Ngưỡng đỏ</th><th style="width:80px"></th></tr></thead><tbody>`;
  KPIS.forEach(k=>{
    const f=k.inputFreq||'week';
    html+=`<tr><td>${k.star?'⭐':''}</td><td>${k.name} ${k.isRatio?'<span class="tag on">tỷ lệ</span>':''}</td><td>${pillarOf(k.pillar).icon}</td>
      <td><select class="cell freq-sel" data-kpi="${k.id}">
        ${['week','month','year'].map(x=>`<option value="${x}" ${f===x?'selected':''}>${FREQ_LABEL[x]}</option>`).join('')}
      </select></td>
      <td><input class="cell cfg-target" data-kpi="${k.id}" value="${(k.target||'').replace(/"/g,'&quot;')}"></td>
      <td><select class="cell cfg-redop" data-kpi="${k.id}" style="width:52px"><option ${k.redOp==='<'?'selected':''}>&lt;</option><option ${k.redOp==='>'?'selected':''}>&gt;</option></select>
          <input class="cell cfg-red" data-kpi="${k.id}" type="number" step="any" value="${k.red}" style="width:64px;display:inline-block"></td>
      <td><button class="btn sm saveCfg" data-kpi="${k.id}">Lưu</button></td></tr>`;
  });
  html+=`</tbody></table>`;

  $('#page-admin').innerHTML=html;
  $('#addUser').addEventListener('click',()=>editUser(null,users));
  document.querySelectorAll('.editU').forEach(b=>b.addEventListener('click',()=>editUser(b.dataset.id,users)));
  // freq change
  document.querySelectorAll('.freq-sel').forEach(sel=>sel.addEventListener('change',async()=>{
    try{ await api('/api/kpi-freq',{method:'POST',body:JSON.stringify({kpiId:sel.dataset.kpi,inputFreq:sel.value})});
      const k=KPIS.find(x=>x.id===sel.dataset.kpi); if(k) k.inputFreq=sel.value; toast(`Đã đặt "${k.name}" nhập theo ${FREQ_LABEL[sel.value]}`);
    }catch(e){ toast(e.message,false); }
  }));
  // save config (target + red)
  document.querySelectorAll('.saveCfg').forEach(b=>b.addEventListener('click',async()=>{
    const id=b.dataset.kpi;
    const target=document.querySelector(`.cfg-target[data-kpi="${id}"]`).value;
    const red=document.querySelector(`.cfg-red[data-kpi="${id}"]`).value;
    const redOp=document.querySelector(`.cfg-redop[data-kpi="${id}"]`).value==='<'?'<':'>';
    try{ await api('/api/kpi-config',{method:'POST',body:JSON.stringify({kpiId:id,target,red,redOp})});
      const k=KPIS.find(x=>x.id===id); if(k){k.target=target;k.red=Number(red);k.redOp=redOp;} toast('Đã lưu chỉ tiêu'); }
    catch(e){ toast(e.message,false); }
  }));
  // depts
  $('#addDept').addEventListener('click',async()=>{
    const name=$('#newDept').value.trim(); if(!name){toast('Nhập tên',false);return;}
    try{ await api('/api/depts',{method:'POST',body:JSON.stringify({name})}); DEPTS=(await api('/api/depts')).depts; renderAdmin(); toast('Đã thêm'); }catch(e){toast(e.message,false);}
  });
  document.querySelectorAll('.saveDept').forEach(b=>b.addEventListener('click',async()=>{
    const id=b.dataset.id; const name=document.querySelector(`.dept-name[data-id="${id}"]`).value.trim();
    try{ await api('/api/depts',{method:'POST',body:JSON.stringify({id,name})}); const d=DEPTS.find(x=>x.id===id); if(d)d.name=name; toast('Đã lưu'); }catch(e){toast(e.message,false);}
  }));
  document.querySelectorAll('.delDept').forEach(b=>b.addEventListener('click',async()=>{
    if(!confirm('Xoá Phòng/Tổ này?'))return;
    try{ await api('/api/depts',{method:'DELETE',body:JSON.stringify({id:b.dataset.id})}); DEPTS=(await api('/api/depts')).depts; renderAdmin(); toast('Đã xoá'); }catch(e){toast(e.message,false);}
  }));
  // tìm kiếm user
  const us=$('#userSearch'); if(us) us.addEventListener('input',()=>{ const q=us.value.toLowerCase();
    document.querySelectorAll('.urow').forEach(r=>r.style.display = r.dataset.s.includes(q)?'':'none'); });
  // bulk 200
  $('#bulkSA').addEventListener('click',async()=>{
    if(!confirm('Tạo 200 tài khoản SA001–SA200 (mật khẩu songan001–songan200)?'))return;
    try{ toast('Đang tạo 200 tài khoản...'); const r=await api('/api/bulk-sa',{method:'POST'});
      toast(`Đã tạo ${r.created} TK (bỏ qua ${r.skipped} trùng). Tổng: ${r.total}`); renderAdmin(); }
    catch(e){ toast(e.message,false); }
  });
  // pillars
  $('#addPillar').addEventListener('click',async()=>{
    const name=$('#newPillarName').value.trim(); if(!name){toast('Nhập tên tôn chỉ',false);return;}
    try{ await api('/api/pillars',{method:'POST',body:JSON.stringify({name,icon:$('#newPillarIcon').value||'📌',color:$('#newPillarColor').value})});
      await reloadKpis(); renderAdmin(); toast('Đã thêm tôn chỉ'); }catch(e){toast(e.message,false);}
  });
  document.querySelectorAll('.savePil').forEach(b=>b.addEventListener('click',async()=>{
    const id=Number(b.dataset.id);
    const name=document.querySelector(`.pil-name[data-id="${id}"]`).value.trim();
    const icon=document.querySelector(`.pil-icon[data-id="${id}"]`).value;
    const color=document.querySelector(`.pil-color[data-id="${id}"]`).value;
    try{ await api('/api/pillars',{method:'POST',body:JSON.stringify({id,name,icon,color})}); await reloadKpis(); renderAdmin(); toast('Đã lưu tôn chỉ'); }catch(e){toast(e.message,false);}
  }));
  document.querySelectorAll('.delPil').forEach(b=>b.addEventListener('click',async()=>{
    if(!confirm('Xoá tôn chỉ này?'))return;
    try{ await api('/api/pillars',{method:'DELETE',body:JSON.stringify({id:Number(b.dataset.id)})}); await reloadKpis(); renderAdmin(); toast('Đã xoá'); }catch(e){toast(e.message,false);}
  }));
  // KPI CRUD
  $('#addKpi').addEventListener('click',()=>editKpi(null));
  document.querySelectorAll('.editKpi').forEach(b=>b.addEventListener('click',()=>editKpi(b.dataset.id)));
  document.querySelectorAll('.delKpi').forEach(b=>b.addEventListener('click',async()=>{
    if(!confirm('Xoá chỉ số này? (mọi số liệu đã nhập của chỉ số cũng bị xoá)'))return;
    try{ await api('/api/kpi',{method:'DELETE',body:JSON.stringify({id:b.dataset.id})}); await reloadKpis(); renderAdmin(); toast('Đã xoá chỉ số'); }catch(e){toast(e.message,false);}
  }));
}
async function reloadKpis(){ const k=await api('/api/kpis'); KPIS=k.kpis; PILLARS=k.pillars||[]; const r=await api('/api/rollup'); ROLLUP=r.rollup; }
function editKpi(id){
  const k = id?KPIS.find(x=>x.id===id):{name:'',pillar:PILLARS[0]?.id||1,unit:'%',target:'',red:0,redOp:'<',star:false,isRatio:true,inputFreq:'month',owner:''};
  const bg=document.createElement('div'); bg.className='modal-bg';
  bg.innerHTML=`<div class="modal"><h3>${id?'Sửa':'Thêm'} chỉ số</h3>
    <label>Tên chỉ số</label><input id="k_name" value="${(k.name||'').replace(/"/g,'&quot;')}">
    <label>Tôn chỉ</label><select id="k_pillar">${PILLARS.map(p=>`<option value="${p.id}" ${k.pillar===p.id?'selected':''}>${p.icon} ${p.name}</option>`).join('')}</select>
    <label>🏢 Phòng phụ trách</label><select id="k_dept"><option value="">— Chưa gán —</option>${DEPTS.map(d=>`<option value="${d.id}" ${k.deptId===d.id?'selected':''}>${d.name}</option>`).join('')}</select>
    <label>Đơn vị</label><input id="k_unit" value="${k.unit||''}" placeholder="%, lô, giờ...">
    <label>Chỉ tiêu (mục tiêu)</label><input id="k_target" value="${(k.target||'').replace(/"/g,'&quot;')}" placeholder="≥ 95">
    <div class="row" style="margin-top:6px">
      <label>Ngưỡng đỏ khi</label>
      <select id="k_redop" style="width:60px"><option ${k.redOp==='<'?'selected':''}>&lt;</option><option ${k.redOp==='>'?'selected':''}>&gt;</option></select>
      <input id="k_red" type="number" step="any" value="${k.red}" style="width:90px">
    </div>
    <label>Tần suất nhập</label><select id="k_freq">${['week','month','year'].map(x=>`<option value="${x}" ${(k.inputFreq||'month')===x?'selected':''}>${FREQ_LABEL[x]}</option>`).join('')}</select>
    <div class="row" style="margin-top:8px">
      <span class="chk"><input type="checkbox" id="k_star" ${k.star?'checked':''}> ⭐ Trọng yếu</span>
      <span class="chk"><input type="checkbox" id="k_ratio" ${k.isRatio?'checked':''}> Là tỷ lệ (đo/tổng)</span>
    </div>
    <div class="row" style="margin-top:18px;justify-content:flex-end">
      <button class="btn sm" id="k_cancel" style="background:#9fb2c4">Huỷ</button>
      <button class="btn sm" id="k_save">Lưu</button>
    </div></div>`;
  document.body.appendChild(bg);
  bg.querySelector('#k_cancel').onclick=()=>bg.remove();
  bg.querySelector('#k_save').onclick=async()=>{
    const body={ id:id||undefined, name:$('#k_name').value.trim(), pillar:Number($('#k_pillar').value),
      unit:$('#k_unit').value.trim(), target:$('#k_target').value.trim(), redOp:$('#k_redop').value==='<'?'<':'>',
      red:$('#k_red').value, inputFreq:$('#k_freq').value, star:$('#k_star').checked, isRatio:$('#k_ratio').checked, deptId:$('#k_dept').value };
    if(!body.name){ toast('Nhập tên chỉ số',false); return; }
    try{ await api('/api/kpi',{method:'POST',body:JSON.stringify(body)}); bg.remove(); await reloadKpis(); renderAdmin(); toast('Đã lưu chỉ số'); }
    catch(e){ toast(e.message,false); }
  };
}
function editUser(id,users){
  const u = id?users.find(x=>x.id===id):{username:'',name:'',role:'Nhân viên',scope:'SX',perms:{view:true,input:true,edit:false,admin:false},active:true};
  const P=u.perms;
  const bg=document.createElement('div'); bg.className='modal-bg';
  bg.innerHTML=`<div class="modal"><h3>${id?'Sửa':'Thêm'} tài khoản</h3>
    <label>Username</label><input id="m_u" value="${u.username}" ${id?'disabled':''}>
    <label>Mật khẩu ${id?'(để trống nếu giữ nguyên)':''}</label><input id="m_p" type="text" placeholder="${id?'••••':'mặc định 123456'}">
    <label>Họ tên</label><input id="m_n" value="${u.name}">
    <label>Vai trò</label><select id="m_r">${['Admin','BGĐ','Trưởng phòng','Tổ trưởng','Trưởng nhóm','Nhân viên'].map(r=>`<option ${u.role===r?'selected':''}>${r}</option>`).join('')}</select>
    <label>🏢 Phòng / Tổ (nhân sự thuộc phòng nào)</label><select id="m_dept"><option value="">— Chưa gán —</option>${DEPTS.map(d=>`<option value="${d.id}" ${u.deptId===d.id?'selected':''}>${d.name}</option>`).join('')}</select>
    <input type="hidden" id="m_s" value="${u.scope||'*'}">
    <label>Phân quyền</label>
    <div class="row" style="margin-top:6px">
      <span class="chk"><input type="checkbox" id="m_view" ${P.view?'checked':''}> Xem</span>
      <span class="chk"><input type="checkbox" id="m_input" ${P.input?'checked':''}> Nhập</span>
      <span class="chk"><input type="checkbox" id="m_edit" ${P.edit?'checked':''}> Sửa</span>
      <span class="chk"><input type="checkbox" id="m_admin" ${P.admin?'checked':''}> Admin</span>
    </div>
    <div class="row" style="margin-top:6px"><span class="chk"><input type="checkbox" id="m_active" ${u.active?'checked':''}> Kích hoạt</span></div>
    <label style="margin-top:14px">🎯 Giao quyền theo từng chỉ số</label>
    <div style="font-size:12.5px;color:#7a8aa0;margin:2px 0 4px;line-height:1.5">⚠️ Nếu tick <b>bất kỳ</b> chỉ số nào bên dưới, tài khoản này sẽ <b>chỉ</b> được thao tác đúng các chỉ số đó — quyền chung Nhập/Sửa ở trên sẽ bị bỏ qua. Muốn cho phép <b>toàn bộ</b> chỉ số thì để trống bảng này và dùng quyền chung.</div>
    ${u.deptId&&(KPIS||[]).some(k=>k.deptId===u.deptId)?`<div class="row" style="margin:4px 0"><button type="button" class="btn sm" id="m_grantDept" style="background:#2d9cdb">⚡ Giao nhanh tất cả chỉ số của phòng "${(DEPTS.find(d=>d.id===u.deptId)||{}).name||''}"</button></div>`:''}
    <div style="max-height:220px;overflow:auto;border:1px solid #e5ebf2;border-radius:8px;padding:6px;margin-top:4px">
      <table style="font-size:13px"><thead><tr><th style="text-align:left">Chỉ số</th><th style="width:52px">Nhập</th><th style="width:52px">Sửa</th><th style="width:52px">Xoá</th></tr></thead><tbody>
      ${(function(){
        const groups={}; const noDept=[];
        (KPIS||[]).forEach(k=>{ if(k.deptId){ (groups[k.deptId]=groups[k.deptId]||[]).push(k); } else noDept.push(k); });
        const rowFor=k=>{ const g=(u.kpiGrants&&u.kpiGrants[k.id])||{}; return `<tr><td style="text-align:left">${k.star?'⭐ ':''}${k.name}</td>
          <td style="text-align:center"><input type="checkbox" class="mg_input" data-k="${k.id}" data-dept="${k.deptId||''}" ${g.input?'checked':''}></td>
          <td style="text-align:center"><input type="checkbox" class="mg_edit" data-k="${k.id}" data-dept="${k.deptId||''}" ${g.edit?'checked':''}></td>
          <td style="text-align:center"><input type="checkbox" class="mg_del" data-k="${k.id}" data-dept="${k.deptId||''}" ${g.del?'checked':''}></td></tr>`; };
        let out='';
        DEPTS.forEach(d=>{ if(groups[d.id]){ out+=`<tr style="background:#eef4fb"><td colspan="4" style="text-align:left;font-weight:700;padding:4px 6px">🏢 ${d.name}</td></tr>`; out+=groups[d.id].map(rowFor).join(''); } });
        if(noDept.length){ out+=`<tr style="background:#f5f5f5"><td colspan="4" style="text-align:left;font-weight:700;padding:4px 6px;color:#7a8aa0">— Chưa gán phòng —</td></tr>`; out+=noDept.map(rowFor).join(''); }
        return out;
      })()}
      </tbody></table>
    </div>
    <div class="row" style="margin-top:18px;justify-content:flex-end">
      ${id?'<button class="btn sm" id="m_del" style="background:#c0392b">Xoá</button>':''}
      <button class="btn sm" id="m_cancel" style="background:#9fb2c4">Huỷ</button>
      <button class="btn sm" id="m_save">Lưu</button>
    </div></div>`;
  document.body.appendChild(bg);
  bg.querySelector('#m_cancel').onclick=()=>bg.remove();
  const gd=bg.querySelector('#m_grantDept');
  if(gd) gd.onclick=()=>{ const dep=u.deptId;
    bg.querySelectorAll('.mg_input,.mg_edit,.mg_del').forEach(c=>{ if(c.dataset.dept===dep) c.checked=true; });
    toast('Đã tick tất cả chỉ số của phòng — bấm Lưu để áp dụng'); };
  if(id) bg.querySelector('#m_del').onclick=async()=>{ if(confirm('Xoá tài khoản này?')){ await api('/api/users',{method:'DELETE',body:JSON.stringify({id})}); bg.remove(); renderAdmin(); toast('Đã xoá'); } };
  bg.querySelector('#m_save').onclick=async()=>{
    const grants={};
    bg.querySelectorAll('.mg_input').forEach(c=>{ if(c.checked){ grants[c.dataset.k]=grants[c.dataset.k]||{}; grants[c.dataset.k].input=true; } });
    bg.querySelectorAll('.mg_edit').forEach(c=>{ if(c.checked){ grants[c.dataset.k]=grants[c.dataset.k]||{}; grants[c.dataset.k].edit=true; } });
    bg.querySelectorAll('.mg_del').forEach(c=>{ if(c.checked){ grants[c.dataset.k]=grants[c.dataset.k]||{}; grants[c.dataset.k].del=true; } });
    const body={ id:id||undefined, username:$('#m_u').value.trim(), name:$('#m_n').value.trim(), role:$('#m_r').value,
      scope:$('#m_s').value.trim(), deptId:$('#m_dept').value, password:$('#m_p').value||undefined, active:$('#m_active').checked, kpiGrants:grants,
      perms:{view:$('#m_view').checked,input:$('#m_input').checked,edit:$('#m_edit').checked,admin:$('#m_admin').checked} };
    if(!body.username){ toast('Nhập username',false); return; }
    try{ await api('/api/users',{method:'POST',body:JSON.stringify(body)}); bg.remove(); renderAdmin(); toast('Đã lưu tài khoản'); }
    catch(e){ toast(e.message,false); }
  };
}

// ---------- auto-login if session ----------
api('/api/me').then(d=>{ ME=d.user; boot(); }).catch(()=>{});
