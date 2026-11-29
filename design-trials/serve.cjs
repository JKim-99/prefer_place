// usage: node design-trials/serve.cjs [theme-file-name-without-.css] [port]
// Serves public/ with a theme CSS injected; stubs /api/* with sample data (trial only).
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../public');
const theme=process.argv[2]||'d-mixed', port=+(process.argv[3]||8811);
const types={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json'};
const cats=['restaurant','cafe','stay','shopping','beauty','medical','culture','education','other'];
const names=['한식당','카페','게스트하우스','편집숍','헤어숍','의원','전시관','학원','기타'];
const recs=cats.map((c,i)=>({place_id:'s'+i,name:'샘플 '+names[i],address:'충남 천안시 동남구 샘플로 '+(10+i),category:c,category_name:names[i],longitude:127.1+0.03*(i%3)+0.015*i,latitude:36.78+0.02*Math.floor(i/3)+0.008*i,visit_status:'again',tags:'샘플'}));
http.createServer((q,r)=>{
  let p=decodeURIComponent(q.url.split('?')[0]); if(p==='/')p='/index.html';
  if(p==='/__font.woff2'){r.writeHead(200,{'content-type':'font/woff2'});return r.end(fs.readFileSync(path.join(__dirname,'PretendardVariable.woff2')));}
  if(p==='/__trial.js'){r.writeHead(200,{'content-type':'text/javascript'});return r.end(fs.readFileSync(path.join(__dirname,'trial.js')));}
  if(p==='/__theme.css'){r.writeHead(200,{'content-type':'text/css'});return r.end(fs.readFileSync(path.join(__dirname,theme+'.css')));}
  if(p==='/api/places/records'){r.writeHead(200,{'content-type':'application/json'});return r.end(JSON.stringify({records:recs,hasMore:false}));}
  if(p.startsWith('/api/')){r.writeHead(200,{'content-type':'application/json'});return r.end('{}');}
  const f=path.join(root,p); if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('404');}
  let b=fs.readFileSync(f); if(p.endsWith('.html'))b=Buffer.from(b.toString().replace('</head>','<link rel="stylesheet" href="/__theme.css"><script src="/__trial.js" defer></script></head>'));
  r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});r.end(b);
}).listen(port,()=>console.log(theme,'http://localhost:'+port));
