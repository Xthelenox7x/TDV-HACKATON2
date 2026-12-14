import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {localDatabase} from '../scripts/local-db.mjs';
import worker from '../dist/server/index.js';
test('Catálogo, variantes, cotización, descuentos, aprobación y consultas por rol',async()=>{
 const DB=localDatabase(),accounts={cliente:'c',planeamiento:'p',operario:'o',supervisor:'s'},env={DB,DEMO_AUTH:JSON.stringify({accounts,key:randomBytes(32).toString('base64url')})};
 async function login(user){const r=await worker.fetch(new Request('https://demo/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,password:accounts[user]})}),env);assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];return async(path,body,status=200,pdf=false)=>{const r=await worker.fetch(new Request('https://demo'+path,{method:body?'POST':'GET',headers:{cookie,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);const data=pdf?await r.text():await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;};}
 try{
 const c=await login('cliente'),p=await login('planeamiento'),o=await login('operario'),s=await login('supervisor');
 const cat=await c('/api/catalog');assert.ok(cat.models.length>=20);assert.ok(cat.models.some(m=>m.category==='Pantalones'));
 const model=(id,variants)=>{const m=cat.models.find(m=>m.id===id);return {product:id,material:'algodon',attributes:Object.fromEntries(Object.entries(m.attributes).map(([k,v])=>[k,v[0]])),finishes:[],variants};};
 const configs=[model('liso',[{color:'Blanco',size:'M',quantity:50},{color:'Negro',size:'L',quantity:50}]),model('pantalon-chino',[{color:'Azul',size:'32',quantity:50}])];
 const logistics={country:'Perú',currency:'PEN',contactEmail:'demo@example.com',phone:'999000000',billing:'Demo',delivery:'Demo',requiredDate:'2026-12-31',dispatch:'Envío',packaging:'Estándar'};
 let q=await c('/api/catalog/preview',{configs,logistics});assert.equal(q.items.length,3);assert.equal(q.configuration.pricing.tax,Math.round(q.configuration.pricing.taxable*.18));assert.equal(q.items[0].discount,5);assert.equal(q.items[2].discount,2);
 const request={configs,logistics,key:randomUUID(),company:'Empresa demo',contact:'Persona demo',ruc:'20000000000',dni:'00000000'};
 const created=await c('/api/commercial/solicitar',request,201);
 const dupe=await c('/api/commercial/solicitar',request);assert.equal(dupe.id,created.id);
 let r=(await p('/api/commercial')).records[0];assert.equal(r.status,'En revisión comercial');assert.equal(r.invoice,null);
 await c('/api/commercial/'+r.id+'/aceptar',{version:r.version},409);
 await p('/api/commercial/'+r.id+'/cotizar',{version:r.version});
 r=(await c('/api/commercial')).records[0];assert.equal(r.status,'Cotización emitida');assert.ok(r.documents.length);
 assert.ok((await c('/api/commercial/quotes/'+r.documents[0].id,undefined,200,true)).startsWith('%PDF-1.4'));
 const before=r.total;await p('/api/catalog/prices',{product:'liso',price:9900});assert.equal((await c('/api/commercial')).records[0].total,before);
 await c('/api/commercial/'+r.id+'/aceptar',{version:r.version});r=(await c('/api/commercial')).records[0];assert.equal(r.status,'Aceptado');assert.equal(r.invoice,'F001-001');assert.equal(r.total,before);
 await p('/api/floor/release',{id:r.id});assert.equal((await s('/api/floor')).accepted[0].id,r.id);
 await o('/api/catalog',undefined,403);await o('/api/commercial',undefined,403);const answer=await o('/api/query',{mode:'procedimientos',query:'¿Cuánto me falta para mi meta?'});assert.equal(answer.kind,'floor_answer');
 }finally{DB.close();}
});
