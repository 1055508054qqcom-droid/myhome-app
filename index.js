const http = require('http');
const { WebSocketServer, createWebSocketStream } = require('ws');
const net = require('net');
const UUID = process.env.UUID || '9453b420-18e9-4a9f-9c0c-0a1bed61b1ff';
const WSPATH = process.env.WSPATH || UUID.slice(0, 8);
const SUB_PATH = process.env.SUB_PATH || 'sub';
const PORT = process.env.PORT || 7860;
const DOMAIN = process.env.DOMAIN || '';
function uuidToBytes(u){return u.replace(/-/g,'').match(/../g).map(h=>parseInt(h,16));}
const UUID_BYTES = uuidToBytes(UUID);
const server = http.createServer((req,res)=>{
  const host = DOMAIN || req.headers.host;
  if (req.url === '/healthz') { res.writeHead(200,{'Content-Type':'text/plain'}); res.end('ok'); return; }
  if (req.url === '/'+SUB_PATH) {
    const link = `vless://${UUID}@${host}:443?encryption=none&security=tls&sni=${host}&fp=chrome&type=ws&host=${host}&path=%2F${WSPATH}#MyNode`;
    res.writeHead(200,{'Content-Type':'text/plain'});
    res.end(Buffer.from(link).toString('base64'));
    return;
  }
  res.writeHead(200,{'Content-Type':'text/html'});
  res.end('<html><head><title>Welcome</title></head><body><h1>Welcome to nginx!</h1></body></html>');
});
const wss = new WebSocketServer({ server });
wss.on('connection', (ws, req)=>{
  if (!req.url.startsWith('/'+WSPATH)) { ws.close(); return; }
  ws.once('message', (msg)=>{
    try {
      const buf = Buffer.from(msg);
      if (buf.length < 18) return ws.close();
      const version = buf[0];
      for (let i=0;i<16;i++) if (buf[1+i]!==UUID_BYTES[i]) return ws.close();
      let off = 17;
      const optLen = buf[off]; off += 1 + optLen;
      const cmd = buf[off]; off += 1;
      if (cmd !== 1) return ws.close();
      const port = buf.readUInt16BE(off); off += 2;
      const atyp = buf[off]; off += 1;
      let host;
      if (atyp===1){ host=[buf[off],buf[off+1],buf[off+2],buf[off+3]].join('.'); off+=4; }
      else if (atyp===2){ const len=buf[off]; off+=1; host=buf.slice(off,off+len).toString(); off+=len; }
      else if (atyp===3){ const parts=[]; for(let i=0;i<8;i++){parts.push(buf.readUInt16BE(off).toString(16)); off+=2;} host=parts.join(':'); }
      else return ws.close();
      ws.send(Buffer.from([version,0]));
      const target = net.connect(port, host, ()=>{
        const rest = buf.slice(off);
        if (rest.length) target.write(rest);
        const stream = createWebSocketStream(ws);
        stream.pipe(target); target.pipe(stream);
      });
      target.on('error', ()=>{ try{ws.close();}catch(e){} });
    } catch(e){ try{ws.close();}catch(_){} }
  });
});
server.listen(PORT, ()=>console.log('listening', PORT));
