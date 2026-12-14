import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {localDatabase} from '../scripts/local-db.mjs';
import worker from '../dist/server/index.js';
test('Perfiles internos crean incidencias; Cliente restringido y revisión por Supervisión',async()=>{
 const DB=localDatabase(),accounts={cliente:'c',planeamiento:'p',operario:'o',supervisor:'s'},env={DB,DEMO_AUTH:JSON.stringify({accounts,key:randomBytes(32).toString('base64url')})};
 async function login(user){const r=await worker.fetch(new Request('https://demo/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,password:accounts[user]})}),env);assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];return async(path,body,status=200,method=body?'POST':'GET')=>{const r=await worker.fetch(new Request('https://demo'+path,{method,headers:{cookie,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;};}
 try{
 const c=await login('cliente'),p=await login('planeamiento'),o=await login('operario'),s=await login('supervisor');
 const codes=[];
 for(const [api,category] of [[p,'Programación de producción'],[o,'Maquinaria'],[s,'Calidad']]){const created=await api('/api/incidents',{category,description:'Incidencia de demostración'},201);codes.push(created.code);assert.ok((await api('/api/incidents')).records.some(r=>r.code===created.code));}
 await c('/api/incidents',undefined,403);await c('/api/incidents',{category:'Facturación',description:'Reporte no autorizado'},403);await c('/api/incidents/'+codes[0],undefined,403);await o('/api/incidents/'+codes[0],undefined,404);assert.equal((await p('/api/incidents')).records.length,1);
 const all=await s('/api/incidents');assert.equal(all.records.length,3);await p('/api/incidents/'+codes[0],{version:1,status:'Cerrada',note:'No autorizado'},403,'PATCH');
 await s('/api/incidents/'+codes[0],{version:1,status:'En revisión',note:'Recibido'},200,'PATCH');await s('/api/incidents/'+codes[0],{version:2,status:'Cerrada',note:'Respuesta de ejemplo'},200,'PATCH');
 const resolved=await p('/api/incidents/'+codes[0]);assert.equal(resolved.record.status,'Cerrada');assert.equal(resolved.record.resolution,'Respuesta de ejemplo');
 }finally{DB.close();}
});
