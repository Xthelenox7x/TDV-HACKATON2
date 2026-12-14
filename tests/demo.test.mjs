import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { localDatabase } from '../scripts/local-db.mjs';
import worker from '../dist/server/index.js';

const accounts = { operario:'op-test', supervisor:'sup-test', planeamiento:'plan-test', cliente:'client-test' };
const secret = JSON.stringify({ key: randomBytes(32).toString('base64url'), accounts });

test('Recorrido para la hackatón, persistencia y permisos del servidor', async t => {
  const folder = await mkdtemp(join(tmpdir(),'tdv-test-'));
  const path = join(folder, 'demo.sqlite');
  let db = localDatabase(path);
  t.after(async () => { db.close(); await rm(folder, { recursive: true, force: true }); });

  function client() {
    let cookie = '';
    return async (path, body, method = body === undefined ? 'GET' : 'POST') => {
      const headers = { Cookie: cookie };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const req = new Request('https://demo.test' + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body)
      });
      const response = await worker.fetch(req, { DB: db, DEMO_AUTH: secret });
      const session = response.headers.get('set-cookie');
      if (session) cookie = session.includes('Max-Age=0') ? '' : session.split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  }

  const [operator, supervisor, planning] = [client(),client(),client()];
  const login = async (api, user) => {
    const { status, data } = await api('/api/login', { user, password: accounts[user] });
    assert.equal(status, 200);
    assert.equal(data.role, user);
    return data;
  };
  const search = async (api, mode, query) => (await api('/api/query',{ mode, query })).data;
  let code;

  await t.test('Las cuatro cuentas reciben su área y opciones, y el Operario obtiene trazabilidad', async () => {
    const demo = (await operator('/api/demo-accounts')).data;
    assert.equal(demo.accounts.length, 4);
    assert.ok(!Object.hasOwn(demo, 'key'));
    assert.equal((await operator('/api/session')).status, 401);
    assert.equal((await login(operator,'operario')).area, 'Tintorería');
    assert.equal((await login(supervisor,'supervisor')).area, 'Tintorería');
    assert.deepEqual((await login(planning,'planeamiento')).modes, ['pedidos','reportes']);
    const info = await search(operator,'procedimientos','Detecté una desviación en la curva de teñido. ¿A quién aviso?');
    const synonym = await search(operator,'procedimientos','Hay un desajuste en la rampa térmica');
    assert.equal(synonym.title, info.title);
    const typo = await search(operator,'procedimientos','Diferencia de colro');
    assert.match(typo.procedure.source,/PO-TIN-02/);
    assert.equal((await search(operator,'incidencias','PO-TIN-01')).incident.title,'Supervisor de Tintorería');
    const suggested = await search(operator,'procedimientos','Fuga en otro equipo');
    assert.equal(suggested.kind,'missing');
    assert.ok(suggested.suggestions.some(item => item.query === 'PO-TIN-01'));
    assert.equal((await search(operator,'procedimientos','¿Cómo va el 9090?')).kind,'restricted');
    assert.equal((await search(supervisor,'procedimientos','¿Cómo va el 9090?')).code,'9090');

    assert.match(info.procedure.source,/PO-TIN-01/);
    assert.ok(info.procedure.section && info.procedure.date && info.procedure.version);
    assert.equal(info.incident.title,'Supervisor de Tintorería');
    assert.match(info.incident.source,/MI-TIN-01/);
    assert.ok(info.incident.version && info.incident.date);
  });

  await t.test('Reporte obligatorio, persistencia tras reinicio, corrección y propiedad', async () => {
    const category = 'Curva de teñido';
    assert.equal((await operator('/api/incidents',{category})).status,400);
    assert.equal((await operator('/api/incidents')).data.records.length,0);
    const created = await operator('/api/incidents',{ category, description:'Observé una desviación', lot:'SIM-04', area:'Costura', author:'otro' });
    assert.equal(created.status,201);
    code = created.data.code;
    db.close();
    db = localDatabase(path);
    const lookup = await operator('/api/incidents/' + code);
    assert.equal(lookup.data.record.author,'operario');
    assert.equal(lookup.data.record.area,'Tintorería');
    assert.equal(lookup.data.record.description,'Observé una desviación');
    const updated = await operator('/api/incidents/' + code, { version: 1, description:'Desviación observada al revisar el registro', reason:'Precisé el hallazgo' }, 'PATCH');
    assert.equal(updated.status,200);
    assert.equal(updated.data.record.original_description,'Observé una desviación');
    assert.equal(updated.data.history[0].previous_value,'Observé una desviación');
    await db.prepare("UPDATE incidents SET author='supervisor' WHERE code=?").bind(code).run();
    assert.equal((await operator('/api/incidents/' + code)).status,404);
    assert.equal((await operator('/api/incidents')).data.records.length,0);
    await db.prepare("UPDATE incidents SET author='operario' WHERE code=?").bind(code).run();
  });

  await t.test('Supervisor revisa y cierra con nota, sin sobrescribir una versión anterior',async () => {
    const report = '/api/incidents/' + code;
    const listed = await supervisor('/api/incidents');
    assert.equal(listed.data.records[0].code,code);
    const reviewing = await supervisor(report,{version:2,status:'En revisión'},'PATCH');
    assert.equal(reviewing.status,200);
    assert.equal(reviewing.data.history[0].new_value,'En revisión');
    assert.equal(reviewing.data.history[0].previous_value,'Reportada');
    assert.equal(reviewing.data.history[0].author,'supervisor');
    assert.equal((await operator(report,{version:3,description:'Cambio tardío'},'PATCH')).status,403);
    assert.equal((await supervisor(report,{version:3,status:'Cerrada'},'PATCH')).status,400);
    assert.equal((await planning(report,{version:3,status:'Cerrada',note:'x'},'PATCH')).status,404);
    const closed = await supervisor(report,{version:3,status:'Cerrada',note:'Resolución ficticia revisada'},'PATCH');
    assert.equal(closed.status,200);
    assert.equal(closed.data.history[0].reason,'Resolución ficticia revisada');
    assert.equal((await supervisor(report,{version:3,status:'Cerrada',note:'Cambio desactualizado'},'PATCH')).status,409);
    assert.equal((await supervisor(report)).data.record.resolution,'Resolución ficticia revisada');
  });

  await t.test('Producción valida rango, área y concurrencia, y activa Corte sin saltar etapas',async () => {
    const order = await search(supervisor,'pedidos','9090');
    assert.equal(order.progress,80);
    const update = '/api/orders/9090/avance';
    const payload = {version:order.version, position:order.position, progress:100, reason:'Verificación del supervisor'};
    assert.equal((await supervisor(update,{...payload,progress:101},'PATCH')).status,400);
    assert.equal((await supervisor(update,{...payload,progress:79},'PATCH')).status,400);
    assert.equal((await supervisor(update,{...payload,position:5},'PATCH')).status,400);
    assert.equal((await planning(update,payload,'PATCH')).status,403);
    const attempts = await Promise.all([supervisor(update,payload,'PATCH'), supervisor(update,payload,'PATCH')]);
    assert.deepEqual(attempts.map(x => x.status).sort(),[200,409]);
    assert.equal((await supervisor(update,{...payload,version:2,position:4},'PATCH')).status,403);
    const final = await search(planning,'pedidos','¿En qué etapa está el pedido 9090?');
    assert.equal(final.stage,'Corte');
    assert.equal(final.progress,0);
    assert.equal(final.stages.find(x=>x.name==='Costura').progress,0);
    assert.equal(final.stages.find(x=>x.name==='Tintorería y acabado de tela').progress,100);
    assert.ok(final.source && final.updated);
    const rayado = await search(planning,'pedidos','9091');
    assert.equal(rayado.delivery,null);
    assert.equal(rayado.stages[1].name,'Tintorería de hilo');
    assert.ok(!rayado.stages.some(x=>x.name==='Tintorería y acabado de tela'));
    assert.ok((await search(planning,'pedidos','9124')).stages.some(x=>x.name==='Estampado de tela'));
    assert.ok((await search(planning,'pedidos','9201')).stages.some(x=>x.name==='Lavandería de prenda'));
  });

  await t.test('Planeamiento actualiza fecha con motivo y recupera el historial al volver a ingresar',async () => {
    const original = await search(planning,'pedidos','9090');
    const endpoint = '/api/orders/9090/entrega';
    assert.equal((await planning(endpoint,{version:original.version,date:'2026-02-30',reason:'Fecha imposible'},'PATCH')).status,400);
    assert.equal((await planning(endpoint,{version:original.version,date:'2026-12-18'},'PATCH')).status,400);
    const edited = await planning(endpoint,{version:original.version,date:'2026-12-18',reason:'Confirma entrega simulada'},'PATCH');
    assert.equal(edited.status,200);
    await planning('/api/logout',{});
    assert.equal((await planning('/api/session')).status,401);
    await login(planning,'planeamiento');
    const found = await search(planning,'pedidos','9090');
    assert.equal(found.delivery,'2026-12-18');
    assert.equal(found.history[0].previous_value,original.delivery);
    assert.equal(found.history[0].author,'planeamiento');
    assert.ok(found.history[0].occurred_at);
    assert.equal(found.history[0].reason,'Confirma entrega simulada');
  });

  await t.test('Bandeja de producción y pedidos comerciales separados', async () => {
    assert.equal((await operator('/api/orders')).status,403);
    const board=await planning('/api/orders');
    assert.equal(board.status,200);
    assert.ok(board.data.records.some(row=>row.status==='En proceso'));
    const customer=client();await login(customer,'cliente');
    assert.equal((await customer('/api/orders')).status,403);
    const request={company:'Empresa demo',contact:'Solicitante demo',ruc:'20000000000',dni:'00000000',items:[{product:'liso',size:'M',color:'Natural',quantity:20}]};
    assert.equal((await customer('/api/commercial/solicitar',request)).status,201);
    const created=(await planning('/api/commercial')).data.records[0];
    assert.equal(created.status,'Pendiente');
    assert.equal((await supervisor('/api/commercial')).status,403);
    assert.equal((await planning('/api/commercial/'+created.id+'/aceptar',{version:created.version},'PATCH')).status,200);
    assert.equal((await customer('/api/commercial')).data.records[0].code,'P001');
  });

  await t.test('Accesos directos, consultas sin datos y cierre de las tres sesiones',async () => {
    const forbidden = await search(operator,'procedimientos','¿En qué etapa está el pedido 9090?');
    assert.equal(forbidden.kind,'restricted');
    assert.ok(!JSON.stringify(forbidden).includes('9090'));
    assert.equal((await search(planning,'pedidos','9999')).kind,'missing');
    assert.equal((await search(operator,'procedimientos','Fuga en otro equipo')).kind,'missing');
    assert.equal((await planning('/api/incidents/' + code)).status,404);
    for (const api of [operator,supervisor,planning]) {
      assert.equal((await api('/api/logout',{})).status,200);
      assert.equal((await api('/api/session')).status,401);
    }
  });
});
