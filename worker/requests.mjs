const orderOptions = {
  type: ['Liso', 'Rayado', 'Piqué', 'Estampado'],
  size: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  neck: ['Redondo (sin solapa)', 'En V (sin solapa)', 'Camisero con solapa'],
  color: ['Natural', 'Terracota', 'Carbón', 'Piedra', 'Azul marino'],
  finishes: ['Bordado', 'Lavado']
};

function orderStatus(order, started, active) {
  if (order.requested_by && !order.accepted_at) return 'Por aceptar';
  if (!active) return 'Terminado';
  return started || order.started_at ? 'En proceso' : 'Por iniciar';
}

async function ordersList(db, user) {
  const records = await rows(db, `
    SELECT orders.code,product,eta,updated_at,specifications,requested_by,accepted_at,started_at,
      (SELECT MAX(progress) FROM order_stages s WHERE s.order_code=orders.code) AS started,
      (SELECT name FROM order_stages s WHERE s.order_code=orders.code AND s.progress<100 ORDER BY position LIMIT 1) AS stage,
      (SELECT progress FROM order_stages s WHERE s.order_code=orders.code AND s.progress<100 ORDER BY position LIMIT 1) AS progress
    FROM orders
    ORDER BY updated_at DESC, code DESC`);
  return json({
    records: records.map(record => ({
      code: record.code, product: record.product,
      specifications: record.specifications ? JSON.parse(record.specifications) : null,
      stage: record.stage ?? 'Despachado',
      progress: record.progress ?? 100, status: orderStatus(record, record.started > 0, record.stage),
      ...(user.role === 'planeamiento' && { delivery: record.eta })
    })),
    ...(user.role === 'planeamiento' && { options: orderOptions })
  });
}

function routeTemplate(specifications) {
  const route = [['Materia prima','Almacén','Hilo']];
  if (specifications.type === 'Rayado') route.push(['Tintorería de hilo','Tintorería','Hilo']);
  route.push(['Tejeduría','Tejeduría','Tela']);
  if (specifications.type !== 'Rayado') route.push(['Tintorería y acabado de tela','Tintorería','Tela']);
  if (specifications.type === 'Estampado') route.push(['Estampado de tela','Estampado','Tela']);
  route.push(['Corte','Corte','Prenda']);
  if (specifications.finishes.includes('Bordado')) route.push(['Bordado de piezas','Bordado','Prenda']);
  route.push(['Costura','Costura','Prenda']);
  if (specifications.finishes.includes('Lavado')) route.push(['Lavandería de prenda','Lavandería','Prenda']);
  return route.concat([['Acabado de prenda','Acabado','Prenda'],['Empaque','Empaque','Logística'],['Despacho','Despacho','Logística']]);
}

async function requestOrder(request, db, user) {
  if (user.role !== 'planeamiento') return json({ error: 'Solo una cuenta de cliente puede solicitar pedidos.' }, 403);
  const input = await request.json().catch(() => null);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input?.key ?? '')) {
    return json({ error: 'No pudimos identificar la solicitud. Abre el formulario de nuevo.' }, 400);
  }
  const specifications = {};
  for (const field of ['type','size','neck','color']) {
    if (!orderOptions[field].includes(input[field])) return json({ error: 'Elige un tipo de polo, una talla, un cuello y un color disponibles.' }, 400);
    specifications[field] = input[field];
  }
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 10000) {
    return json({ error: 'La cantidad debe estar entre 1 y 10 000 unidades.' }, 400);
  }
  if (!Array.isArray(input.finishes) || input.finishes.length > orderOptions.finishes.length ||
    input.finishes.some(value => !orderOptions.finishes.includes(value))) {
    return json({ error: 'Selecciona acabados disponibles.' }, 400);
  }

  specifications.quantity = input.quantity;
  specifications.finishes = orderOptions.finishes.filter(finish => input.finishes.includes(finish));
  const now = new Date().toISOString();
  const product = 'Polo ' + specifications.type.toLowerCase();
  const serialized = JSON.stringify(specifications);
  const prior = await sql(db, 'SELECT code,specifications FROM orders WHERE request_key=? AND requested_by=?', input.key, user.username).first();
  if (prior) {
    if (prior.specifications !== serialized) return json({ error: 'Ese formulario ya generó un pedido. Abre una solicitud nueva para cambiar los detalles.' },409);
    return json(await orderResult(db, user, prior.code));
  }
  await db.batch([
    sql(db, `
      INSERT OR IGNORE INTO orders(code,product,updated_at,specifications,requested_by,request_key)
      SELECT printf('%04d',next_code),?,?,?,?,? FROM (
        SELECT MAX(COALESCE(MAX(CAST(code AS INTEGER)),9000),9000)+1 AS next_code FROM orders
      ) WHERE next_code<=9999`, product, now, serialized, user.username, input.key),
    ...routeTemplate(specifications).map(([name,area,segment], index) => sql(db, `
      INSERT OR IGNORE INTO order_stages(order_code,position,name,area,segment)
      SELECT code,?,?,?,? FROM orders WHERE request_key=? AND specifications=? AND requested_by=?
      `, index + 1, name, area, segment, input.key, serialized, user.username))
  ]);
  const created = await sql(db, 'SELECT code,specifications FROM orders WHERE request_key=? AND requested_by=?', input.key, user.username).first();
  if (!created) return json({ error: 'No se pudo asignar un código al pedido.' }, 409);
  if (created.specifications !== serialized) return json({ error: 'Ese formulario ya generó un pedido. Abre una solicitud nueva para cambiar los detalles.' },409);
  return json(await orderResult(db, user, created.code), 201);
}

async function acceptOrder(request, db, user, code) {
  if (user.role !== 'supervisor') return json({ error: 'Solo Supervisión puede aceptar pedidos.' }, 403);
  const input = await request.json().catch(() => null);
  if (!orderCode.test(code) || !isVersion(input?.version)) return json({ error: 'El código o la versión del pedido no son válidos.' },400);
  const now = new Date().toISOString();
  const updated = await sql(db, `
    UPDATE orders SET accepted_at=?, accepted_by=?, updated_at=?, version=version+1
    WHERE code=? AND version=? AND requested_by IS NOT NULL AND accepted_at IS NULL`,
  now,user.username,now,code,input.version).run();
  if (!updated.meta.changes) return json({error:'El pedido ya fue aceptado o cambió. Vuelve a consultarlo.'},409);
  return json(await orderResult(db,user,code));
}


async function startOrder(request, db, user, code) {
  if (user.role !== 'supervisor') return json({ error:'Solo Supervisión puede iniciar pedidos.' },403);
  const input = await request.json().catch(() => null);
  if (!orderCode.test(code) || !isVersion(input?.version)) return json({ error:'El código o la versión del pedido no son válidos.' },400);
  const now = new Date().toISOString();
  const updated = await sql(db, `
    UPDATE orders SET started_at=?, updated_at=?, changed_by=?, version=version+1
    WHERE code=? AND version=? AND requested_by IS NOT NULL AND accepted_at IS NOT NULL AND started_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM order_stages WHERE order_code=? AND progress>0)`,
  now,now,user.username,code,input.version,code).run();
  if (!updated.meta.changes) return conflict();
  return json(await orderResult(db,user,code));
}
