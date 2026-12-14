const profiles = {
  operario: { label: 'Operario', panel: 'Asistente de piso', modes: ['procedimientos', 'incidencias', 'reportes'] },
  supervisor: { label: 'Supervisor', panel: 'Seguimiento de producción', modes: ['procedimientos', 'pedidos', 'incidencias', 'reportes'] },
  planeamiento: { label: 'Planeamiento', panel: 'Gestión comercial de pedidos', modes: ['pedidos','reportes'] },
  cliente: { label: 'Cliente', panel: 'Portal de pedidos', modes: ['pedidos'] }
};
const queryModes = new Set(['procedimientos', 'pedidos', 'incidencias']);
const orderCode = /^\d{4}$/;
const incidentCode = /^INC-[0-9A-F]{16}$/;

function sql(db, query, ...args) {
  return db.prepare(query).bind(...args);
}

async function rows(db, query, ...args) {
  return (await sql(db, query, ...args).all()).results;
}

async function seedDemo(db) {
  const applied = new Set((await rows(db, 'SELECT id FROM seed_runs')).map(row => row.id));
  for (const [id, statements] of Object.entries(seeds)) {
    if (applied.has(id)) continue;
    await db.batch([
      ...statements.map(statement => db.prepare(statement)),
      sql(db, 'INSERT OR IGNORE INTO seed_runs(id) VALUES (?)', id)
    ]);
  }
}

async function getUser(db, username) {
  return sql(db, 'SELECT u.username, COALESCE(c.role,u.role) AS role, u.area FROM users u LEFT JOIN commercial_accounts c ON c.username=u.username WHERE u.username = ?', username).first();
}

function profileInfo(user) {
  return { user: user.username, role: user.role, area: user.area, ...profiles[user.role] };
}

const latestProcedures = `
  SELECT p.* FROM procedures p WHERE p.area = ? AND p.revision = (
    SELECT MAX(v.revision) FROM procedures v WHERE v.code = p.code
  )`;
const latestRules = `
  SELECT r.* FROM responsibility_rules r WHERE r.area = ? AND r.revision = (
    SELECT MAX(v.revision) FROM responsibility_rules v WHERE v.matrix_code = r.matrix_code
  )`;

const restrictQuery = { kind: 'restricted', title: 'Consulta no disponible para este perfil' };

