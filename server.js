// KPI Nhà máy Mỹ phẩm — Web app (zero-dependency, Node core only)
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const url = require('url');

const ROOT = __dirname;
const DB_FILE = path.join(ROOT, 'data', 'db.json');
const KPI_SEED = require('./data/kpi-seed.js');
const PORT = process.env.PORT || 3000;

// ---------- tiny JSON store ----------
// ---------- Storage: Postgres (khi có DATABASE_URL) hoặc file JSON (local) ----------
const USE_PG = !!process.env.DATABASE_URL;
let pgPool = null;
if (USE_PG) {
  const { Pool } = require('pg');
  pgPool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
}
// Khởi tạo bảng lưu blob (chỉ 1 dòng chứa toàn bộ DB dạng JSON)
async function pgInit() {
  await pgPool.query('CREATE TABLE IF NOT EXISTS kpi_store (id INT PRIMARY KEY, data JSONB NOT NULL)');
}
async function loadDBAsync() {
  if (USE_PG) {
    const r = await pgPool.query('SELECT data FROM kpi_store WHERE id=1');
    return r.rows.length ? r.rows[0].data : null;
  }
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { return null; }
}
// Ghi bền: local ghi file ngay; PG ghi async có gộp (debounce) để tránh spam khi lưu liên tục
let pgWriteTimer = null, pgWritePending = false;
function saveDB(db) {
  if (USE_PG) {
    pgWritePending = true;
    if (!pgWriteTimer) {
      pgWriteTimer = setTimeout(async () => {
        pgWriteTimer = null;
        if (!pgWritePending) return;
        pgWritePending = false;
        try {
          await pgPool.query(
            'INSERT INTO kpi_store (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data=$1',
            [JSON.stringify(db)]
          );
        } catch (e) { console.error('PG save error:', e.message); }
      }, 300);
    }
    return;
  }
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
function hashPw(pw, salt) {
  salt = salt || crypto.randomBytes(8).toString('hex');
  const h = crypto.scryptSync(pw, salt, 32).toString('hex');
  return salt + ':' + h;
}
function checkPw(pw, stored) {
  const [salt, h] = stored.split(':');
  return crypto.scryptSync(pw, salt, 32).toString('hex') === h;
}

// ---------- seed on first run ----------
function seedDB() {
  const db = {
    users: [],
    kpis: KPI_SEED,
    values: [], // {kpiId, period, value, dept, byUser, ts}
    sessions: {}
  };
  // demo accounts: perms = {view, input, edit, admin}, scope = phòng ban / '*'
  const demo = [
    ['admin',   'admin123',   'Quản trị hệ thống', 'Admin',      '*',      {view:true, input:true, edit:true, admin:true}],
    ['bgd',     'bgd123',     'Ban Giám đốc',      'BGĐ',        '*',      {view:true, input:false, edit:false, admin:false}],
    ['tp.qa',   'tp123',      'Trưởng phòng QA',   'Trưởng phòng','QA',     {view:true, input:true, edit:true, admin:false}],
    ['to.sx',   'to123',      'Tổ trưởng SX',      'Tổ trưởng',  'SX',      {view:true, input:true, edit:false, admin:false}],
    ['nv.sx',   'nv123',      'Nhân viên SX',      'Nhân viên',  'SX',      {view:true, input:true, edit:false, admin:false}],
  ];
  demo.forEach(([u,p,name,role,scope,perms]) => {
    db.users.push({ id: crypto.randomUUID(), username:u, pw:hashPw(p), name, role, scope, perms, active:true });
  });
  saveDB(db);
  return db;
}
let DB = null; // sẽ được nạp trong initDB() trước khi server listen

// migration
function migrate(){
  let changed=false;
  DB.kpis.forEach(k=>{
    if(!k.inputFreq){
      k.inputFreq = /Tuần/.test(k.freq||'') ? 'week' : (/Tháng/.test(k.freq||'') ? 'month' : 'week');
      changed=true;
    }
    // KPI đơn vị % => là tỷ lệ (tính từ đo lường / tổng)
    if(k.isRatio===undefined){ k.isRatio = (k.unit==='%'); changed=true; }
  });
  // tôn chỉ (pillars) do admin quản lý
  if(!DB.pillars){
    DB.pillars = [
      {id:1, name:'Sản phẩm Chất lượng', icon:'🧪', color:'#27ae60'},
      {id:2, name:'An toàn Pháp lý', icon:'⚖️', color:'#e07b28'},
      {id:3, name:'Hoạt động Hiệu quả', icon:'⚙️', color:'#2d9cdb'},
    ];
    changed=true;
  }
  // danh sách Phòng/Tổ do admin quản lý
  if(!DB.depts){
    DB.depts = [
      {id:'sx', name:'Phòng Sản xuất'},
      {id:'qa', name:'Phòng QA/QC'},
      {id:'to-tron', name:'Tổ Pha trộn'},
      {id:'to-chietrot', name:'Tổ Chiết rót'},
      {id:'to-donggoi', name:'Tổ Đóng gói'},
    ];
    changed=true;
  }
  if(changed) saveDB(DB);
}

// ---------- helpers ----------
function send(res, code, data, headers) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(code, Object.assign({ 'Content-Type': typeof data === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8' }, headers||{}));
  res.end(body);
}
function parseBody(req) {
  return new Promise(resolve => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => { try { resolve(JSON.parse(b||'{}')); } catch { resolve({}); } });
  });
}
function getToken(req) {
  const c = req.headers.cookie || '';
  const m = c.match(/token=([^;]+)/);
  return m ? m[1] : null;
}
function currentUser(req) {
  const t = getToken(req);
  if (!t || !DB.sessions[t]) return null;
  return DB.users.find(u => u.id === DB.sessions[t]) || null;
}
// Kiểm tra quyền trên MỘT chỉ số cụ thể. act = 'input' | 'edit' | 'del'
// Ưu tiên: admin > quyền toàn cục (perms) > quyền được giao riêng (kpiGrants)
function canKpi(u, kpiId, act) {
  if (!u) return false;
  if (u.perms && u.perms.admin) return true;
  // Nếu đã được giao quyền riêng theo từng chỉ số (kpiGrants có ít nhất 1 mục)
  // thì CHỈ áp theo kpiGrants — bỏ qua quyền chung, tránh việc quyền chung
  // vô tình cho phép thao tác trên mọi chỉ số.
  const hasGrants = u.kpiGrants && Object.keys(u.kpiGrants).length > 0;
  if (hasGrants) {
    const g = u.kpiGrants[kpiId];
    return !!(g && g[act]);
  }
  // Không giao riêng → dùng quyền chung: input/edit áp cho mọi KPI; 'del' = có perms.edit
  if (act === 'input' && u.perms && u.perms.input) return true;
  if (act === 'edit'  && u.perms && u.perms.edit)  return true;
  if (act === 'del'   && u.perms && u.perms.edit)  return true;
  return false;
}

// ---------- static files ----------
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml' };
function serveStatic(res, p) {
  const fp = path.join(ROOT, 'public', p);
  if (!fp.startsWith(path.join(ROOT,'public'))) return send(res,403,'forbidden');
  fs.readFile(fp, (e, data) => {
    if (e) return send(res, 404, 'Not found');
    send(res, 200, data.toString(), { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  });
}

// ---------- API ----------
async function api(req, res, pathname) {
  const me = currentUser(req);

  if (pathname === '/api/login' && req.method === 'POST') {
    const { username, password, remember } = await parseBody(req);
    const u = DB.users.find(x => x.username === username && x.active);
    if (!u || !checkPw(password, u.pw)) return send(res, 401, { error: 'Sai tài khoản hoặc mật khẩu' });
    const token = crypto.randomBytes(24).toString('hex');
    DB.sessions[token] = u.id; saveDB(DB);
    // remember=true → cookie sống 30 ngày; ngược lại → cookie phiên (mất khi đóng trình duyệt)
    const maxAge = remember === false ? '' : '; Max-Age=2592000';
    return send(res, 200, { ok:true, user: publicUser(u) }, { 'Set-Cookie': `token=${token}; HttpOnly; Path=/; SameSite=Lax${maxAge}` });
  }

  if (pathname === '/api/logout' && req.method === 'POST') {
    const t = getToken(req); if (t) { delete DB.sessions[t]; saveDB(DB); }
    return send(res, 200, { ok:true }, { 'Set-Cookie': 'token=; Path=/; Max-Age=0' });
  }

  if (pathname === '/api/me') {
    if (!me) return send(res, 401, { error: 'chưa đăng nhập' });
    return send(res, 200, { user: publicUser(me) });
  }

  if (!me) return send(res, 401, { error: 'chưa đăng nhập' });

  if (pathname === '/api/kpis') {
    return send(res, 200, { kpis: DB.kpis, pillars: DB.pillars });
  }

  // admin: đổi tần suất nhập của 1 KPI
  if (pathname === '/api/kpi-freq' && req.method === 'POST') {
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    const { kpiId, inputFreq } = await parseBody(req);
    if (!['week','month','year'].includes(inputFreq)) return send(res, 400, { error: 'tần suất không hợp lệ' });
    const k = DB.kpis.find(x => x.id === kpiId);
    if (!k) return send(res, 404, { error: 'không thấy KPI' });
    k.inputFreq = inputFreq;
    saveDB(DB);
    return send(res, 200, { ok: true });
  }

  // admin: sửa cấu hình 1 KPI (chỉ tiêu, loại tỷ lệ)
  if (pathname === '/api/kpi-config' && req.method === 'POST') {
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    const b = await parseBody(req);
    const k = DB.kpis.find(x => x.id === b.kpiId);
    if (!k) return send(res, 404, { error: 'không thấy KPI' });
    if (b.target !== undefined) k.target = b.target;
    if (b.red !== undefined && b.red !== '') k.red = Number(b.red);
    if (b.redOp !== undefined) k.redOp = b.redOp;
    if (b.isRatio !== undefined) k.isRatio = !!b.isRatio;
    saveDB(DB);
    return send(res, 200, { ok: true });
  }

  // Tôn chỉ (pillars) — mọi user xem, admin sửa
  if (pathname === '/api/pillars') {
    if (req.method === 'GET') return send(res, 200, { pillars: DB.pillars });
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    const b = await parseBody(req);
    if (req.method === 'POST') {
      if (b.id) { const p = DB.pillars.find(x=>x.id===b.id); if(p){ p.name=b.name??p.name; p.icon=b.icon??p.icon; p.color=b.color??p.color; } }
      else { const id = (DB.pillars.reduce((m,x)=>Math.max(m,x.id),0)||0)+1; DB.pillars.push({id, name:b.name||'Tôn chỉ mới', icon:b.icon||'📌', color:b.color||'#0f3460'}); }
      saveDB(DB); return send(res, 200, { ok:true });
    }
    if (req.method === 'DELETE') {
      if (DB.kpis.some(k=>k.pillar===b.id)) return send(res, 400, { error:'còn chỉ số thuộc tôn chỉ này — xoá/chuyển chỉ số trước' });
      DB.pillars = DB.pillars.filter(x=>x.id!==b.id); saveDB(DB); return send(res, 200, { ok:true });
    }
  }

  // CRUD chỉ số KPI — admin
  if (pathname === '/api/kpi' && req.method === 'POST') {
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    const b = await parseBody(req);
    if (b.id) { // sửa
      const k = DB.kpis.find(x=>x.id===b.id); if(!k) return send(res,404,{error:'không thấy'});
      ['name','unit','freq','target','owner','deptId'].forEach(f=>{ if(b[f]!==undefined) k[f]=b[f]; });
      if (b.pillar!==undefined) k.pillar=Number(b.pillar);
      if (b.star!==undefined) k.star=!!b.star;
      if (b.isRatio!==undefined) k.isRatio=!!b.isRatio;
      if (b.red!==undefined && b.red!=='') k.red=Number(b.red);
      if (b.redOp!==undefined) k.redOp=b.redOp;
      if (b.inputFreq!==undefined) k.inputFreq=b.inputFreq;
      saveDB(DB); return send(res,200,{ok:true});
    } else { // thêm
      let id = (b.name||'kpi').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'').slice(0,16) || 'kpi';
      if (DB.kpis.some(k=>k.id===id)) id += '-'+crypto.randomBytes(2).toString('hex');
      DB.kpis.push({ id, pillar:Number(b.pillar)||1, star:!!b.star, name:b.name||'Chỉ số mới',
        unit:b.unit||'%', freq:b.freq||'Tháng', target:b.target||'', redOp:b.redOp||'<', red:Number(b.red)||0,
        dir: (b.redOp==='>'?'down':'up'), owner:b.owner||'', isRatio: b.isRatio!==undefined?!!b.isRatio:(b.unit==='%'),
        inputFreq: b.inputFreq||'month', deptId: b.deptId||'' });
      saveDB(DB); return send(res,200,{ok:true, id});
    }
  }
  if (pathname === '/api/kpi' && req.method === 'DELETE') {
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    const b = await parseBody(req);
    DB.kpis = DB.kpis.filter(k=>k.id!==b.id);
    DB.values = DB.values.filter(v=>v.kpiId!==b.id);
    saveDB(DB); return send(res,200,{ok:true});
  }

  // Phòng/Tổ — mọi user xem, chỉ admin sửa
  if (pathname === '/api/depts') {
    if (req.method === 'GET') return send(res, 200, { depts: DB.depts });
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    const b = await parseBody(req);
    if (req.method === 'POST') {
      if (b.id) { const d = DB.depts.find(x=>x.id===b.id); if(d) d.name=b.name; }
      else { const id = (b.name||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,24)+'-'+crypto.randomBytes(2).toString('hex'); DB.depts.push({id, name:b.name}); }
      saveDB(DB); return send(res, 200, { ok:true });
    }
    if (req.method === 'DELETE') { DB.depts = DB.depts.filter(x=>x.id!==b.id); saveDB(DB); return send(res, 200, { ok:true }); }
  }

  if (pathname === '/api/values' && req.method === 'GET') {
    const q = url.parse(req.url, true).query;
    let vals = DB.values;
    if (!me.perms.admin && me.scope !== '*') {
      // vẫn cho xem toàn bộ nếu có quyền view rộng; ở prototype cho view all khi perms.view
    }
    if (q.period) vals = vals.filter(v => v.period === q.period);
    return send(res, 200, { values: vals });
  }

  if (pathname === '/api/values' && req.method === 'POST') {
    const b = await parseBody(req);
    const { kpiId, period, dept } = b;
    if (!kpiId || !period) return send(res, 400, { error: 'thiếu dữ liệu' });
    // Kiểm tra quyền theo TỪNG chỉ số: cần input HOẶC edit trên chính KPI này
    if (!canKpi(me, kpiId, 'input') && !canKpi(me, kpiId, 'edit'))
      return send(res, 403, { error: 'bạn không được giao quyền nhập chỉ số này' });
    const kpi = DB.kpis.find(x=>x.id===kpiId);
    let measured = b.measured!==undefined && b.measured!=='' ? Number(b.measured) : null;
    let total = b.total!==undefined && b.total!=='' ? Number(b.total) : null;
    let value;
    if (kpi && kpi.isRatio) {
      if (measured==null || total==null || total===0) return send(res, 400, { error: 'cần Số liệu đo lường và Tổng (>0)' });
      value = +(measured/total*100).toFixed(2);
    } else {
      value = b.value!==undefined && b.value!=='' ? Number(b.value) : null;
      if (value==null) return send(res, 400, { error: 'thiếu giá trị' });
    }
    const existing = DB.values.find(v => v.kpiId===kpiId && v.period===period && (v.dept||'')===(dept||''));
    if (existing) {
      // Sửa: cần quyền edit trên KPI này, HOẶC chính là người đã nhập
      if (!canKpi(me, kpiId, 'edit') && existing.byUser !== me.username)
        return send(res, 403, { error:'bạn không được giao quyền sửa chỉ số này' });
      existing.value=value; existing.measured=measured; existing.total=total; existing.byUser=me.username; existing.ts=Date.now();
    } else {
      DB.values.push({ kpiId, period, value, measured, total, dept: dept||me.scope, byUser: me.username, ts: Date.now() });
    }
    saveDB(DB);
    return send(res, 200, { ok:true, value });
  }

  // Xoá một giá trị đã nhập — cần quyền 'del' trên chỉ số đó
  if (pathname === '/api/values' && req.method === 'DELETE') {
    const b = await parseBody(req);
    const { kpiId, period, dept } = b;
    if (!kpiId || !period) return send(res, 400, { error: 'thiếu dữ liệu' });
    if (!canKpi(me, kpiId, 'del'))
      return send(res, 403, { error: 'bạn không được giao quyền xoá chỉ số này' });
    const before = DB.values.length;
    DB.values = DB.values.filter(v => !(v.kpiId===kpiId && v.period===period && (v.dept||'')===(dept||'')));
    saveDB(DB);
    return send(res, 200, { ok:true, removed: before - DB.values.length });
  }

  // Cộng dồn tuần→tháng→năm. Trả về map {kpiId: {period: {measured,total,value}}}
  if (pathname === '/api/rollup') {
    const weekToMonth = w => { // 2026-W28 -> ước lượng tháng theo tuần ISO
      const [y,wk] = w.split('-W').map(Number);
      const d = new Date(y,0,1 + (wk-1)*7);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    };
    const result = {};
    DB.kpis.forEach(k=>{
      const rows = DB.values.filter(v=>v.kpiId===k.id);
      const byPeriod = {};
      rows.forEach(v=>{ byPeriod[v.period] = byPeriod[v.period] || {measured:0,total:0,value:0,n:0,hasMT:false};
        const p=byPeriod[v.period];
        if(v.measured!=null){p.measured+=v.measured;p.hasMT=true;} if(v.total!=null){p.total+=v.total;}
        p.value+=v.value; p.n++; });
      // gộp tuần -> tháng
      const months={};
      rows.filter(v=>/-W/.test(v.period)).forEach(v=>{
        const m=weekToMonth(v.period); months[m]=months[m]||{measured:0,total:0,value:0,n:0,hasMT:false};
        if(v.measured!=null){months[m].measured+=v.measured;months[m].hasMT=true;} if(v.total!=null){months[m].total+=v.total;}
        months[m].value+=v.value; months[m].n++;
      });
      // gộp tháng -> năm
      const years={};
      Object.entries(months).forEach(([m,d])=>{ const y=m.split('-')[0]; years[y]=years[y]||{measured:0,total:0,value:0,n:0,hasMT:false};
        years[y].measured+=d.measured; years[y].total+=d.total; years[y].value+=d.value; years[y].n+=d.n; if(d.hasMT)years[y].hasMT=true; });
      const finalize=(o)=>{ const out={}; for(const[p,d]of Object.entries(o)){
        out[p] = k.isRatio ? {measured:d.measured, total:d.total, value: d.total?+(d.measured/d.total*100).toFixed(2):null}
                           : {measured:d.hasMT?d.measured:null, total:d.hasMT?d.total:null, value:+(d.value).toFixed(2)}; } return out; };
      result[k.id] = { direct: finalize(byPeriod), month: finalize(months), year: finalize(years) };
    });
    return send(res, 200, { rollup: result });
  }

  // ---- admin: user management ----
  if (pathname === '/api/users') {
    if (!me.perms.admin) return send(res, 403, { error:'chỉ admin' });
    if (req.method === 'GET') return send(res, 200, { users: DB.users.map(publicUser) });
    if (req.method === 'POST') {
      const b = await parseBody(req);
      if (b.id) { // update
        const u = DB.users.find(x=>x.id===b.id); if(!u) return send(res,404,{error:'không thấy'});
        u.name=b.name??u.name; u.role=b.role??u.role; u.scope=b.scope??u.scope;
        u.perms=b.perms??u.perms; u.active=b.active??u.active;
        if (b.deptId!==undefined) u.deptId=b.deptId;
        if (b.kpiGrants!==undefined) u.kpiGrants=b.kpiGrants;
        if (b.password) u.pw = hashPw(b.password);
        saveDB(DB); return send(res,200,{ok:true});
      } else { // create
        if (DB.users.find(x=>x.username===b.username)) return send(res,400,{error:'trùng username'});
        DB.users.push({ id:crypto.randomUUID(), username:b.username, pw:hashPw(b.password||'123456'),
          name:b.name||b.username, role:b.role||'Nhân viên', scope:b.scope||'SX', deptId:b.deptId||'',
          perms:b.perms||{view:true,input:true,edit:false,admin:false}, kpiGrants:b.kpiGrants||{}, active:true });
        saveDB(DB); return send(res,200,{ok:true});
      }
    }
    if (req.method === 'DELETE') {
      const b = await parseBody(req);
      DB.users = DB.users.filter(x=>x.id!==b.id); saveDB(DB); return send(res,200,{ok:true});
    }
  }

  // Tạo hàng loạt 200 tài khoản SA001-SA200 / songan001-songan200
  if (pathname === '/api/bulk-sa' && req.method === 'POST') {
    if (!me.perms.admin) return send(res, 403, { error: 'chỉ admin' });
    let created=0, skipped=0;
    for (let i=1;i<=200;i++){
      const num = String(i).padStart(3,'0');
      const username = 'SA'+num;
      if (DB.users.find(x=>x.username===username)) { skipped++; continue; }
      DB.users.push({ id:crypto.randomUUID(), username, pw:hashPw('songan'+num),
        name:'Nhân viên '+username, role:'Nhân viên', scope:'sx',
        perms:{view:true,input:true,edit:false,admin:false}, active:true });
      created++;
    }
    saveDB(DB);
    return send(res, 200, { ok:true, created, skipped, total: DB.users.length });
  }

  return send(res, 404, { error: 'không tìm thấy API' });
}

function publicUser(u) {
  return { id:u.id, username:u.username, name:u.name, role:u.role, scope:u.scope, deptId:u.deptId||'', perms:u.perms, active:u.active, kpiGrants:u.kpiGrants||{} };
}

// ---------- router ----------
const server = http.createServer(async (req, res) => {
  const pathname = url.parse(req.url).pathname;
  try {
    if (pathname.startsWith('/api/')) return await api(req, res, pathname);
    if (pathname === '/' ) return serveStatic(res, 'index.html');
    return serveStatic(res, pathname.replace(/^\//,''));
  } catch (e) {
    console.error(e); send(res, 500, { error: String(e) });
  }
});
// ---------- Khởi động: nạp DB (Postgres hoặc file) rồi mới listen ----------
async function initAndListen() {
  if (USE_PG) { await pgInit(); }
  DB = await loadDBAsync();
  if (!DB) DB = seedDB();
  migrate();
  server.listen(PORT, () => console.log(`KPI app chạy tại http://localhost:${PORT} — storage: ${USE_PG ? 'Postgres' : 'file JSON'}`));
}
initAndListen().catch(e => { console.error('Không khởi động được:', e); process.exit(1); });
