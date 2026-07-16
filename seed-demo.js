// Seed dữ liệu demo cho dashboard có xu hướng đẹp
const http = require('http');
function req(method, path, body, cookie) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const r = http.request({ host:'localhost', port:3000, path, method,
      headers:{ 'Content-Type':'application/json', 'Content-Length':Buffer.byteLength(data), ...(cookie?{Cookie:cookie}:{}) } },
      res => { let s=''; res.on('data',d=>s+=d); res.on('end',()=>resolve({status:res.statusCode, body:s, setCookie:res.headers['set-cookie']})); });
    r.on('error',reject); r.write(data); r.end();
  });
}
(async () => {
  const login = await req('POST','/api/login',{username:'admin',password:'admin123'});
  const cookie = (login.setCookie[0]||'').split(';')[0];
  const kpis = { fpy:[94,95,96,97], kiemnghiem:[96,97,98,98], thuhoi:[1,0,0,0], pif:[98,99,100,100], oee:[62,68,72,74], kehoach:[88,91,94,96],
                 phepham:[2.1,1.8,1.2,0.9], nangsuat:[120,124,128,130], loinguoi:[25,20,15,12], capa:[85,88,92,95], haohut:[3.2,2.8,2.1,1.7], otif:[92,94,95,96] };
  const weeks = ['2026-W25','2026-W26','2026-W27','2026-W28'];
  let n=0;
  for (const [k,arr] of Object.entries(kpis)) {
    for (let i=0;i<arr.length;i++) {
      await req('POST','/api/values',{kpiId:k, period:weeks[i], value:arr[i], dept:'SX'}, cookie); n++;
    }
  }
  const vals = await req('GET','/api/values',null,cookie);
  console.log('Seeded', n, 'giá trị. Tổng trong DB:', JSON.parse(vals.body).values.length);
})();
