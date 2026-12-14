import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {localDatabase} from '../scripts/local-db.mjs';
import worker from '../dist/server/index.js';
test('Flujo integrado de piso: pedido, asignación, tiempos, registros, validación y permisos',async()=>{
 const DB=localDatabase(),accounts={cliente:'c',planeamiento:'p',operario:'o',supervisor:'s'},env={DB,DEMO_AUTH:JSON.stringify({accounts,key:randomBytes(32).toString('base64url')})};
 async function login(user){const r=await worker.fetch(new Request('https://demo/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,password:accounts[user]})}),env);assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];return async(path,body,status=200)=>{const r=await worker.fetch(new Request('https://demo'+path,{method:body?'POST':'GET',headers:{cookie,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;};}
 try{
 const c=await login('cliente'),p=await login('planeamiento'),s=await login('supervisor'),o=await login('operario');
 await c('/api/floor',undefined,403);
 await c('/api/commercial/solicitar',{company:'Demo',contact:'Demo',ruc:'20000000000',dni:'00000000',items:[{product:'liso',size:'M',color:'Natural',quantity:20}]},201);
 let r=(await p('/api/commercial')).records[0];await p('/api/commercial/'+r.id+'/aceptar',{version:r.version});
 await p('/api/floor/release',{id:r.id});await o('/api/floor/assign',{},404);
 await s('/api/floor/assign',{commercial_id:r.id,operator:'operario',product:'Polo algodón liso',operation:'Tintorería de tela',lot:'DEMO-2',machine:'TIN-02',target:10,unit:'kg',priority:'Alta',deadline:'2026-12-31'},201);
 let w=(await o('/api/floor')).orders[0];assert.equal(w.commercial_id,r.id);
 await o('/api/floor/state',{id:w.id,version:w.version,action:'iniciar'});w=(await o('/api/floor')).orders[0];assert.equal(w.status,'En proceso');
 await o('/api/floor/state',{id:w.id,version:w.version,action:'pausar',reason:'Cambio de lote'});w=(await o('/api/floor')).orders[0];assert.equal(w.status,'Pausada');
 await o('/api/floor/state',{id:w.id,version:w.version,action:'reanudar'});w=(await o('/api/floor')).orders[0];
 const record={id:w.id,kind:'produccion',key:randomUUID(),quantity:12,defective:2};await o('/api/floor/record',record,201);await o('/api/floor/record',record);
 let data=await o('/api/floor');w=data.orders[0];assert.equal(w.produced,12);assert.equal(w.defective,2);
 await o('/api/floor/record',{id:w.id,kind:'calidad',key:randomUUID(),quantity:10,defective:0,category:'Diferencia de tono'},201);
 await o('/api/floor/record',{id:w.id,kind:'merma',key:randomUUID(),quantity:1,material:'Tela',unit:'kg',consumed:12},201);
 await o('/api/floor/record',{id:w.id,kind:'materiales',key:randomUUID(),quantity:2,material:'Tela',unit:'kg'},201);
 const m=(await s('/api/floor')).records.find(x=>x.kind==='materiales');await s('/api/floor/support',{id:m.id,status:'En revisión'});
 await o('/api/floor/attendance',{action:'in'});await o('/api/floor/attendance',{action:'in'},409);await o('/api/floor/attendance',{action:'out'});
 await o('/api/floor/record',{id:w.id,kind:'maquinaria',key:randomUUID(),priority:'Urgente',stopped:true,note:'Falla ficticia de equipo'},201);
 w=(await o('/api/floor')).orders[0];assert.equal(w.status,'Bloqueada');await s('/api/floor/state',{id:w.id,version:w.version,action:'liberar',reason:'Intento previo'},409);
 const incident=(await s('/api/floor')).records.find(r=>r.kind==='maquinaria').incident_code;
 const patch=async(path,body)=>{const session=await worker.fetch(new Request('https://demo/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:'supervisor',password:accounts.supervisor})}),env);const response=await worker.fetch(new Request('https://demo'+path,{method:'PATCH',headers:{'content-type':'application/json',cookie:session.headers.get('set-cookie').split(';')[0]},body:JSON.stringify(body)}),env);assert.equal(response.status,200,await response.text());};
 await patch('/api/incidents/'+incident,{version:1,status:'En revisión'});await patch('/api/incidents/'+incident,{version:2,status:'Cerrada',note:'Revisión de demostración documentada'});
 await s('/api/floor/state',{id:w.id,version:w.version,action:'liberar',reason:'Autorización de demostración'});w=(await o('/api/floor')).orders[0];await o('/api/floor/state',{id:w.id,version:w.version,action:'reanudar'});w=(await o('/api/floor')).orders[0];
 await o('/api/floor/state',{id:w.id,version:w.version,action:'finalizar'});w=(await o('/api/floor')).orders[0];await o('/api/floor/state',{id:w.id,version:w.version,action:'validar'},409);
 const quality=(await s('/api/floor')).records.find(r=>r.kind==='calidad');await s('/api/floor/review-quality',{id:quality.id,status:'Validado',note:'Autocontrol revisado'});await s('/api/floor/state',{id:w.id,version:w.version,action:'validar'});assert.equal((await p('/api/floor')).orders[0].status,'Validada');
 data=await o('/api/floor');assert.ok(data.events.length>5);assert.ok(data.sheets.length);await o('/api/floor/read',{});assert.ok((await o('/api/floor')).events.every(e=>e.read_at));
 }finally{DB.close();}
});
