const incidentStatuses = { Reportada: 'En revisión', 'En revisión': 'Cerrada' };
const unavailable = { error: 'El registro no está disponible para tu perfil.' };

function trimText(value, max) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length && trimmed.length <= max ? trimmed : null;
}

function isVersion(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function hasOwnVersion(input, record) {
  return input.version === record.version;
}

function conflict() {
  return json({ error: 'Otra persona modificó el registro. Vuelve a abrirlo antes de guardar.' }, 409);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01' || value > '2099-12-31') return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function canReadIncident(user) {
  return ['supervisor','operario','planeamiento'].includes(user.role);
}

async function incidentRecord(db, user, code) {
  return sql(db, 'SELECT * FROM incidents WHERE code = ? AND (? = ? OR author = ?)',code,user.role,'supervisor',user.username).first();
}
const generalIncidentCategories={planeamiento:['Programación de producción','Disponibilidad de materiales','Pedido comercial','Coordinación con Supervisión','Acceso al sistema','Otro incidente'],supervisor:['Producción','Calidad','Maquinaria','Materiales','Seguridad industrial','Acceso al sistema','Otro incidente'],operario:['Maquinaria','Materiales','Calidad','Seguridad industrial','Acceso al sistema','Otro incidente']};
async function incidentCategories(db,user){
 const local=(await rows(db,latestRules,user.area)).map(x=>x.category);
 return [...new Set([...local,...(generalIncidentCategories[user.role]||[])])];
}

async function incidentResponse(db, user, code) {
  const record = await incidentRecord(db, user, code);
  if (!record) return json(unavailable, 404);
  const history = await rows(db, 'SELECT action, author, occurred_at, previous_value, new_value, reason FROM change_history WHERE entity = ? AND entity_code = ? ORDER BY id DESC', 'incident', code);
  const reference = await lookupProcedure(db, {...user,area:record.area}, '', record.category);
  if(reference.kind!=='procedure')reference.title='Sin procedimiento específico registrado. Supervisión recibirá el reporte para revisión y derivación.';
  const edit = record.author === user.username && record.status === 'Reportada' ? 'description' : null;
  const nextStatus = user.role === 'supervisor' ? incidentStatuses[record.status] ?? null : null;
  return json({ record, history, reference, edit, nextStatus, source: 'Registro simulado de incidencias' });
}

async function incidentsApi(request, db, user, code) {
  if (!canReadIncident(user)) return json({ error: 'Tu perfil no tiene acceso a los reportes operativos.' }, 403);
  if (request.method === 'GET') {
    if (code) {
      if (!incidentCode.test(code)) return json({ error: 'El código de incidencia no es válido.' }, 400);
      return incidentResponse(db, user, code);
    }
    const records = await rows(db, `
      SELECT code, category, status, updated_at, area, author, description, lot FROM incidents
      WHERE (? = ? OR author = ?)
      ORDER BY CASE status WHEN 'Reportada' THEN 0 WHEN 'En revisión' THEN 1 ELSE 2 END, updated_at DESC, code`,
      user.role, 'supervisor', user.username);
    const categories = await incidentCategories(db,user);
    return json({ records, categories: [...new Set(categories)], source: 'Registro simulado de incidencias' });
  }
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== 'object') return json({ error: 'Completa el formulario de incidencia.' }, 400);
  const now = new Date().toISOString();
  if (!code && request.method === 'POST') {
    const description = trimText(input.description, 2000);
    if (!description) return json({ error: 'Ingresa una descripción de 1 a 2000 caracteres.' }, 400);
    const lot = input.lot === undefined || input.lot === '' ? null : trimText(input.lot, 60);
    if (lot === null && input.lot) return json({ error: 'El lote admite hasta 60 caracteres.' }, 400);
    const categories = await incidentCategories(db,user);
    if (!categories.includes(input.category)) return json({ error: 'Elige un tipo de incidencia de tu área.' }, 400);
    const newCode = 'INC-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
    await sql(db, `
      INSERT INTO incidents(code,category,area,author,lot,original_description,description,created_at,updated_at,changed_by,change_note)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      newCode, input.category, user.area, user.username, lot, description, description, now, now, user.username, 'Reporte registrado por '+user.role).run();
    return json({ code: newCode }, 201);
  }
  if (request.method !== 'PATCH' || !code) return json({ error: 'Operación no disponible.' }, 405);
  if (!incidentCode.test(code) || !isVersion(input.version)) return json({ error: 'El código o la versión son inválidos.' }, 400);
  const record = await incidentRecord(db, user, code);
  if (!record) return json(unavailable, 404);
  if (!hasOwnVersion(input, record)) return conflict();

  let update;
  if (user.role !== 'supervisor' || Object.hasOwn(input, 'description')) {
    if (record.author !== user.username || record.status !== 'Reportada' || Object.hasOwn(input, 'status')) return json({ error: 'Solo puedes corregir la descripción de un reporte propio en estado Reportada.' }, 403);
    const description = trimText(input.description, 2000);
    if (!description || description === record.description) return json({ error: 'Ingresa una descripción diferente de 1 a 2000 caracteres.' }, 400);
    const reason = trimText(input.reason, 500) ?? 'Corrección del reporte de piso';
    update = await sql(db, `
      UPDATE incidents SET description=?, updated_at=?, changed_by=?, change_note=?, version=version+1
      WHERE code=? AND area=? AND author=? AND status='Reportada' AND version=?`,
      description, now, user.username, reason, code, user.area, user.username, input.version).run();
  } else {
    if (Object.hasOwn(input, 'description')) return json({ error: 'La descripción del operario se conserva.' }, 403);
    if (incidentStatuses[record.status] !== input.status || !input.status) return json({ error: 'La transición de estado no está permitida.' }, 400);
    const note = trimText(input.note, 500);
    if ((input.status === 'Cerrada' || input.note) && !note) return json({ error: 'Ingresa una nota de resolución de 1 a 500 caracteres para cerrar.' }, 400);
    update = await sql(db, `
      UPDATE incidents SET status=?, resolution=?, updated_at=?, changed_by=?, change_note=?, version=version+1
      WHERE code=? AND status=? AND version=?`,
      input.status, input.status === 'Cerrada' ? note : null, now, user.username, note ?? 'Inicio de revisión', code, record.status, input.version).run();
  }
  if (!update.meta.changes) return conflict();
  return incidentResponse(db, user, code);
}

async function orderEdit(request, db, user, code, action) {
  const expectedRole = action === 'avance' ? 'supervisor' : 'planeamiento';
  if (user.role !== expectedRole) return json({ error: 'Tu perfil no puede realizar esta edición del pedido.' }, 403);
  const input = await request.json().catch(() => null);
  if (!orderCode.test(code) || !isVersion(input?.version)) return json({ error: 'El código o la versión son inválidos.' }, 400);
  const reason = trimText(input.reason, 500);
  if (!reason) return json({ error: 'Ingresa un motivo de 1 a 500 caracteres.' }, 400);
  const now = new Date().toISOString();
  const order = await sql(db, 'SELECT version, eta, requested_by, accepted_at, started_at FROM orders WHERE code=?', code).first();
  if (!order) return json({ error: 'No hay un pedido con ese código.' }, 404);
  if (!hasOwnVersion(input, order)) return conflict();

  let updated;
  if (action === 'avance') {
    if (order.requested_by && !order.accepted_at) return json({ error: 'Acepta el pedido antes de registrar avances.' }, 409);
    if (order.requested_by && !order.started_at) return json({ error: 'Inicia el pedido antes de registrar avances.' }, 409);
    if (!Number.isInteger(input.progress) || input.progress < 0 || input.progress > 100) return json({ error: 'El avance debe ser un número entero entre 0 y 100.' }, 400);
    const current = await sql(db, 'SELECT position, area, progress FROM order_stages WHERE order_code=? AND progress<100 ORDER BY position LIMIT 1', code).first();
    if (!current || current.area !== user.area) return json({ error: 'Solo puedes editar la etapa activa de tu área.' }, 403);
    if (current.position !== input.position || input.progress <= current.progress) return json({ error: 'El avance debe aumentar en la etapa activa, sin saltar etapas.' }, 400);
    updated = await sql(db, `
      UPDATE order_stages SET progress=?, changed_by=?, changed_at=?, change_note=?
      WHERE order_code=? AND position=? AND area=? AND progress<?
        AND position=(SELECT MIN(position) FROM order_stages WHERE order_code=? AND progress<100)
        AND EXISTS (SELECT 1 FROM orders WHERE code=? AND version=?)`,
      input.progress, user.username, now, reason, code, input.position, user.area, input.progress, code, code, input.version).run();
  } else {
    if (!validDate(input.date)) return json({ error: 'Ingresa una fecha de entrega válida.' }, 400);
    if (input.date === order.eta) return json({ error: 'La fecha ingresada ya está registrada.' }, 400);
    updated = await sql(db, `
      UPDATE orders SET eta=?, updated_at=?, changed_by=?, change_note=?, version=version+1
      WHERE code=? AND version=?`, input.date, now, user.username, reason, code, input.version).run();
  }
  if (!updated.meta.changes) return conflict();
  return json(await orderResult(db, user, code));
}