function normalizeQuery(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

const glossary = new Map(Object.entries({
  rampa: 'curva', perfil: 'curva', termica: 'temperatura', termico: 'temperatura',
  desajuste: 'desviacion', anomalia: 'desviacion', desviada: 'desviacion',
  tinturado: 'tenido', tintorerias: 'tintoreria', tintes: 'tenido',
  coloracion: 'color', tonos: 'tono', tonalidades: 'tonalidad',
  desigual: 'diferente', desigualdad: 'diferencia', disparejo: 'diferente',
  desuniforme: 'diferente', desuniformidad: 'diferencia', variaciones: 'variacion'
}));

function canonical(word) {
  return glossary.get(word) ?? word;
}

function oneEdit(a, b) {
  if (a.length > b.length) [a, b] = [b, a];
  if (a.length < 5 || b.length - a.length > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  if (a.length !== b.length) return a.slice(start) === b.slice(start + 1);
  return a.slice(start + 1) === b.slice(start + 1) ||
    (a[start] === b[start + 1] && a[start + 1] === b[start] && a.slice(start + 2) === b.slice(start + 2));
}

function rankProcedure(item, normalized, words) {
  const code = normalizeQuery(item.code);
  if (normalized.split(/[^a-z0-9-]+/).includes(code)) return 100;
  let score = 0;
  for (const group of JSON.parse(item.keywords)) {
    const terms = group.map(canonical);
    if (terms.some(term => words.has(term))) {
      score += 3;
    } else if (terms.some(term => [...words].some(word => oneEdit(word, term)))) {
      score += 1;
    } else {
      return 0;
    }
  }
  return score;
}

async function lookupProcedure(db, user, query, exactCategory) {
  const normalized = normalizeQuery(query);
  const words = new Set((normalized.match(/[a-z]+/g) ?? []).map(canonical));
  const candidates = await rows(db, latestProcedures, user.area);
  const ranked = candidates.map(item => ({
    item,
    score: exactCategory ? Number(item.category === exactCategory) : rankProcedure(item, normalized, words)
  })).filter(result => result.score > 0).sort((a,b) => b.score - a.score);
  const suggestions = candidates.map(item => ({ label: item.category, query: item.code }));
  if (!ranked.length) return { kind: 'missing', title: 'No encontré un procedimiento vigente para esa consulta', guidance: 'Describe qué ocurrió o elige uno de los temas de tu área.', suggestions };
  const matches = ranked.filter(result => result.score === ranked[0].score);
  if (matches.length > 1) return { kind: 'invalid', title: 'Encontré más de un tema posible', guidance: 'Elige el que mejor describe la situación.', suggestions: matches.map(({ item }) => ({ label: item.category, query: item.code })) };
  const match = matches[0].item;
  const rules = await rows(db, latestRules, user.area);
  const rule = rules.find(item => item.category === match.category);
  return {
    kind: 'procedure',
    title: match.title,
    area: match.area,
    procedure: { source: match.code + ' · Instructivo simulado', section: match.section, version: 'v' + match.revision, date: match.issued_on, steps: JSON.parse(match.steps) },
    incident: rule ? { title: rule.responsible_role, source: rule.matrix_code + ' · Matriz simulada de responsabilidades', version: 'v' + rule.revision, date: rule.issued_on } : null
  };
}

async function orderResult(db, user, code) {
  const data = await db.batch([
    sql(db, 'SELECT code, product, eta, updated_at, version, specifications, requested_by, accepted_at, started_at FROM orders WHERE code = ?', code),
    sql(db, 'SELECT position, name, area, segment, progress FROM order_stages WHERE order_code = ? ORDER BY position', code),
    sql(db, 'SELECT action, author, occurred_at, previous_value, new_value, reason FROM change_history WHERE entity = ? AND entity_code = ? ORDER BY id DESC', 'order', code)
  ]);
  const [order] = data[0].results;
  if (!order) return { kind: 'missing', title: 'No hay un pedido con ese código', guidance: 'Comprueba el código. Puedes probar con 9090 o 9091.' };
  if (user.role === 'cliente') return { kind: 'missing', title: 'No hay un pedido con ese código en tu cuenta', guidance: 'Revisa el código o consulta tus pedidos registrados.' };
  const stages = data[1].results;
  const active = stages.find(stage => stage.progress < 100);
  const status = orderStatus(order, stages.some(stage => stage.progress > 0), active);
  const awaiting = status === 'Por aceptar';
  const result = {
    kind: 'order', title: 'Pedido ' + code, code, product: order.product,
    stage: awaiting ? 'Pendiente de aceptación' : active?.name ?? 'Despachado', progress: active?.progress ?? 100,
    source: 'Registro simulado de producción', updated: order.updated_at, version: order.version,
    status, specifications: order.specifications ? JSON.parse(order.specifications) : null,
    completedStages: stages.filter(stage => stage.progress === 100).length, totalStages: stages.length,
    history: data[2].results.filter(event => ['Solicitud','Aceptación','Inicio'].includes(event.action))
  };
  if (user.role === 'planeamiento') {
    result.stages = stages.map(stage => ({
      ...stage, status: stage.progress === 100 ? 'Completada' : stage === active && status === 'En proceso' ? 'En proceso' : 'Pendiente'
    }));
    result.delivery = order.eta;
    result.edit = 'eta';
    result.history = data[2].results.filter(event => !event.action.startsWith('Avance ·'));
  } else if (awaiting) {
    result.edit = 'accept';
  } else if (status === 'Por iniciar' && order.accepted_at) {
    result.edit = 'start';
  } else if (active?.area === user.area) {
    result.edit = 'advance';
    result.position = active.position;
    result.history = data[2].results.filter(event => !event.action.startsWith('Avance ·') || event.action === 'Avance · ' + active.name);
  }
  return result;
}

async function search(db, user, mode, query) {
  if(user.role==='operario'){
    const answer=await floorConsult(db,user,query);
    if(answer)return answer;
  }
  if (!profiles[user.role].modes.includes(mode)) return restrictQuery;
  const normalized = normalizeQuery(query.trim());
  const codes = [...new Set(normalized.match(/\b\d{4}\b/g) ?? [])];
  const asksForOrder = mode === 'pedidos' || /^\d{4}$/.test(normalized) ||
    (codes.length > 0 && /\b(como va|en que etapa|cual es el avance|fecha estimada)\b/.test(normalized)) ||
    (/\bpedidos?\b/.test(normalized) && (codes.length > 0 || /\b(etapa|estado|avance|entrega)\b/.test(normalized)));
  if (asksForOrder) {
    if (!profiles[user.role].modes.includes('pedidos')) return restrictQuery;
    if (codes.length !== 1 || !orderCode.test(codes[0])) return { kind: 'invalid', title: 'Ingresa un solo código de cuatro dígitos' };
    return orderResult(db, user, codes[0]);
  }
  return lookupProcedure(db, user, query);
}
