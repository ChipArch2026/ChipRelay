'use strict';
// The TLS peer must be a configured enterprise gateway or an enrolled worker.
// Identity headers never enter the loopback authentication path.
const fs=require('node:fs'),crypto=require('node:crypto'),https=require('node:https');
function configure(cfg,db,allowed){
 const origin=new URL(cfg.origin);
 if(origin.protocol!=='https:'||origin.origin!==cfg.origin||origin.username||origin.password)throw Error('企业入口必须是 HTTPS origin');
 const gateway=new Set(cfg.gateways);
 const nodes=new Map(Object.entries(cfg.workers)),ids=new Map(Object.entries(cfg.people));
 const valid=/^[0-9A-F]{64}$/;
 if(!gateway.size||[...gateway,...nodes.keys()].some(k=>!valid.test(k))||[...nodes.keys()].some(k=>gateway.has(k)))throw Error('网关与执行节点必须分别登记证书 SHA-256');
 if(!ids.size||[...ids].some(([id,name])=>!/^[A-Za-z0-9_.@:-]{1,192}$/.test(id)||!/^[\p{L}\p{N}_.-]{1,32}$/u.test(name))||new Set(ids.values()).size!==ids.size)throw Error('企业标识映射无效或重复');
 if(new Set([...nodes.values()].map(n=>n.name)).size!==nodes.size||!nodes.size||[...nodes.values()].some(n=>!/^[-a-zA-Z0-9_]{1,40}$/.test(n.name)||!Array.isArray(n.projects)||!n.projects.every(p=>/^[\w-]{1,48}$/.test(p))))throw Error('请限定节点的项目范围');
 if(!cfg.issuer||typeof cfg.issuer!=='string')throw Error('缺少企业身份来源');
 const tls={key:fs.readFileSync(cfg.key),cert:fs.readFileSync(cfg.cert),ca:fs.readFileSync(cfg.ca),requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.3'};
 db.exec('BEGIN IMMEDIATE');
 try{
  db.exec('CREATE TABLE IF NOT EXISTS federated(issuer TEXT,subject TEXT,name TEXT UNIQUE NOT NULL,PRIMARY KEY(issuer,subject))');
  for(const [sub,name] of ids){
   const mapped=db.prepare('SELECT name FROM federated WHERE issuer=? AND subject=?').get(cfg.issuer,sub);
   if(mapped){if(mapped.name!==name)throw Error('关联账号发生变化');continue}
   if(db.prepare('SELECT 1 FROM users WHERE name=?').get(name))throw Error('现有账号不可自动接管，请使用新的企业账号名');
   db.prepare("INSERT INTO users VALUES (?,NULL,NULL,0)").run(name);
   db.prepare('INSERT INTO federated VALUES(?,?,?)').run(cfg.issuer,sub,name)
  }
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
 function peer(req){
  const fingerprint=req.socket.getPeerCertificate().fingerprint256?.replaceAll(':','');
  allowed(req.socket.authorized&&req.headers.host===origin.host);
  if(req.url==='/worker'){
   allowed(nodes.has(fingerprint)&&!req.headers.origin);return {node:nodes.get(fingerprint)}
  }
  allowed(gateway.has(fingerprint)&&(!req.headers.origin||req.headers.origin===origin.origin));
  const sub=req.headers['x-relay-subject'];
  allowed(req.headers['x-relay-issuer']===cfg.issuer&&ids.has(sub),'请从已授权的企业入口访问');
  return {user:{name:ids.get(sub),admin:false,expires:Infinity}}
 }
 return {peer,create:fn=>https.createServer(tls,fn),origin:origin.origin}
}
module.exports={configure}
