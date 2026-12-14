const modes = {
  procedimientos: { label: 'Consultar procedimiento', hint: 'Escribe lo que ocurrió. También puedes usar el código del instructivo.', examples: ['Desviación de temperatura en teñido','Diferencia de tono','¿A quién reporto una falla de maquinaria?','Mis incidencias abiertas','¿Qué ficha técnica corresponde?'] },
  pedidos: { label: 'Buscar pedido', hint: 'Escribe un código de cuatro dígitos o inclúyelo en una pregunta.', examples: ['¿En qué etapa está el pedido 9090 y cuánto ha avanzado?', '9091', '9124', '9201'] },
  incidencias: { label: 'Consultar responsable', hint: 'Describe la incidencia o escribe el código del instructivo.', examples: ['¿A quién aviso de una desviación en tintorería?', '¿Quién revisa una diferencia de color?'] }
};
const summaries = {
  operario: 'Consulta el procedimiento vigente de tu área, identifica al responsable y registra tus incidencias.',
  supervisor: 'Revisa primero los reportes de tu área y consulta el avance de producción.',
  planeamiento: 'Gestiona solicitudes, contrapropuestas y pedidos aceptados.',
  cliente: 'Solicita productos, revisa propuestas y descarga tus facturas de demostración.'
};
const $ = selector => document.querySelector(selector);
const reportStatus = $('#reports-status');
const reportDetail = $('#report-detail');
const result = $('#result');
const field = $('#query');
const loginForm = $('#login-form');
const loginError = $('#login-error');
const logout = $('#logout-button');
const createForm = $('#incident-create-form');
let activeProfile;
let floorData, floorTab, floorTimer, floorRevision=0;
let commercialData, commercialTimer, commercialFilter='Todos', commercialNotificationsOpen=false;
let commercialSearch='';
let mode;
let viewRevision = 0;
let demoAccountsLoaded = false;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

async function api(path, payload, method = 'POST') {
  let response;
  try {
    response = await fetch(path, payload === undefined ? {} : {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
  } catch {
    throw new Error('No pudimos conectar. Intenta de nuevo.');
  }
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && activeProfile) showLogin('Tu sesión terminó. Vuelve a ingresar.');
    throw new Error(data.error ?? 'No pudimos completar la solicitud.');
  }
  return data;
}

const colorPreference = window.matchMedia('(prefers-color-scheme: dark)');
const themeStorageKey = 'tdv-color-theme';
let userTheme;
try {
  const saved = localStorage.getItem(themeStorageKey);
  if (saved === 'light' || saved === 'dark') userTheme = saved;
} catch {
  // The toggle still works when the browser blocks preference storage.
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label = theme === 'dark' ? 'Modo claro' : 'Modo oscuro';
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.setAttribute('aria-label', 'Activar ' + label.toLowerCase());
    button.title = label;
    button.querySelector('[data-theme-label]').textContent = label;
  }
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#201c1a' : '#F7F1EB';
}

function syncTheme() {
  setTheme(userTheme ?? (!activeProfile || colorPreference.matches ? 'dark' : 'light'));
}

syncTheme();
colorPreference.addEventListener('change', syncTheme);
for (const button of document.querySelectorAll('[data-theme-toggle]')) {
  button.addEventListener('click', () => {
    userTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(userTheme);
    try { localStorage.setItem(themeStorageKey, userTheme); } catch { /* Preference remains in memory. */ }
  });
}

function showMessage(target, text, state = '') {
  target.textContent = text;
  target.dataset.state = state;
}

function resetDemoSelection() {
  $('#demo-accounts-list [aria-pressed="true"]')?.setAttribute('aria-pressed','false');
  if (demoAccountsLoaded) showMessage($('#demo-accounts-status'), '');
}

const passwordInput = $('#login-password');
const passwordToggle = $('#toggle-login-password');
function setPasswordVisibility(visible) {
  passwordInput.type = visible ? 'text' : 'password';
  passwordToggle.setAttribute('aria-pressed', String(visible));
  passwordToggle.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
}

passwordToggle.addEventListener('click', () => setPasswordVisibility(passwordInput.type === 'password'));
loginForm.addEventListener('input',resetDemoSelection);

async function showDemoAccounts() {
  if (demoAccountsLoaded) return;
  const status = $('#demo-accounts-status');
  try {
    const { accounts } = await api('/api/demo-accounts');
    const list = $('#demo-accounts-list');
    const access = [['operario','hardhat'],['cliente','calendar'],['planeamiento','calendar'],['supervisor','supervisor']];
    list.replaceChildren();
    for (const [user, symbol] of access) {
      const account = accounts.find(item => item.user === user);
      if (!account) continue;
      const card = element('button', undefined, 'demo-access');
      card.type = 'button';
      card.setAttribute('aria-pressed','false');
      card.append(icon(symbol), element('span',account.label));
      card.addEventListener('click', () => {
        resetDemoSelection();
        card.setAttribute('aria-pressed','true');
        $('#login-user').value = account.user;
        passwordInput.value = account.password;
        setPasswordVisibility(false);
        showMessage(loginError,'');
        showMessage(status, 'Cuenta de ' + account.label + ' seleccionada. Pulsa Iniciar sesión.');
        loginForm.querySelector('button[type=submit]').focus();
      });
      list.append(card);
    }
    list.hidden = false;
    showMessage(status, '');
    demoAccountsLoaded = true;
  } catch (error) {
    showMessage(status, error.message, 'error');
  }
}

function showLogin(message = '') {
  ++viewRevision;
  activeProfile = undefined;
  syncTheme();
  $('#app-loading').hidden = true;
  clearInterval(floorTimer); ++floorRevision;
  $('.sidebar').hidden = true;
  $('main').hidden = true;
  $('#role').textContent = '';
  $('#side-role').textContent = '';
  $('#side-area').textContent = '';
  boardOrders = [];
  orderFilter = '';
  requestForm.elements.type.replaceChildren();
  $('#new-order-button').hidden = true;
  closeOrderRequest({reset:true});
  result.replaceChildren();
  reportDetail.replaceChildren();
  $('#reports-list').replaceChildren();
  createForm.reset();
  loginForm.reset();
  setPasswordVisibility(false);
  resetDemoSelection();
  showMessage(loginError, message);
  $('#login-screen').hidden = false;
  $('#login-user').focus();
  showDemoAccounts();
}

function showWorkspace(session) {
  activeProfile = session;
  commercialFilter='Todos'; commercialNotificationsOpen=false;commercialSearch='';
  syncTheme();
  $('#app-loading').hidden = true;
  $('#login-screen').hidden = true;
  loginForm.reset();
  $('#role').textContent = session.label + ' · ' + session.area;
  document.body.dataset.role = session.role;
  $('#side-role').textContent = session.label;
  $('#side-area').textContent = session.area === session.label ? 'Gestión de pedidos' : session.area;
  $('#title').textContent = session.panel;
  $('#orders-title').textContent = session.role === 'planeamiento' ? 'Mis pedidos' : 'Bandeja de pedidos';
  $('#profile-summary').textContent = summaries[session.role];
  for (const button of document.querySelectorAll('[data-mode], [data-nav]')) {
    button.hidden = !session.modes.includes(button.dataset.mode ?? button.dataset.nav);
  }
  const reportLabel = session.role === 'supervisor' ? 'Gestión de incidencias' : 'Mis incidencias';
  for (const node of document.querySelectorAll('[data-report-label], #reports-title')) node.textContent = reportLabel;
  $('.sidebar').hidden = false;
  $('main').hidden = false;
  setupFloorNav(session);
  if (['cliente','planeamiento'].includes(session.role)) { openCommercial(); return; }
  if(session.role==='operario'){selectMode('procedimientos',true);return;}
  $('#commercial').hidden=true; $('.workspace').hidden=false;
  const first = session.role === 'supervisor' ? 'reportes' : session.modes[0];
  selectMode(first, true);
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = loginForm.querySelector('button[type=submit]');
  const values = new FormData(loginForm);
  button.disabled = true;
  showMessage(loginError, '');
  try {
    showWorkspace(await api('/api/login', { user: values.get('username'), password: values.get('password') }));
  } catch (error) {
    showMessage(loginError, error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

logout.addEventListener('click', async () => {
  logout.disabled = true;
  showMessage($('#session-error'), '');
  try {
    await api('/api/logout', {});
    showLogin();
  } catch (error) {
    showMessage($('#session-error'), error.message, 'error');
  } finally {
    logout.disabled = false;
  }
});

const orderFilters = [
  ['Por aceptar','report'], ['Por iniciar','clock'], ['En proceso','activity'], ['Terminado','check']
];
let boardOrders = [];
let orderFilter = '';
let orderRequestKey;
const requestForm = $('#order-request-form');

function icon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const use = document.createElementNS(namespace, 'use');
  svg.setAttribute('class','icon');
  svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','#i-' + name);
  svg.append(use);
  return svg;
}

function badge(status) {
  const name = orderFilters.find(([label]) => label === status)?.[1] ?? ({
    Completada:'check', Pendiente:'report', Contrapropuesta:'exchange', Aceptado:'check', Rechazado:'x', Cerrada:'check', Reportada:'report', 'En revisión':'activity'
  }[status] ?? 'report');
  const pill = element('span', undefined, 'status-pill');
  pill.dataset.status = status;
  pill.append(icon(name), element('span', status));
  return pill;
}

function garment(specifications) {
  const frame = element('div', undefined, 'garment');
  frame.dataset.color = specifications?.color ?? '';
  frame.dataset.fabric = specifications?.type ?? '';
  const silhouette = specifications?.neck?.startsWith('Camisa') || specifications?.neck?.startsWith('Camisero') ? 'shirt-polo' : specifications?.neck?.startsWith('En V') ? 'shirt-v' : 'shirt';
  frame.append(icon(silhouette));
  return frame;
}

function growProgress(value, label) {
  const bar = element('progress', undefined, 'production-progress');
  bar.max = 100;
  bar.value = value;
  bar.setAttribute('aria-label', label);
  return bar;
}

function renderBoard() {
  const metrics = $('#order-metrics');
  metrics.replaceChildren();
  for (const [status, name] of orderFilters) {
    const button = element('button', undefined, 'order-metric');
    button.type = 'button';
    button.dataset.status = status;
    button.setAttribute('aria-pressed', String(orderFilter === status));
    const glyph = element('span', undefined, 'metric-icon');
    glyph.append(icon(name));
    const label = element('span', undefined, 'metric-text');
    label.append(element('strong', String(boardOrders.filter(order => order.status === status).length)), element('span', status));
    button.append(glyph,label);
    button.addEventListener('click', () => {
      orderFilter = orderFilter === status ? '' : status;
      filterOrders();
    });
    metrics.append(button);
  }
  renderOrderList();
}

function filterOrders() {
  ++viewRevision;
  result.replaceChildren();
  result.hidden = true;
  $('#order-list-panel').hidden = false;
  renderBoard();
  $('#order-list-title').scrollIntoView({ block:'nearest' });
  if (orderFilter) {
    [...document.querySelectorAll('.order-metric')].find(button => button.dataset.status === orderFilter)?.focus({ preventScroll:true });
  } else {
    $('#order-list-title').setAttribute('tabindex','-1');
    $('#order-list-title').focus({ preventScroll:true });
  }
}

function renderOrderList() {
  const list = $('#order-list');
  list.replaceChildren();
  const visible = boardOrders.filter(order => !orderFilter || order.status === orderFilter);
  $('#order-list-title').textContent = orderFilter || (activeProfile.role === 'planeamiento' ? 'Mis pedidos registrados' : 'Todos los pedidos');
  $('#show-order-all').hidden = !orderFilter;
  if (!visible.length) list.append(element('p','No hay pedidos en esta vista.','guidance'));
  for (const order of visible) {
    const row = element('button', undefined, 'order-row');
    row.type = 'button';
    const product = element('span', undefined, 'order-row-product');
    product.append(element('small', 'Pedido ' + order.code), element('strong', order.product));
    if (order.specifications) product.append(element('small', 'Talla ' + order.specifications.size + ' · ' + order.specifications.quantity + ' unidades'));
    const stage = element('span', order.status === 'Por aceptar' ? 'Pendiente de aceptación' : order.stage, 'order-row-stage');
    const progress = element('span', undefined, 'order-row-progress');
    if (order.status === 'Por aceptar') {
      progress.append(element('span', 'Sin iniciar'));
    } else {
      progress.append(element('strong', order.progress + ' %'), growProgress(order.progress, 'Avance de la etapa actual'));
    }
    row.append(garment(order.specifications),product,stage,progress,badge(order.status),icon('chevron'));
    row.addEventListener('click', () => {
      field.value = order.code;
      field.setCustomValidity('');
      $('#query-form').requestSubmit();
    });
    list.append(row);
  }
}

async function loadOrderBoard({ quiet = false } = {}) {
  const session = activeProfile;
  if (!quiet) showMessage($('#order-status'), 'Cargando pedidos…');
  try {
    const response = await api('/api/orders');
    if (session !== activeProfile || mode !== 'pedidos') return;
    boardOrders = response.records;
    renderBoard();
    showMessage($('#order-status'), '');
    if (response.options && !requestForm.elements.type.options.length) {
      for (const fieldName of ['type','size','neck','color']) {
        requestForm.elements[fieldName].replaceChildren(...response.options[fieldName].map(item => new Option(item,item)));
      }
      const finishes = $('#request-finishes');
      finishes.replaceChildren();
      for (const item of response.options.finishes) {
        const label = element('label');
        const input = element('input');
        input.type = 'checkbox';
        input.name = 'finishes';
        input.value = item;
        label.append(input,element('span',item));
        finishes.append(label);
      }
      $('#new-order-button').hidden = false;
    }
  } catch (error) {
    if (session === activeProfile && mode === 'pedidos') showMessage($('#order-status'),error.message,'error');
  }
}

function summarizeRequest() {
  const fields = new FormData(requestForm);
  const preview = $('#request-preview');
  const finishes = fields.getAll('finishes');
  const color = fields.get('color');
  const swatch = element('span', undefined, 'color-swatch');
  swatch.dataset.color = color;
  const palette = element('p');
  palette.append(swatch, element('span', color ?? ''));
  preview.replaceChildren(
    garment({ color, type:fields.get('type'), neck:fields.get('neck') }),
    element('strong','Polo ' + fields.get('type')?.toLowerCase()),
    element('p',fields.get('quantity') + ' unidades · Talla ' + fields.get('size')),
    element('p','Cuello ' + fields.get('neck').toLowerCase()),
    palette
  );
  if (finishes.length) preview.append(element('small', finishes.join(' · ')));
}

$('#new-order-button').addEventListener('click', () => {
  const panel = $('#order-request');
  if (!panel.hidden) {
    closeOrderRequest();
    return;
  }
  if (activeProfile?.role !== 'planeamiento') return;
  orderRequestKey ??= crypto.randomUUID();
  showMessage($('#request-message'),'');
  panel.hidden = false;
  $('#new-order-button').setAttribute('aria-expanded','true');
  summarizeRequest();
  requestForm.elements.type.focus();
});

function closeOrderRequest({ reset = false } = {}) {
  $('#order-request').hidden = true;
  $('#new-order-button').setAttribute('aria-expanded','false');
  if (reset) {
    requestForm.reset();
    orderRequestKey = undefined;
  }
}

$('#cancel-order').addEventListener('click', () => {
  closeOrderRequest({reset:true});
  $('#new-order-button').focus();
});
$('#show-order-all').addEventListener('click', () => { orderFilter = ''; filterOrders(); });
requestForm.addEventListener('input',summarizeRequest);
requestForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = requestForm.querySelector('button[type=submit]');
  const data = new FormData(requestForm);
  const session = activeProfile;
  button.disabled = true;
  showMessage($('#request-message'), 'Enviando solicitud…');
  try {
    const order = await api('/api/orders', {
      ...Object.fromEntries(data), finishes:data.getAll('finishes'), quantity:Number(data.get('quantity')), key:orderRequestKey
    });
    if (session !== activeProfile) return;
    closeOrderRequest({reset:true});
    if (mode === 'pedidos') {
      field.value = order.code;
      ++viewRevision;
      showOrder(order, 'Pedido registrado. Puedes solicitar otro y consultar el estado de todos tus pedidos en esta página.');
      loadOrderBoard({quiet:true});
    }
  } catch (error) {
    if (session === activeProfile) showMessage($('#request-message'),error.message,'error');
  } finally {
    button.disabled = false;
  }
});

function queryShortcut(label, query = label) {
  const button = element('button', label, 'example');
  button.type = 'button';
  button.addEventListener('click', () => {
    field.setCustomValidity('');
    field.value = query;
    $('#query-form').requestSubmit();
  });
  return button;
}

function selectMode(next, focus = false) {
  if(!activeProfile?.modes.includes(next))return;
  $('#commercial').hidden=true; clearInterval(commercialTimer);
  $('#floor-panel').hidden=true; clearInterval(floorTimer); ++floorRevision;
  $('.workspace').hidden=false;
  if(activeProfile){$('#title').textContent=activeProfile.panel;$('#profile-summary').textContent=summaries[activeProfile.role];}
  if (['cliente','planeamiento'].includes(activeProfile?.role)&&next==='pedidos') { openCommercial(); return; }
  if (!activeProfile?.modes.includes(next)) return;
  ++viewRevision;
  mode = next;
  for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  for (const button of document.querySelectorAll('[data-nav]')) button.setAttribute('aria-current', String(button.dataset.nav === mode));
  const reports = mode === 'reportes';
  if(reports){$('#title').textContent='Gestión de incidencias';$('#profile-summary').textContent='Registra una incidencia y consulta su estado y respuesta de Supervisión.';}
  document.body.dataset.mode = mode;
  const orders = mode === 'pedidos';
  $('#order-board').hidden = !orders;
  $('#order-list-panel').hidden = !orders;
  if (!orders) closeOrderRequest();
  else loadOrderBoard();
  $('#query-card').hidden = reports;
  $('#reports-card').hidden = !reports;
  $('#query-title').textContent = reports ? $('#reports-title').textContent : modes[mode].label;
  if (reports) {
    reportDetail.replaceChildren();
    createForm.reset();
    $('#incident-create').hidden = false;
    loadReports();
    return;
  }
  const settings = modes[mode];
  $('#query-label').textContent = settings.label;
  $('#query-hint').textContent = settings.hint;
  field.placeholder = mode === 'pedidos' ? 'Ej. 9090' : settings.examples[0];
  field.setCustomValidity('');
  field.value = '';
  result.replaceChildren();
  result.hidden = true;
  const examples = $('#examples');
  examples.replaceChildren();
  const prompts = activeProfile.role === 'planeamiento' && mode === 'pedidos'
    ? []
    : settings.examples;
  for (const example of prompts) examples.append(queryShortcut(example));
  if (focus && mode !== 'pedidos') field.focus();
}

const dateFormat = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' });
function localTime(value) {
  return dateFormat.format(new Date(value));
}
function dateOnly(value) {
  return value.split('-').reverse().join('/');
}

function provenance(target, content) {
  const box = element('div', undefined, 'provenance');
  box.append(element('strong','Fuente y actualización'), element('p',content));
  target.append(box);
}

function panelHeading(name, label) {
  const heading = element('div',undefined,'panel-heading');
  heading.append(icon(name),element('strong',label));
  return heading;
}

function procedureCard(parent, response) {
  if (response.kind !== 'procedure') {
    parent.append(element('p', response.title));
    return;
  }
  const { procedure, incident } = response;
  const grid = element('div', undefined, 'procedure-panels');
  const guide = element('section', undefined, 'content-panel');
  const contact = element('section', undefined, 'content-panel');
  const steps = element('ol',undefined,'procedure-steps');
  for (const step of procedure.steps) steps.append(element('li', step));
  guide.append(panelHeading('document','Procedimiento'),element('h4',response.title),element('p', procedure.section + ' · ' + response.area),steps);
  provenance(guide, procedure.source + ' · ' + procedure.version + ' · ' + dateOnly(procedure.date));
  contact.append(panelHeading('people','A quién avisar'),element('h4',incident?.title ?? 'Responsable no registrado'));
  if (incident) provenance(contact, incident.source + ' · ' + incident.version + ' · ' + dateOnly(incident.date));
  grid.append(guide,contact);
  parent.append(grid);

  parent.append(element('p', 'Los registros son simulados. El personal responsable decide cualquier intervención en planta.', 'guidance'));
}

function historyCard(parent, events) {
  const box = element('details', undefined, 'history');
  box.append(element('summary', 'Historial de cambios'));
  if (!events.length) box.append(element('p','Todavía no hay cambios registrados.'));
  const list = element('ol');
  for (const event of events) {
    const item = element('li');
    item.append(element('strong', event.action + ' · ' + event.author), element('p', localTime(event.occurred_at)));
    if (event.previous_value !== null) item.append(element('p', 'Anterior: ' + event.previous_value));
    item.append(element('p', 'Nuevo: ' + event.new_value), element('p', 'Motivo: ' + event.reason));
    list.append(item);
  }
  if (events.length) box.append(list);
  parent.append(box);
}

function editor(parent, title, label, inputs, save, onSaved) {
  const container = element('details', undefined, 'editor');
  container.append(element('summary', title));
  const form = element('form', undefined, 'editor-form');
  for (const definition of inputs) {
    const group = element('label', definition.label);
    const input = element(definition.multiline ? 'textarea' : 'input');
    input.name = definition.name;
    if (!definition.multiline) input.type = definition.type ?? 'text';
    for (const [property, value] of Object.entries(definition.props ?? {})) input[property] = value;
    group.append(input);
    form.append(group);
  }
  const submit = element('button', label, 'primary');
  submit.type = 'submit';
  const status = element('p');
  status.setAttribute('role','status');
  form.append(submit, status);
  container.append(form);
  parent.append(container);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    showMessage(status, 'Guardando…');
    const revision = viewRevision;
    try {
      const data = await save(Object.fromEntries(new FormData(form)));
      if (revision === viewRevision) onSaved(data);
    } catch (error) {
      showMessage(status, error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });
}

const stageIcons = {
  'Materia prima':'spool', Tejeduría:'grid', 'Tintorería y acabado de tela':'drop', 'Tintorería de hilo':'drop',
  Corte:'cut', 'Bordado de piezas':'needle', Costura:'sew', 'Lavandería de prenda':'wash',
  'Estampado de tela':'paint', 'Acabado de prenda':'shirt', Empaque:'package', Despacho:'truck'
};

function showOrder(order, message) {
  const hero = element('div', undefined, 'order-detail-hero');
  const identity = element('div', undefined, 'order-detail-product');
  const overline = element('div', undefined, 'order-detail-label');
  overline.append(element('span',order.title), badge(order.status));
  identity.append(overline,element('h3',order.product));
  identity.append(element('p', order.status === 'Por aceptar' ? 'Pendiente de aceptación por Supervisión' : order.stage));
  const meter = element('div', undefined, 'order-detail-meter');
  const caption = order.status === 'Terminado' ? 'Producción completa' : order.status === 'En proceso' ? 'Avance de la etapa actual' : 'Producción pendiente';
  meter.append(element('span',caption));
  meter.append(element('strong',order.progress + ' %'), growProgress(order.progress, caption));
  meter.append(element('small', order.completedStages + ' de ' + order.totalStages + ' etapas completas'));
  hero.append(garment(order.specifications),identity,meter);

  $('#order-list-panel').hidden = true;
  result.replaceChildren();
  if (mode === 'pedidos') {
    const back = element('button', 'Volver a la bandeja', 'example back-to-board');
    back.type = 'button';
    back.addEventListener('click',filterOrders);
    result.append(back);
  }
  if (message) result.append(element('p', message, 'saved-message'));
  result.append(hero);
  const options = order.specifications;
  if (options) {
    const facts = element('dl', undefined, 'order-facts');
    const attributes = [['Tipo', options.type],['Talla', options.size],['Cuello',options.neck],['Color',options.color],
      ['Cantidad',options.quantity + ' unidades']];
    if (options.finishes?.length) attributes.push(['Acabados',options.finishes.join(' · ')]);
    if (Object.hasOwn(order,'delivery')) attributes.push(['Entrega estimada',order.delivery ? dateOnly(order.delivery) : 'Sin fecha estimada']);
    for (const [label,value] of attributes) {
      const item = element('div');
      item.append(element('dt',label),element('dd',value));
      facts.append(item);
    }
    result.append(facts);
  } else if (Object.hasOwn(order,'delivery')) {
    result.append(element('p', order.delivery ? 'Entrega estimada: ' + dateOnly(order.delivery) : 'Sin fecha estimada'));
  }
  if (order.stages) {
    const route = element('ol', undefined, 'route');
    const heading = element('h4', 'Ruta de producción', 'route-title');
    for (const stage of order.stages) {
      const step = element('li', undefined, 'route-step');
      step.dataset.status = stage.status;
      if (stage.status === 'En proceso') step.setAttribute('aria-current','step');
      const marker = element('span',undefined,'route-marker');
      if (stage.status === 'Completada') marker.append(icon('check'));
      const stageIcon = element('span',undefined,'route-icon');
      stageIcon.append(icon(stageIcons[stage.name] ?? 'package'));
      const info = element('div');
      info.append(element('strong',stage.name),element('span',stage.segment,'route-segment'));
      const status = badge(stage.status);
      if (stage.status === 'En proceso') status.append(element('strong',stage.progress + ' %'));
      step.append(marker,stageIcon,info,status);
      route.append(step);
    }
    result.append(heading,route);
  }
  provenance(result, order.source + ' · ' + localTime(order.updated) + ' (Perú)');
  const reason = { label: 'Motivo del cambio', name: 'reason', multiline: true, props: { required: true, maxLength: 500, rows: 2 } };
  const saved = data => {
    showOrder(data, 'Cambio guardado en el registro simulado.');
    if (mode === 'pedidos') loadOrderBoard({quiet:true});
  };
  if (order.edit === 'accept') {
    editor(result,'Aceptar pedido','Confirmar aceptación',[],
      () => api('/api/orders/' + order.code + '/aceptar',{version:order.version},'PATCH'),
      data => {
        showOrder(data,'Pedido aceptado. Está por iniciar.');
        if(mode === 'pedidos') loadOrderBoard({quiet:true});
      });
  }
  if (order.edit === 'start') {
    editor(result,'Iniciar producción','Confirmar inicio',[],
      () => api('/api/orders/' + order.code + '/iniciar',{version:order.version},'PATCH'),
      data => {
        showOrder(data,'Producción iniciada. La primera etapa sigue al 0 %.');
        if (mode === 'pedidos') loadOrderBoard({quiet:true});
      });
  }
  if (order.edit === 'advance') {
    editor(result, 'Registrar avance en ' + order.stage, 'Confirmar avance', [
      { label: 'Nuevo avance (%)', name: 'progress', type: 'number', props: { required: true, min: order.progress + 1, max: 100, step: 1 } }, reason
    ], values => api('/api/orders/' + order.code + '/avance', { ...values, progress: Number(values.progress), version: order.version, position: order.position }, 'PATCH'), saved);
  }
  if (order.edit === 'eta') {
    editor(result, 'Editar fecha estimada', 'Confirmar fecha', [
      { label: 'Nueva fecha estimada', name: 'date', type: 'date', props: { required: true, value: order.delivery ?? '' } }, reason
    ], values => api('/api/orders/' + order.code + '/entrega', { ...values, version: order.version }, 'PATCH'), saved);
  }
  if (order.history?.length) historyCard(result, order.history);
  result.hidden = false;
  if (mode === 'pedidos') {
    result.querySelector('h3').setAttribute('tabindex','-1');
    result.querySelector('h3').focus({preventScroll:true});
    result.scrollIntoView({block:'nearest'});
  }
}

function showResponse(response) {
  if (response.kind === 'order') {
    showOrder(response);
    return;
  }
  result.replaceChildren();
  if (response.kind === 'procedure') procedureCard(result, response);
  else if(response.kind==='floor_answer'){result.append(element('h3',response.title),element('p',response.guidance),element('small',response.source),...(response.tab==='reportes'?[actionButton('Mis incidencias',()=>selectMode('reportes',true),'primary')]:[]));}
  else {
    result.append(element('h3', response.title), element('p', response.guidance ?? 'Revisa el tipo de consulta o pregunta por un dato disponible para tu perfil.'));
    if (response.suggestions?.length) {
      const suggestions = element('div', undefined, 'search-suggestions');
      for (const item of response.suggestions) suggestions.append(queryShortcut(item.label, item.query));
      result.append(suggestions);
    }
  }
  result.hidden = false;
}

async function loadReports(message = '') {
  const revision = viewRevision;
  const list = $('#reports-list');
  list.replaceChildren();
  showMessage(reportStatus, 'Cargando incidencias…');
  try {
    const { records, categories } = await api('/api/incidents');
    if (revision !== viewRevision) return;
    const select = $('#incident-type');
    const selected = select.value;
    select.replaceChildren(new Option('Selecciona un tipo', ''), ...categories.map(category => new Option(category, category)));
    if (categories.includes(selected)) select.value = selected;
    const reportSummary = $('#report-summary');
    reportSummary.replaceChildren();
    const searchBox=$('#incident-search'),statusFilter=$('#incident-filter');
    const draw=()=>{
      list.replaceChildren();const q=searchBox.value.trim().toLowerCase();const subset=records.filter(r=>(statusFilter.value==='Todos'||r.status===statusFilter.value)&&[r.code,r.category,r.area,r.author,r.description,r.lot].join(' ').toLowerCase().includes(q));
      if(!subset.length)list.append(element('p','No hay incidencias que coincidan con la búsqueda.','guidance'));
      for(const record of subset){const button=element('button',undefined,'report-row');button.type='button';const name=element('span',undefined,'report-name');name.append(element('strong',record.category),element('small',record.code+' · '+record.area+' · '+localTime(record.updated_at)));button.append(icon('report'),name,badge(record.status),icon('chevron'));button.addEventListener('click',()=>openReport(record.code));list.append(button);}
      for(const b of reportSummary.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.status===statusFilter.value));
    };
    for (const [status,symbol] of [['Reportada','report'],['En revisión','clock'],['Cerrada','check']]) {
      const card=element('button',undefined,'report-tally');card.type='button';card.dataset.status=status;card.append(icon(symbol),element('strong',String(records.filter(row=>row.status===status).length)),badge(status));card.addEventListener('click',()=>{statusFilter.value=statusFilter.value===status?'Todos':status;draw();});reportSummary.append(card);
    }
    searchBox.oninput=draw;statusFilter.onchange=draw;draw();
    showMessage(reportStatus, message);
  } catch (error) {
    if (revision === viewRevision) showMessage(reportStatus, error.message, 'error');
  }
}

async function openReport(code) {
  const revision = ++viewRevision;
  reportDetail.replaceChildren(element('p','Abriendo incidencia…'));
  try {
    const data = await api('/api/incidents/' + code);
    if (revision === viewRevision) showReport(data);
  } catch (error) {
    if (revision === viewRevision) reportDetail.replaceChildren(element('p',error.message));
  }
}

function showReport(data) {
  const { record } = data;
  const header = element('div',undefined,'report-detail-header');
  header.append(panelHeading('report',record.category),badge(record.status));
  reportDetail.replaceChildren(header,element('h3', record.code),element('p','Área: '+record.area+' · Reportado por: '+record.author));
  reportDetail.append(element('h4', 'Descripción'), element('p', record.description, 'report-description'));
  if (record.description !== record.original_description) {
    reportDetail.append(element('h4','Descripción original'), element('p',record.original_description,'report-description'));
  }
  if (record.lot) reportDetail.append(element('p','Lote: ' + record.lot));
  if (record.resolution) reportDetail.append(element('p','Resolución: ' + record.resolution));
  provenance(reportDetail, data.source + ' · ' + localTime(record.updated_at) + ' (Perú)');
  const reference = element('details', undefined, 'history');
  reference.append(element('summary','Procedimiento y responsable'));
  procedureCard(reference, data.reference);
  reportDetail.append(reference);
  historyCard(reportDetail, data.history);

  const update = (values) => api('/api/incidents/' + record.code, { ...values, version: record.version }, 'PATCH');
  const saved = edited => { showReport(edited); loadReports('Cambio guardado en ' + edited.record.code + '.'); };
  if (data.edit === 'description') {
    editor(reportDetail, 'Corregir descripción', 'Confirmar corrección', [
      { label: 'Descripción corregida', name: 'description', multiline: true, props: { required: true, maxLength: 2000, rows: 3, value: record.description } },
      { label: 'Motivo (opcional)', name: 'reason', props: { maxLength: 500 } }
    ], update, saved);
  }
  if (data.nextStatus) {
    const closing = data.nextStatus === 'Cerrada';
    editor(reportDetail, closing ? 'Cerrar incidencia' : 'Pasar a En revisión', closing ? 'Confirmar cierre' : 'Confirmar revisión', [
      { label: closing ? 'Nota de resolución' : 'Nota de revisión (opcional)', name: 'note', multiline: true, props: { required: closing, maxLength: 500, rows: 2 } }
    ], values => update({ ...values, status: data.nextStatus }), saved);
  }
}

createForm.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = createForm.querySelector('button[type=submit]');
  const revision = viewRevision;
  submit.disabled = true;
  showMessage(reportStatus, 'Guardando…');
  try {
    const { code } = await api('/api/incidents', Object.fromEntries(new FormData(createForm)));
    if (revision !== viewRevision) return;
    createForm.reset();
    await loadReports('Incidencia guardada: ' + code);
    if (revision === viewRevision) await openReport(code);
  } catch (error) {
    if (revision === viewRevision) showMessage(reportStatus, error.message, 'error');
  } finally {
    submit.disabled = false;
  }
});

for (const button of document.querySelectorAll('[data-mode], [data-nav]')) {
  button.addEventListener('click', () => selectMode(button.dataset.mode ?? button.dataset.nav, true));
}
field.addEventListener('input', () => {
  field.setCustomValidity('');
  ++viewRevision;
  result.hidden = true;
  if (mode === 'pedidos') $('#order-list-panel').hidden = false;
});
$('#query-form').addEventListener('submit', async event => {
  event.preventDefault();
  const query = field.value.trim();
  if (!query) {
    field.setCustomValidity('Escribe una consulta.');
    field.reportValidity();
    return;
  }
  const revision = ++viewRevision;
  result.replaceChildren(element('p', 'Consultando…'));
  result.hidden = false;
  try {
    const response = await api('/api/query', { mode, query });
    if (revision === viewRevision) showResponse(response);
  } catch (error) {
    if (revision === viewRevision) result.replaceChildren(element('p',error.message));
  }
});




const fmtMoney=n=>'S/ '+(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function actionButton(label, fn, cls='example',symbol){const b=element('button',undefined,cls);b.type='button';if(symbol)b.append(icon(symbol));b.append(element('span',label));b.addEventListener('click',fn);return b;}
function commercialNode(tag,text,cls){return element(tag,text,cls);}
async function openCommercial(){
 clearInterval(commercialTimer); clearInterval(floorTimer); ++floorRevision; $('#floor-panel').hidden=true;
 $('.workspace').hidden=true; document.body.dataset.mode='comercial'; $('#title').textContent=activeProfile.panel; $('#profile-summary').textContent=summaries[activeProfile.role];
 const panel=$('#commercial');panel.hidden=false;
 for(const b of document.querySelectorAll('[data-nav]'))b.setAttribute('aria-current',String(b.dataset.nav==='pedidos'));
 panel.replaceChildren(element('h2','Cargando pedidos…'));
 await refreshCommercial();
 commercialTimer=setInterval(()=>{if(!activeProfile||!['cliente','planeamiento'].includes(activeProfile.role)){clearInterval(commercialTimer);return;}if($('#commercial').dataset.view==='orders'&&!$('#commercial form')&&!$('#commercial').contains(document.activeElement))refreshCommercial({background:true});},15000);
}
async function refreshCommercial({background=false}={}){
 const session=activeProfile;
 try{const data=await api('/api/commercial');if(session!==activeProfile||$('#commercial').hidden||(background&&$('#commercial').dataset.view!=='orders'))return;commercialData=data;renderCommercial();}
 catch(e){if(session===activeProfile&&!background)$('#commercial').replaceChildren(element('p',e.message));}
}
function renderCommercial(){
 const p=$('#commercial'),client=activeProfile.role==='cliente',data=commercialData;
 p.replaceChildren();p.dataset.view='orders';
 const header=element('div',undefined,'board-header commercial-board-header'),heading=element('div',undefined,'commercial-heading');
 heading.append(element('h2',client?'Mis pedidos':'Bandeja de Planeamiento'),element('p',client?'Registra tus pedidos y revisa cada actualización.':'Acepta, rechaza o propone cambios a los pedidos.'));
 const tools=element('div',undefined,'commercial-toolbar');
 tools.append(actionButton('Actualizar',refreshCommercial,'example','refresh'));
 if(client)tools.append(actionButton('Nuevo pedido',()=>startOrderWizard(),'primary','plus'));else tools.append(actionButton('Catálogo y precios',openCatalogAdmin,'example','layers'));
 header.append(heading,tools);p.append(header);
 const counts=element('div',undefined,'commercial-metrics'),statButtons=[];
 const states=[['En revisión comercial','report'],['Cotización emitida','exchange'],['Aceptado','check'],['Rechazado','x']];
 const groupStatus=r=>r.status==='Pendiente'?'En revisión comercial':r.status==='Contrapropuesta'?'Cotización emitida':r.status;
 for(const [status,symbol] of states){
   const card=element('button',undefined,'commercial-stat');card.type='button';card.dataset.status=status;
   const glyph=element('span',undefined,'commercial-stat-icon');glyph.append(icon(symbol));
   const values=element('span',undefined,'commercial-stat-values');
   values.append(element('strong',String(data.records.filter(r=>groupStatus(r)===status).length)),element('span',status));
   card.append(glyph,values);counts.append(card);statButtons.push(card);
   card.addEventListener('click',()=>{commercialFilter=commercialFilter===status?'Todos':status;filter.value=commercialFilter;draw();});
 }
 p.append(counts);
 const updates=element('details',undefined,'commercial-notices');updates.open=commercialNotificationsOpen;
 const summary=element('summary');summary.append(element('span','Notificaciones · '+data.events.length));updates.append(summary);
 for(const e of data.events.slice(0,12))updates.append(element('p','Solicitud S'+e.request_id+' · '+e.note+' · '+localTime(e.created_at)));
 if(!data.events.length)updates.append(element('p','Todavía no tienes notificaciones.'));
 updates.addEventListener('toggle',()=>{commercialNotificationsOpen=updates.open;});p.append(updates);
 const filterBar=element('div',undefined,'commercial-filter-bar'),filter=element('select');filter.setAttribute('aria-label','Filtrar pedidos por estado');
 for(const x of ['Todos','En revisión comercial','Cotización emitida','Aceptado','Rechazado'])filter.append(new Option(x,x));filter.value=commercialFilter;
 filterBar.append(filter);p.append(filterBar);
 const search=element('input');search.placeholder='Buscar por código, empresa, RUC, prenda o estado';search.value=commercialSearch;search.setAttribute('aria-label','Buscar pedidos');filterBar.append(search);const list=element('div',undefined,'commercial-list');p.append(list);
 function draw(){
   list.replaceChildren();for(const button of statButtons)button.setAttribute('aria-pressed',String(button.dataset.status===commercialFilter));
   const visible=data.records.filter(r=>(commercialFilter==='Todos'||groupStatus(r)===commercialFilter)&&[r.code,r.quote,r.company,r.ruc,r.status,...r.items.map(i=>i.name+' '+(i.sku||'')+' '+i.color+' '+i.size)].join(' ').toLowerCase().includes(search.value.toLowerCase()));
   if(!visible.length){const empty=element('div',undefined,'commercial-empty');empty.append(icon('package'),element('h3','Sin pedidos en esta vista'),element('p','Aquí aparecerán las solicitudes que coincidan con el estado seleccionado.'));list.append(empty);}
   for(const r of visible){
     const card=element('article',undefined,'commercial-card'),top=element('div',undefined,'commercial-order-head');
     const ident=element('div',undefined,'commercial-order-identity'),glyph=element('span',undefined,'commercial-order-icon');glyph.append(icon('package'));
     const title=element('div',undefined,'commercial-order-name');title.append(element('h3',(r.code||r.quote||'Solicitud S'+r.id)+' · '+r.company),element('p','RUC '+r.ruc+' · '+r.contact+' · DNI '+r.dni));ident.append(glyph,title);top.append(ident,badge(r.status));card.append(top);
     const table=element('div',undefined,'commercial-items');
     for(const i of r.items){const line=element('div');line.append(element('span',i.name+' · '+i.size+' · '+i.color+' × '+i.quantity+(i.sku?' · '+i.sku:'')),element('strong',orderCurrency(i.quantity*i.unit,r.currency)));table.append(line);}card.append(table);
     const amounts=element('div',undefined,'commercial-amounts');
     amounts.append(element('span','Base imponible '+orderCurrency(r.subtotal,r.currency)),element('span','IGV '+orderCurrency(r.tax,r.currency)),element('strong',r.pricing?.custom?'Requiere cotización personalizada':'Total '+orderCurrency(r.total,r.currency)));card.append(amounts);
     if(r.note)card.append(element('p','Observación: '+r.note,'commercial-note'));
     const buttons=element('div',undefined,'commercial-actions');
     const change=async(action)=>{try{await api('/api/commercial/'+r.id+'/'+action,{version:r.version},'PATCH');await refreshCommercial();}catch(e){alert(e.message);}};
     if((client&&['Contrapropuesta','Cotización emitida'].includes(r.status))||(!client&&r.status==='Pendiente'))buttons.append(actionButton(r.config?'Aprobar cotización':'Aceptar',()=>change('aceptar'),'primary','check'),actionButton('Rechazar',()=>change('rechazar'),'example','x'));
     if(!client&&r.config&&['En revisión comercial','Cotización emitida'].includes(r.status)){buttons.append(actionButton('Emitir cotización',()=>change('cotizar'),'primary','document'),actionButton('Editar configuración',()=>startOrderWizard(r),'example','exchange'),actionButton('Rechazar',()=>change('rechazar'),'example','x'));}
     if(r.config){const details=element('details',undefined,'quote-details');details.append(element('summary','Especificaciones y logística'));for(const cfg of r.config.configs){details.append(element('p',cfg.product+' · '+cfg.material+' · '+Object.entries(cfg.attributes).map(([k,v])=>k+': '+v).join(' · ')+' · '+cfg.finishes.join(', ')));}details.append(element('p','Fecha solicitada: '+r.config.logistics.requiredDate+' · '+r.config.logistics.dispatch+' · '+r.config.logistics.currency));card.append(details);for(const doc of r.documents||[]){const link=element('a','Cotización PDF · V'+doc.revision,'example');link.href='/api/commercial/quotes/'+doc.id;link.download='';buttons.append(link);}for(const doc of r.attachments||[]){const link=element('a','Adjunto · '+doc.name,'example');link.href='/api/commercial/attachments/'+doc.id;buttons.append(link);}}
     if(r.status==='Aceptado'){const track=element('div',undefined,'quote-track');const live=r.work||[];const phase=r.fulfillment_stage||(!r.production_code?'Pedido confirmado':!live.length?'Planeamiento':live.every(w=>w.status==='Validada')?'En control de calidad':live.some(w=>w.status==='En proceso')?'En producción':'Programado para producción');track.append(element('strong',phase));const stages=['Pedido confirmado','Planeamiento','Programado para producción','En producción','En control de calidad','Empaquetado','Listo para despacho','Despachado','Entregado'],progress=element('div',undefined,'quote-timeline');stages.forEach((name,i)=>{const n=element('span',name);n.dataset.done=String(i<=stages.indexOf(phase));progress.append(n);});track.append(progress);if(r.committed_date)track.append(element('p','Fecha comprometida: '+r.committed_date));for(const w of live)track.append(element('p',w.area+' · '+w.product+' · '+w.status+' · '+w.conforming+'/'+w.target+' '+w.unit));track.append(element('small','El despacho y la entrega requieren confirmación operativa.'));card.append(track);
       if(!client&&r.production_code){const next={'Producción':'Empaquetado','Empaquetado':'Listo para despacho','Listo para despacho':'Despachado','Despachado':'Entregado'}[r.fulfillment_stage||'Producción'];if(next)buttons.append(actionButton('Confirmar '+next.toLowerCase(),async()=>{const note=prompt('Describe la verificación realizada y las condiciones de entrega.');if(!note)return;try{await api('/api/commercial/'+r.id+'/logistica',{stage:next,note},'POST');await refreshCommercial();}catch(e){alert(e.message);}},'example','check'));buttons.append(actionButton('Fecha comprometida',async()=>{const date=prompt('Fecha comprometida YYYY-MM-DD',r.committed_date||'');if(!date)return;const note=prompt('Motivo / capacidad verificada');if(!note)return;try{await api('/api/commercial/'+r.id+'/logistica',{date,note},'POST');await refreshCommercial();}catch(e){alert(e.message);}},'example','calendar'));}}
     if(!client&&['Pendiente','Contrapropuesta'].includes(r.status))buttons.append(actionButton(r.status==='Pendiente'?'Editar y enviar propuesta':'Revisar contrapropuesta',()=>commercialForm(r),'example','exchange'));
     if(r.invoice){card.append(element('p','Factura '+r.invoice+' · Crédito a 15 días · Vence '+r.due,'commercial-invoice'));const a=element('a',undefined,'primary');a.append(icon('download'),element('span','Descargar factura PDF'));a.href='/api/commercial/'+r.id+'/pdf';a.download='DEMO-'+r.invoice+'.pdf';buttons.append(a);}
     if(buttons.children.length)card.append(buttons);list.append(card);
   }
 }
 filter.addEventListener('change',()=>{commercialFilter=filter.value;draw();});search.addEventListener('input',()=>{commercialSearch=search.value;draw();});draw();
}
function commercialForm(record){
 const p=$('#commercial');p.replaceChildren();p.dataset.view='form';const title=element('div',undefined,'commercial-form-heading');const titleText=element('div');titleText.append(element('span',record?'PLANEAMIENTO · NEGOCIACIÓN':'PORTAL DE CLIENTES','tag'),element('h2',record?'Editar propuesta':'Registrar pedido'));if(record)titleText.append(element('p','Solicitud S'+record.id+' · '+record.company,'commercial-intro'));title.append(titleText,actionButton('Volver a pedidos',renderCommercial,'example','chevron'));p.append(title);
 const f=element('form',undefined,'commercial-edit');p.append(element('p',record?'Revisa las condiciones y envía los cambios al cliente.':'Completa los datos de tu empresa y añade las prendas que necesitas. Los precios son referenciales.', 'commercial-intro'),f);
 const input=(label,name,value,pattern)=>{const l=element('label',label),i=element('input');i.name=name;i.value=value||'';i.required=true;if(pattern)i.pattern=pattern;l.append(i);f.append(l);return i;};
 if(!record){const info=element('div',undefined,'commercial-company');f.append(element('h3','01 · Datos de la empresa'),info);for(const [label,name,pattern] of [['Razón social','company',''],['RUC (11 dígitos)','ruc','[0-9]{11}'],['Nombre del solicitante','contact',''],['DNI (8 dígitos)','dni','[0-9]{8}']]){const i=input(label,name,'',pattern);info.append(i.parentElement);i.placeholder=label;if(pattern)i.inputMode='numeric';if(name==='ruc')i.maxLength=11;if(name==='dni')i.maxLength=8;}}
 const lines=element('div',undefined,'commercial-lines');f.append(element('h3','02 · Productos del pedido'),lines);const total=element('div',undefined,'commercial-total');let itemRows=[];
 function add(i={}){const row=element('div',undefined,'commercial-line'),prod=element('select'),size=element('select'),color=element('input'),qty=element('input');for(const x of commercialData.products)prod.append(new Option(x.name+' · '+fmtMoney(x.price_cents),x.id));for(const x of ['XS','S','M','L','XL','XXL'])size.append(new Option(x,x));prod.value=i.product||commercialData.products[0].id;size.value=i.size||'M';color.placeholder='Color';color.value=i.color||'Natural';color.required=true;color.maxLength=40;qty.type='number';qty.min=1;qty.max=10000;qty.value=i.quantity||50;qty.required=true;
 for(const [label,node] of [['Producto',prod],['Talla',size],['Color',color],['Cantidad',qty]]){const l=element('label',label);l.append(node);row.append(l);}
 const entry={row,prod,size,color,qty};itemRows.push(entry);row.append(actionButton('Quitar',()=>{if(itemRows.length>1){itemRows=itemRows.filter(x=>x!==entry);row.remove();calc();}},'example','x'));lines.append(row);calc();}
 function calc(){let v=itemRows.reduce((a,r)=>a+(commercialData.products.find(x=>x.id===r.prod.value)?.price_cents||0)*Number(r.qty.value||0),0);const tax=Math.round(v*.18);total.replaceChildren();const values=element('div',undefined,'commercial-total-breakdown');for(const [label,amount] of [['Subtotal',v],['IGV (18 %)',tax]]){const cell=element('div');cell.append(element('span',label),element('strong',fmtMoney(amount)));values.append(cell);}const grand=element('div',undefined,'commercial-total-grand');grand.append(element('span','Total del pedido'),element('strong',fmtMoney(v+tax)));total.append(values,grand);}
 (record?.items||[{}]).forEach(add);
 f.append(actionButton('Agregar producto',()=>{if(itemRows.length<30)add();},'example','plus'),total);
 const note=record?input('Motivo de la modificación','note'):null;if(note){note.placeholder='Ej. Disponibilidad de stock o ajuste de cantidad';note.value=record.note||'';note.maxLength=300;}
 const btn=element('button',record?'Enviar contrapropuesta':'Enviar pedido','primary');btn.type='submit';const actions=element('div',undefined,'commercial-form-actions');actions.append(actionButton('Cancelar',renderCommercial),btn);f.append(actions);const msg=element('p',undefined,'commercial-feedback');msg.setAttribute('role','alert');f.append(msg);f.addEventListener('input',calc);
 f.addEventListener('submit',async e=>{e.preventDefault();btn.disabled=true;const payload={...Object.fromEntries(new FormData(f)),items:itemRows.map(r=>({product:r.prod.value,size:r.size.value,color:r.color.value,quantity:Number(r.qty.value)}))};try{if(record)await api('/api/commercial/'+record.id+'/editar',{...payload,version:Number(record.version)},'POST');else await api('/api/commercial/solicitar',payload,'POST');commercialFilter='Todos';await refreshCommercial();}catch(e){msg.textContent=e.message;msg.dataset.state='error';btn.disabled=false;}});
}

function setupFloorNav(session){
 const nav=$('#floor-nav');nav.replaceChildren();nav.hidden=['cliente','operario'].includes(session.role);
 $('.sidebar>nav').hidden=false;
 $('.sidebar-label').hidden=false;
 if(['cliente','operario'].includes(session.role))return;
 const group=(name,links)=>{const d=element('details',undefined,'floor-nav-group');d.open=!window.matchMedia('(max-width:700px)').matches||name==='GENERAL';d.append(element('summary',name));for(const [label,tab,symbol,old] of links){const b=actionButton(label,()=>{if(old){selectMode(tab,true);for(const n of nav.querySelectorAll('button'))n.removeAttribute('aria-current');b.setAttribute('aria-current','true');}else openFloor(tab);},'nav-item',symbol);b.dataset.floorTab=tab;d.append(b);}nav.append(d);};
 if(session.role==='supervisor')group('GESTIÓN DE PLANTA',[['Órdenes de trabajo','supervision','package'],['Asignar orden','asignar','plus'],['Solicitudes de materiales','atencion','report'],['Registros de operarios','registros','activity']]);
 else group('PRODUCCIÓN',[['Liberar y seguir pedidos','plan','package']]);
}
function floorTitle(tab){return ({inicio:'Mi jornada',asistente:'Asistente de piso',ordenes:'Mis órdenes de trabajo',produccion:'Mi producción',calidad:'Control de calidad',fichas:'Fichas técnicas',merma:'Registro de mermas',maquinaria:'Reporte de maquinaria',materiales:'Solicitud de materiales',rendimiento:'Mi rendimiento',asistencia:'Mi asistencia',historial:'Historial de actividades',notificaciones:'Notificaciones',perfil:'Mi perfil',supervision:'Órdenes de trabajo',asignar:'Asignar orden de trabajo',atencion:'Solicitudes de materiales',registros:'Registros de operarios',plan:'Liberación y seguimiento de producción'})[tab]||tab;}
async function openFloor(tab){
 const rev=++floorRevision,session=activeProfile;floorTab=tab;clearInterval(floorTimer);clearInterval(commercialTimer);
 $('#commercial').hidden=true;$('.workspace').hidden=true;$('#floor-panel').hidden=false;document.body.dataset.mode='piso';
 $('#title').textContent=floorTitle(tab);$('#profile-summary').textContent='Control operativo · información simulada de la hackatón.';
 for(const n of $('#floor-nav').querySelectorAll('button'))n.setAttribute('aria-current',String(n.dataset.floorTab===tab));
 const panel=$('#floor-panel');panel.replaceChildren(element('p','Cargando información…','query-card'));
 try{const data=await api('/api/floor');if(rev!==floorRevision||session!==activeProfile)return;floorData=data;renderFloor();}
 catch(e){if(rev===floorRevision)panel.replaceChildren(element('p',e.message,'query-card'));}
}
function floorText(title,body,cls){const card=element('section',undefined,cls||'floor-card');card.append(element('h3',title),element('p',body));return card;}
function floorDur(ms){const n=Math.max(0,Math.floor(ms/1000));return String(Math.floor(n/3600)).padStart(2,'0')+':'+String(Math.floor(n/60)%60).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function floorLive(w){const delta=Math.max(0,Date.now()-Date.parse(w.state_since));return {eff:w.effective_ms+(w.status==='En proceso'?delta:0),stop:w.interrupted_ms+(['Pausada','Bloqueada'].includes(w.status)?delta:0)};}
function floorId(id){return 'OT-'+String(id).padStart(3,'0');}
function floorPct(num,den){return den?Math.round(num/den*1000)/10+' %':'Sin datos';}
function floorStat(label,value,symbol){const n=element('div',undefined,'floor-stat');const i=element('span',undefined,'floor-stat-icon');i.append(icon(symbol));n.append(i,element('strong',String(value)),element('span',label));return n;}
function floorSection(parent,title,subtitle){const c=element('section',undefined,'floor-card');const h=element('div',undefined,'board-header');const a=element('div');a.append(element('h2',title));if(subtitle)a.append(element('p',subtitle));h.append(a);c.append(h);parent.append(c);return c;}
function floorField(form,label,name,options={},value=''){
 const l=element('label',label),n=Array.isArray(options.choices)?element('select'):element(options.type==='textarea'?'textarea':'input');n.name=name;
 if(options.choices){for(const c of options.choices){const [val,txt]=Array.isArray(c)?c:[c,c];n.append(new Option(txt,val));}if(value!=='')n.value=value;}
 else{if(n.tagName==='INPUT')n.type=options.type||'text';n.value=value;if(options.min!==undefined)n.min=options.min;if(options.step)n.step=options.step;if(options.max)n.max=options.max;if(options.placeholder)n.placeholder=options.placeholder;if(options.maxLength)n.maxLength=options.maxLength;}
 n.required=options.required!==false;l.append(n);form.append(l);return n;
}
function floorForm(parent,fn,label='Guardar registro'){
 const f=element('form',undefined,'floor-form');parent.append(f);const msg=element('p',undefined,'floor-message');
 f.finish=()=>{const b=element('button',label,'primary');b.type='submit';const a=element('div',undefined,'floor-form-actions');a.append(b,msg);f.append(a);};
 f.addEventListener('submit',async e=>{e.preventDefault();const b=f.querySelector('[type=submit]');b.disabled=true;msg.textContent='Guardando…';try{await fn(Object.fromEntries(new FormData(f)),f);await openFloor(floorTab);}catch(err){msg.textContent=err.message;msg.dataset.state='error';b.disabled=false;}});
 return f;
}
async function floorPost(endpoint,payload){return api('/api/floor/'+endpoint,payload,'POST');}
function floorOrderCard(w,sup=false){
 const card=element('article',undefined,'floor-order-card');const top=element('div',undefined,'board-header'),title=element('div');
 title.append(element('h3',floorId(w.id)+' · '+w.product),element('p',w.area+' · '+w.operation+' · '+w.lot));top.append(title,badge(w.status));card.append(top);
 const good=w.produced-w.defective;const progress=element('progress');progress.max=w.target;progress.value=Math.min(w.target,good);progress.setAttribute('aria-label','Avance conforme');card.append(element('strong',good+' / '+w.target+' '+w.unit+' conformes · '+floorPct(good,w.target)),progress);
 const facts=element('dl',undefined,'floor-facts');for(const [a,b] of [['Máquina',w.machine],['Prioridad',w.priority],['Vence',w.deadline],['Responsable',w.supervisor],['Operario',w.operator],['Pedido',w.sequence?'P'+String(w.sequence).padStart(3,'0'):'Orden interna']]){const g=element('div');g.append(element('dt',a),element('dd',b));facts.append(g);}card.append(facts);if(w.instructions)card.append(element('p',w.instructions,'floor-note'));
 const times=element('div',undefined,'floor-time');times.dataset.floorClock=w.id;const dur=floorLive(w);times.textContent='Tiempo efectivo '+floorDur(dur.eff)+' · Interrupción '+floorDur(dur.stop);card.append(times);
 const allowed=sup?{'Pendiente de validación':[['validar','Validar'],['observar','Observar']],'Bloqueada':[['liberar','Autorizar evaluación / desbloqueo']]}:{'Asignada':[['iniciar','Iniciar']],'En proceso':[['pausar','Pausar'],['bloquear','Bloquear'],['finalizar','Enviar a validación']],'Pausada':[['reanudar','Reanudar'],['bloquear','Bloquear']],'Observada':[['reanudar','Reanudar']]};
 const actions=element('div',undefined,'floor-actions');for(const [action,label] of allowed[w.status]||[]){actions.append(actionButton(label,async()=>{let reason='';if(['pausar','bloquear','observar','liberar'].includes(action)){reason=prompt('Motivo de '+label.toLowerCase())||'';if(!reason.trim())return;}try{await floorPost('state',{id:w.id,version:w.version,action,reason});await openFloor(floorTab);}catch(e){alert(e.message);}},action==='bloquear'||action==='observar'?'example':'primary'));}
 if(!sup&&w.status==='En proceso')actions.append(actionButton('Registrar producción',()=>openFloor('produccion'),'example','plus'));
 card.append(actions);return card;
}
function floorHistoryList(parent,records){if(!records.length){parent.append(element('p','Todavía no hay registros para esta vista.','guidance'));return;}for(const r of records){const item=element('article',undefined,'floor-history-row'),a=element('div');a.append(element('strong',r.kind+' · '+floorId(r.assignment_id)),element('p',localTime(r.created_at)+' · '+(r.details?.note||r.details?.category||r.message||'Registro')));item.append(a,element('span',r.incident_status||r.status||'Registrado','status-pill'));if(r.quantity)item.append(element('strong',r.quantity+' '+(r.details?.unit||'')));parent.append(item);}}
function renderFloor(){
 const p=$('#floor-panel'),d=floorData,tab=floorTab,op=activeProfile.role==='operario',sup=activeProfile.role==='supervisor';p.replaceChildren();p.dataset.tab=tab;clearInterval(floorTimer);
 const orders=d.orders||[],records=d.records||[],today=d.day,profile=d.profile;
 const notice=$('#floor-nav [data-floor-tab="notificaciones"] span');if(notice)notice.textContent='Notificaciones'+(d.events?.filter(e=>!e.read_at).length?' · '+d.events.filter(e=>!e.read_at).length:'');
 const header=element('div',undefined,'floor-page-heading');const heading=element('div');heading.append(element('span',op?'PORTAL DEL OPERARIO':sup?'SUPERVISIÓN':'PLANEAMIENTO','tag'),element('h2',floorTitle(tab)));header.append(heading,actionButton('Actualizar',()=>openFloor(tab),'example','refresh'));p.append(header);
 const showCards=(parent,list)=>{if(!list.length)parent.append(element('p','No hay órdenes en esta vista.','guidance'));list.forEach(w=>parent.append(floorOrderCard(w,sup)));};
 if(tab==='inicio'||tab==='rendimiento'){
   const card=floorSection(p,tab==='inicio'?'Resumen de jornada':'Indicadores personales',profile?.display_name+' · '+activeProfile.area+' · Turno '+(profile?.shift||'No configurado'));
   const range=element('div',undefined,'floor-filter'),selector=element('select');for(const x of ['Hoy','Últimos 7 días','Últimos 30 días','Todo','Personalizado'])selector.append(new Option(x,x));range.append(selector);const start=element('input'),end=element('input');start.type=end.type='date';start.hidden=end.hidden=true;start.value=end.value=today;range.append(start,end);card.append(range);const grid=element('div',undefined,'floor-grid');card.append(grid);
   function stats(){start.hidden=end.hidden=selector.value!=='Personalizado';const now=new Date(today+'T12:00:00Z');const days=selector.value==='Últimos 7 días'?7:selector.value==='Últimos 30 días'?30:1;const from=selector.value==='Personalizado'?start.value:new Date(now.getTime()-(days-1)*86400000).toISOString().slice(0,10);const to=selector.value==='Personalizado'?end.value:today;
    const prod=records.filter(r=>r.kind==='produccion'&&(selector.value==='Todo'||(new Date(Date.parse(r.created_at)-5*3600000).toISOString().slice(0,10)>=from&&new Date(Date.parse(r.created_at)-5*3600000).toISOString().slice(0,10)<=to)));
    const units=[...new Set(prod.map(r=>r.details.unit))],unit=profile?.unit||'unidades',same=prod.filter(r=>r.details.unit===unit),total=same.reduce((a,r)=>a+r.quantity,0),def=same.reduce((a,r)=>a+r.defective,0);const all=prod.reduce((a,r)=>a+r.quantity,0),bad=prod.reduce((a,r)=>a+r.defective,0);const time=orders.reduce((a,w)=>a+floorLive(w).eff,0),stop=orders.reduce((a,w)=>a+floorLive(w).stop,0);
    grid.replaceChildren(floorStat('Producción '+unit,total,'activity'),floorStat('Conformes '+unit,total-def,'check'),floorStat('Defectuosas '+unit,def,'x'),floorStat('Calidad (unidades homogéneas)',units.length<=1?floorPct(all-bad,all):'Ver registros','check'),floorStat('Meta diaria',profile?.daily_goal?profile.daily_goal+' '+unit:'Sin meta','report'),floorStat('Cumplimiento diario',selector.value==='Hoy'?floorPct(total,profile?.daily_goal):'Solo diario','activity'),floorStat('Órdenes asignadas',orders.length,'package'),floorStat('Órdenes pendientes',orders.filter(w=>w.status==='Asignada').length,'report'),floorStat('Órdenes validadas',orders.filter(w=>w.status==='Validada').length,'check'),floorStat('Tasa de defectos',units.length<=1?floorPct(bad,all):'Sin datos comparables','activity'),floorStat('Incidencias abiertas',(d.incidents||[]).filter(i=>i.status!=='Cerrada').length,'report'),floorStat('Tiempo efectivo acumulado',floorDur(time),'clock'),floorStat('Interrupción acumulada',floorDur(stop),'clock'),floorStat('Productividad acumulada '+unit,time&&orders.every(w=>w.unit===unit)?(records.filter(r=>r.kind==='produccion'&&r.details.unit===unit).reduce((a,r)=>a+r.quantity,0)/(time/3600000)).toFixed(1)+' '+unit+'/h':'Sin datos comparables','activity'));
    const mermas=records.filter(r=>r.kind==='merma'&&r.details.unit===unit&&(selector.value==='Todo'||(new Date(Date.parse(r.created_at)-5*3600000).toISOString().slice(0,10)>=from&&new Date(Date.parse(r.created_at)-5*3600000).toISOString().slice(0,10)<=to)));grid.append(floorStat('Merma '+unit,floorPct(mermas.reduce((a,r)=>a+r.quantity,0),mermas.reduce((a,r)=>a+r.details.consumed,0)),'drop'));const graph=element('div',undefined,'floor-bars');for(const [name,n,den] of [['Conformes',total-def,total],['Defectuosas',def,total],['Meta diaria',selector.value==='Hoy'?total:0,selector.value==='Hoy'?profile?.daily_goal:0]]){const line=element('div');line.append(element('span',name+' · '+floorPct(n,den)));const bar=element('progress');bar.max=den||1;bar.value=Math.min(n,den||1);line.append(bar);graph.append(line);}grid.append(graph);
   }selector.addEventListener('change',stats);start.addEventListener('change',stats);end.addEventListener('change',stats);stats();
   if(tab==='inicio'){const quick=floorSection(p,'Accesos rápidos');const buttons=element('div',undefined,'floor-actions');for(const [label,t,symbol] of [['Mis órdenes','ordenes','package'],['Registrar producción','produccion','plus'],['Registrar calidad','calidad','check'],['Notificaciones','notificaciones','report']])buttons.append(actionButton(label,()=>openFloor(t),'example',symbol));quick.append(buttons);const current=floorSection(p,'Orden de trabajo actual');showCards(current,orders.filter(w=>w.status==='En proceso').slice(0,1));}
 }else if(tab==='ordenes'||tab==='supervision'){
   const c=floorSection(p,'Órdenes asignadas','Consulta estado, lote, cantidad y tiempos.');const filter=element('div',undefined,'floor-filter'),sel=element('select'),pri=element('select'),date=element('input');date.type='date';for(const x of ['Todos','Asignada','En proceso','Pausada','Bloqueada','Pendiente de validación','Validada','Observada'])sel.append(new Option(x,x));for(const x of ['Todas las prioridades','Normal','Alta','Urgente'])pri.append(new Option(x,x));filter.append(sel,pri,date);c.append(filter);const list=element('div',undefined,'floor-orders');c.append(list);const draw=()=>{list.replaceChildren();showCards(list,orders.filter(w=>(sel.value==='Todos'||w.status===sel.value)&&(pri.value==='Todas las prioridades'||w.priority===pri.value)&&(!date.value||w.deadline===date.value)));};for(const el of [sel,pri,date])el.addEventListener('change',draw);draw();
 }else if(['produccion','calidad','merma','maquinaria','materiales'].includes(tab)){
   const c=floorSection(p,'Nuevo registro', 'Solo órdenes propias. Fecha, lote, equipo y autor quedan registrados.');
   const selectable=orders.filter(w=>['produccion','calidad','merma'].includes(tab)?w.status==='En proceso':!['Validada','Pendiente de validación'].includes(w.status));
   if(!selectable.length)c.append(element('p','No hay una orden disponible. Inicia una orden de trabajo para continuar.','guidance'));
   else{const key=crypto.randomUUID();const f=floorForm(c,async(v)=>floorPost('record',{...v,id:Number(v.id),kind:tab,key,stopped:v.stopped==='Sí',quantity:Number(v.quantity||0),defective:Number(v.defective||0)}));const orderSelect=floorField(f,'Orden de trabajo','id',{choices:selectable.map(w=>[w.id,floorId(w.id)+' · '+w.product+' · '+w.machine])});
    if(tab==='produccion'||tab==='calidad'){floorField(f,tab==='produccion'?'Cantidad total procesada':'Cantidad inspeccionada','quantity',{type:'number',min:'0.01',step:'0.01'},'1');floorField(f,'Cantidad defectuosa','defective',{type:'number',min:0,step:'0.01'},'0');if(tab==='calidad')floorField(f,'Tipo de defecto','category',{choices:d.defects});}
    if(tab==='merma'||tab==='materiales'){floorField(f,'Material','material',{maxLength:100});floorField(f,'Cantidad','quantity',{type:'number',min:'0.01',step:'.01'},'1');floorField(f,'Unidad','unit',{choices:['kg','unidades','metros','rollos']});if(tab==='merma'){floorField(f,'Material total consumido','consumed',{type:'number',min:'.01',step:'.01'},'1');floorField(f,'Tipo de merma','category',{choices:['Merma normal','Material defectuoso','Error operativo','Falla de maquinaria','Contaminación','Material sobrante','Otros']});}}
    if(tab==='maquinaria'){floorField(f,'Tipo de falla','category',{choices:['Mecánica','Eléctrica','Control','Fuga','Otros']});floorField(f,'Producción detenida','stopped',{choices:['No','Sí']});}
    if(tab==='maquinaria'||tab==='materiales')floorField(f,'Prioridad','priority',{choices:['Normal','Alta','Urgente']});
    if(tab==='maquinaria')c.append(element('p','Si existe un riesgo, aplica el procedimiento oficial de seguridad y solicita autorización de Supervisión. La aplicación no controla maquinaria.','floor-note'));
    floorField(f,'Observaciones y motivo','note',{type:'textarea',maxLength:500,required:['maquinaria','materiales','merma'].includes(tab)});f.finish();
   }
   const h=floorSection(p,'Historial');floorHistoryList(h,records.filter(r=>r.kind===tab));
 }else if(tab==='fichas'){const c=floorSection(p,'Documentación vigente del área','Fichas de demostración; consulta siempre la ficha oficial del lote.');for(const s of d.sheets){const info=floorText(s.code+' · '+s.title,'Revisión '+s.revision+' · '+s.updated_at,'floor-order-card');for(const [key,value] of Object.entries(s.details)){info.append(element('p',({material:'Material',composition:'Composición',parameters:'Parámetros',tolerance:'Tolerancias',instructions:'Instrucciones',safety:'Seguridad'})[key]+': '+value));}c.append(info);}c.append(actionButton('Consultar procedimientos',()=>selectMode('procedimientos',true),'example','document'));
 }else if(tab==='asistencia'){const c=floorSection(p,'Marcación de jornada',profile?.shift||'Turno no configurado');const a=d.attendance.find(x=>x.day===today);c.append(element('h3',a?a.clock_out?'Jornada cerrada':'Jornada abierta':'Sin ingreso registrado'));if(!a||!a.clock_out)c.append(actionButton(a?'Marcar salida':'Marcar ingreso',async()=>{try{await floorPost('attendance',{action:a?'out':'in'});await openFloor(tab);}catch(e){alert(e.message);}},'primary','clock'));for(const a of d.attendance)c.append(floorText(a.day+' · '+a.shift,'Ingreso: '+localTime(a.clock_in)+' · Salida: '+(a.clock_out?localTime(a.clock_out):'Pendiente')+(a.clock_out?' · '+floorDur(Date.parse(a.clock_out)-Date.parse(a.clock_in)):''),'floor-order-card'));
 }else if(tab==='historial'||tab==='notificaciones'){const c=floorSection(p,tab==='notificaciones'?'Centro de notificaciones':'Actividad registrada');if(tab==='notificaciones')c.append(actionButton('Marcar todas como leídas',async()=>{await floorPost('read',{});await openFloor(tab);},'example','check'));const f=element('input');f.placeholder='Buscar actividad o fecha';c.append(f);const list=element('div');c.append(list);const draw=()=>{list.replaceChildren();for(const e of d.events.filter(e=>(e.kind+' '+e.message+' '+e.created_at).toLowerCase().includes(f.value.toLowerCase()))){const r=element('article',undefined,'floor-history-row');r.append(element('strong',(e.read_at?'':'● ')+e.kind),element('span',e.message+' · '+localTime(e.created_at)));if(e.assignment_id)r.append(actionButton('Ver órdenes',()=>openFloor('ordenes'),'example'));list.append(r);}for(const i of d.incidents.filter(i=>(i.category+' '+i.status+' '+i.updated_at).toLowerCase().includes(f.value.toLowerCase()))){const r=element('article',undefined,'floor-history-row');r.append(element('strong',i.category),element('span',i.status+' · '+localTime(i.updated_at)),actionButton('Ver incidencia',()=>selectMode('reportes',true),'example'));list.append(r);}};f.addEventListener('input',draw);draw();
 }else if(tab==='perfil'){const c=floorSection(p,'Datos del operario');for(const [label,value] of [['Nombre',profile?.display_name],['Código',profile?.employee_code],['Área',activeProfile.area],['Cargo','Operario'],['Turno',profile?.shift],['Supervisor',profile?.supervisor],['Cuenta',activeProfile.user]])c.append(floorText(label,value||'No configurado','floor-order-card'));c.append(element('p','El modo claro y oscuro puede configurarse desde la barra superior.'));
 }else if(tab==='asistente'){const c=floorSection(p,'Asistente de piso','Pregunta por órdenes, meta, fichas, incidencias, materiales o procedimientos de tu área.');const f=element('input');f.placeholder='Ej. ¿Cuál es mi orden actual?';c.append(f);const answer=element('div',undefined,'floor-order-card');const ask=async()=>{if(!f.value.trim())return;answer.replaceChildren(element('p','Consultando…'));try{const r=await api('/api/query',{mode:'procedimientos',query:f.value});answer.replaceChildren();if(r.kind==='procedure')procedureCard(answer,r);else{answer.append(element('h3',r.title),element('p',r.guidance||'Consulta las opciones del módulo.'));if(r.source)answer.append(element('small',r.source));if(r.tab)answer.append(actionButton('Abrir módulo',()=>r.tab==='reportes'?selectMode('reportes',true):openFloor(r.tab),'primary'));for(const s of r.suggestions||[])answer.append(actionButton(s.label,()=>{f.value=s.query;ask();},'example'));}}catch(e){answer.replaceChildren(element('p',e.message));}};f.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();ask();}});c.append(actionButton('Consultar',ask,'primary','search'),answer);const quick=element('div',undefined,'floor-actions');for(const query of ['Mi orden actual','¿Cuánto me falta para mi meta?','Mis incidencias abiertas','¿Qué ficha técnica corresponde?','Estado de materiales','Diferencia de tono','Desviación de temperatura'])quick.append(actionButton(query,()=>{f.value=query;ask();},'example'));c.append(quick);c.append(actionButton('Registrar incidencia',()=>selectMode('reportes',true),'example','report'));
 }else if(tab==='plan'){const c=floorSection(p,'Pedidos aceptados','Libera pedidos a Supervisión. La producción se asigna por área y unidad, sin convertir prendas en kilos automáticamente.');for(const r of d.accepted){const a=element('article',undefined,'floor-order-card');a.append(element('h3','P'+String(r.sequence).padStart(3,'0')+' · '+r.company),element('p',JSON.parse(r.items).map(i=>i.name+' × '+i.quantity).join(' · ')));if(!r.production_code)a.append(actionButton('Liberar a producción',async()=>{try{await floorPost('release',{id:r.id});await openFloor(tab);}catch(e){alert(e.message);}},'primary','package'));else{a.append(badge('Liberado'));for(const w of orders.filter(w=>w.commercial_id===r.id))a.append(element('p',floorId(w.id)+' · '+w.area+' · '+w.status+' · '+w.produced+'/'+w.target+' '+w.unit));}c.append(a);}if(!d.accepted.length)c.append(element('p','No hay pedidos aceptados.'));
 }else if(tab==='asignar'){const c=floorSection(p,'Asignar trabajo al operario','Elige un pedido liberado o una orden interna.');const f=floorForm(c,v=>floorPost('assign',{...v,commercial_id:v.commercial_id?Number(v.commercial_id):null,target:Number(v.target)}),'Crear y asignar orden');const order=floorField(f,'Pedido comercial','commercial_id',{choices:[['','Orden interna'],...d.accepted.map(r=>[r.id,'P'+String(r.sequence).padStart(3,'0')+' · '+r.company])],required:false});const product=floorField(f,'Producto','product',{maxLength:100});order.addEventListener('change',()=>{const r=d.accepted.find(r=>String(r.id)===order.value);if(r){product.value=JSON.parse(r.items)[0].name;}});floorField(f,'Operario','operator',{choices:d.operators.map(o=>[o.username,o.display_name||o.username])});floorField(f,'Operación','operation',{maxLength:100},'Control de lote');floorField(f,'Lote','lot',{maxLength:60});floorField(f,'Máquina','machine',{maxLength:60},'TIN-01');floorField(f,'Objetivo','target',{type:'number',min:1,max:1000000},'100');floorField(f,'Unidad','unit',{choices:['kg','unidades','metros','rollos']});floorField(f,'Prioridad','priority',{choices:['Normal','Alta','Urgente']});floorField(f,'Fecha límite','deadline',{type:'date'},today);floorField(f,'Instrucciones','instructions',{type:'textarea',required:false,maxLength:500});f.finish();
 }else if(tab==='atencion'){const c=floorSection(p,'Solicitudes de insumos','Supervisión coordina con almacén. No se modifican existencias de inventario.');for(const r of records.filter(r=>r.kind==='materiales')){const a=floorText(r.details.material+' · '+r.quantity+' '+r.details.unit,r.status+' · '+floorId(r.assignment_id)+' · '+r.details.note,'floor-order-card');const states={'Pendiente':['En revisión','Rechazada'],'En revisión':['Aprobada','Rechazada'],'Aprobada':['En preparación'],'En preparación':['Entregada']};for(const status of states[r.status]||[])a.append(actionButton(status,async()=>{try{await floorPost('support',{id:r.id,status});await openFloor(tab);}catch(e){alert(e.message);}},'example'));c.append(a);}
 }else if(tab==='registros'){const c=floorSection(p,'Registros del área','Producción, calidad, mermas, maquinaria y materiales. Las fallas se gestionan en incidencias.');floorHistoryList(c,records);const quality=floorSection(p,'Validación de autocontrol de calidad');for(const r of records.filter(r=>r.kind==='calidad'&&r.status==='Registrado')){const a=floorText(floorId(r.assignment_id)+' · '+r.details.category,'Inspeccionadas: '+r.quantity+' · Defectuosas: '+r.defective,'floor-order-card');for(const status of ['Validado','Observado'])a.append(actionButton(status,async()=>{const note=prompt('Nota de revisión de calidad');if(!note)return;try{await floorPost('review-quality',{id:r.id,status,note});await openFloor(tab);}catch(e){alert(e.message);}},'example'));quality.append(a);}c.append(actionButton('Revisar incidencias',()=>selectMode('reportes',true),'primary','report'));}
 floorTimer=setInterval(()=>{if($('#floor-panel').hidden||!activeProfile){clearInterval(floorTimer);return;}for(const n of p.querySelectorAll('[data-floor-clock]')){const w=orders.find(o=>String(o.id)===n.dataset.floorClock);if(w){const t=floorLive(w);n.textContent='Tiempo efectivo '+floorDur(t.eff)+' · Interrupción '+floorDur(t.stop);}}},1000);
}



function orderCurrency(n,currency='PEN'){return (currency==='USD'?'US$ ':'S/ ')+(Number(n)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function garmentDrawing(silhouette){
 const svg=element('div',undefined,'catalog-garment');const ns='http://www.w3.org/2000/svg',shape=document.createElementNS(ns,'svg');shape.setAttribute('viewBox','0 0 120 100');shape.setAttribute('aria-hidden','true');
 const path=document.createElementNS(ns,'path');const shapes={shirt:'M38 16 13 29 6 49 25 58 31 45 31 88 89 88 89 45 95 58 114 49 107 29 82 16 73 24 47 24Z',polo:'M38 16 13 29 6 49 25 58 31 45 31 88 89 88 89 45 95 58 114 49 107 29 82 16 60 33Z',long:'M38 16 13 28 4 82 20 87 31 47 31 88 89 88 89 47 100 87 116 82 107 28 82 16 73 24 47 24Z',hood:'M38 22 12 33 5 81 21 87 31 48 31 89 89 89 89 48 99 87 115 81 108 33 82 22 76 5 44 5Z',pants:'M29 10H91L101 91H66L60 47 54 91H19Z',short:'M28 15H92L105 73H65L60 46 55 73H15Z'};
 path.setAttribute('d',shapes[silhouette]||shapes.shirt);path.setAttribute('fill','currentColor');path.setAttribute('fill-opacity','.20');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2.7');path.setAttribute('stroke-linejoin','round');shape.append(path);
 const seam=document.createElementNS(ns,'path');seam.setAttribute('d',['pants','short'].includes(silhouette)?'M30 23H90M60 16V46M37 26 29 42M83 26 91 42':'M47 24Q60 43 73 24M37 77H83');seam.setAttribute('stroke','currentColor');seam.setAttribute('stroke-width','2');seam.setAttribute('fill','none');shape.append(seam);svg.append(shape);return svg;
}
async function startOrderWizard(record=null){
 const panel=$('#commercial');panel.dataset.view='wizard';panel.replaceChildren(element('p','Cargando catálogo…'));
 let cat;try{cat=await api('/api/catalog');}catch(e){panel.replaceChildren(element('p',e.message));return;}
 const draft={key:crypto.randomUUID(),configs:record?structuredClone(record.config.configs):[],company:record?.company||'',ruc:record?.ruc||'',contact:record?.contact||'',dni:record?.dni||'',logistics:record?structuredClone(record.config.logistics):{currency:'PEN',country:'Perú',dispatch:'Recojo en planta',packaging:'Estándar',sample:false}};
 let step=0,selected=0,quote=null,busy=false,savedId=null,uploaded=0;const files=[];const steps=['Prendas','Especificaciones','Tallas y colores','Cotización','Logística','Confirmación'];
 const chosen=()=>draft.configs[selected];const model=c=>cat.models.find(m=>m.id===c.product);
 function setDirty(){quote=null;}
 function addModel(m){draft.configs.push({product:m.id,material:cat.extras.find(e=>e.kind==='material').code,attributes:Object.fromEntries(Object.entries(m.attributes).map(([k,v])=>[k,v[0]])),finishes:[],location:'',collection:'',reference:'',variants:[]});selected=draft.configs.length-1;setDirty();render();}
 function field(parent,label,value,onchange,opts={}){const l=element('label',label),n=opts.choices?element('select'):element(opts.multiline?'textarea':'input');if(opts.choices){for(const v of opts.choices){const [a,b]=Array.isArray(v)?v:[v,v];n.append(new Option(b,a));}}else{n.type=opts.type||'text';n.placeholder=opts.placeholder||'';if(opts.max)n.maxLength=opts.max;}n.value=value??'';n.addEventListener('input',()=>{onchange(n.type==='checkbox'?n.checked:n.value);setDirty();});l.append(n);parent.append(l);return n;}
 function note(body,text){body.append(element('p',text,'wizard-note'));}
 const configCount=c=>c.variants.reduce((a,v)=>a+Number(v.quantity||0),0);
 function cart(parent){const c=element('aside',undefined,'wizard-cart');c.append(element('h3','Tu pedido'),element('p',draft.configs.length+' configuraciones · '+draft.configs.reduce((a,r)=>a+configCount(r),0)+' prendas'));
   draft.configs.forEach((item,i)=>{const line=element('div',undefined,'wizard-cart-line');const a=element('div');a.append(element('strong',model(item)?.name||item.product),element('small',configCount(item)+' unidades'));const actions=element('div',undefined,'wizard-mini-actions');
     if([1,2].includes(step))actions.append(actionButton('Editar',()=>{selected=i;render();},'example'));
     if(step<3)actions.append(actionButton('Duplicar',()=>{if(draft.configs.length>=15)return;draft.configs.push(structuredClone(item));selected=draft.configs.length-1;setDirty();render();},'example'),actionButton('Quitar',()=>{draft.configs.splice(i,1);selected=Math.max(0,Math.min(selected,draft.configs.length-1));setDirty();render();},'example'));line.append(a,actions);c.append(line);});
   if(quote)c.append(element('strong',quote.configuration.pricing.custom?'Requiere cotización personalizada':orderCurrency(quote.configuration.pricing.total,quote.configuration.pricing.currency),'wizard-cart-total'));parent.append(c);}
 async function price(){quote=await api('/api/catalog/preview',{configs:draft.configs,logistics:draft.logistics});return quote;}
 function validate(step){if(!draft.configs.length)throw Error('Agrega al menos una prenda.');if(step>=2&&draft.configs.some(c=>!c.variants.length||!configCount(c)))throw Error('Completa la matriz de cantidades de cada prenda.');if(step===4){if(!draft.company.trim()||!/^\d{11}$/.test(draft.ruc)||!draft.contact.trim()||!/^\d{8}$/.test(draft.dni)||!draft.logistics.contactEmail?.includes('@')||!draft.logistics.phone||!draft.logistics.billing||!draft.logistics.delivery||!draft.logistics.requiredDate)throw Error('Completa todos los datos comerciales y logísticos requeridos.');}}
 function quoteTable(body,q){const a=q.configuration.pricing;const currency=a.currency;
   const table=element('div',undefined,'wizard-table-scroll'),t=element('table',undefined,'wizard-table');const head=element('thead'),row=element('tr');for(const title of ['SKU / variante','Cantidad','Valor base','Descuento','Unitario sin IGV','Unitario con IGV','Importe sin IGV'])row.append(element('th',title));head.append(row);t.append(head);const tb=element('tbody');for(const i of q.items){const r=element('tr');for(const value of [i.sku+' · '+i.name+' · '+i.size+' · '+i.color,i.quantity,i.custom?'A cotizar':orderCurrency(i.base,currency),i.discount+' %',i.custom?'A cotizar':orderCurrency(i.unit,currency),a.taxRate===18&&!i.custom?orderCurrency(Math.round(i.unit*1.18),currency):'Por revisar',i.custom?'A cotizar':orderCurrency(i.unit*i.quantity,currency)])r.append(element('td',String(value)));tb.append(r);}t.append(tb);table.append(t);body.append(table);
   const totals=element('div',undefined,'wizard-totals');for(const [label,value] of [['Subtotal sin IGV',a.subtotal],['Descuentos',-a.discount],['Embalaje',a.packaging],['Envío',a.shipping],['Base imponible',a.taxable],['IGV '+(a.taxRate===18?'18 %':'por validar'),a.tax],['Total',a.total]]){const line=element('div');line.append(element('span',label),element('strong',orderCurrency(value,currency)));totals.append(line);}body.append(totals);
   if(a.custom)note(body,'Requiere cotización personalizada. El importe mostrado es parcial y deberá ser validado por Planeamiento.');else note(body,'Los valores del catálogo son referenciales. El IGV se calcula sobre la base imponible total; los precios unitarios con IGV son informativos.');
 }
 function render(){
  panel.dataset.view='wizard';panel.replaceChildren();const header=element('div',undefined,'board-header');const title=element('div',undefined,'commercial-heading');title.append(element('span','CONFIGURADOR TEXTIL · DEMOSTRACIÓN','tag'),element('h2',record?'Revisar configuración':'Nueva solicitud de cotización'),element('p','Paso '+(step+1)+' de 6 · '+steps[step]));header.append(title,actionButton('Volver a pedidos',()=>{if(confirm('¿Salir del configurador? Los cambios no enviados se perderán.'))renderCommercial();},'example'));panel.append(header);
  const stages=element('div',undefined,'wizard-steps');steps.forEach((s,i)=>{const b=element('button',undefined,'wizard-step');b.type='button';b.disabled=i>step;b.dataset.active=String(i===step);b.dataset.done=String(i<step);b.append(element('strong',String(i+1)),element('span',s));b.addEventListener('click',()=>{step=i;render();});stages.append(b);});panel.append(stages);
  const layout=element('div',undefined,'wizard-layout'),body=element('section',undefined,'wizard-body');layout.append(body);cart(layout);panel.append(layout);
  if(step===0){
   const search=element('input');search.placeholder='Buscar prendas, modelos o categorías';const category=element('select');for(const x of ['Todas',...new Set(cat.models.map(m=>m.category))])category.append(new Option(x,x));const filters=element('div',undefined,'wizard-filters');filters.append(search,category);body.append(filters);const grid=element('div',undefined,'catalog-grid');body.append(grid);
   const draw=()=>{grid.replaceChildren();for(const m of cat.models.filter(m=>(category.value==='Todas'||m.category===category.value)&&(m.name+' '+m.category).toLowerCase().includes(search.value.toLowerCase()))){const card=element('article',undefined,'catalog-card');card.append(garmentDrawing(m.silhouette),element('small',m.category),element('h3',m.name),element('strong',m.price_cents?'Desde '+orderCurrency(Math.round(m.price_cents*1.18))+' con IGV':'Cotización personalizada'),actionButton('Agregar',()=>addModel(m),'primary','plus'));grid.append(card);}};search.addEventListener('input',draw);category.addEventListener('change',draw);draw();
  }else if(step===1||step===2){
   const nav=element('div',undefined,'wizard-product-nav');draft.configs.forEach((c,i)=>{const b=actionButton((i+1)+' · '+model(c)?.name,()=>{selected=i;render();},'example');b.setAttribute('aria-pressed',String(i===selected));nav.append(b);});body.append(nav);
   const c=chosen(),m=model(c);if(!c||!m)return;body.append(element('h3',m.name));
   if(step===1){
    const preview=element('div',undefined,'wizard-preview');preview.append(garmentDrawing(m.silhouette),element('span','Representación visual referencial'));body.append(preview);
    const fields=element('div',undefined,'wizard-fields');field(fields,'Composición / material',c.material,v=>c.material=v,{choices:cat.extras.filter(e=>e.kind==='material').map(e=>[e.code,e.label])});const labels={gramaje:'Gramaje (g/m²)',tejido:'Tipo de tejido',publico:'Público objetivo'};
    for(const [k,v] of Object.entries(m.attributes))field(fields,labels[k]||k.charAt(0).toUpperCase()+k.slice(1),c.attributes[k],x=>c.attributes[k]=x,{choices:v});
    field(fields,'Colección / temporada',c.collection,v=>c.collection=v,{max:100});field(fields,'Referencia comercial',c.reference,v=>c.reference=v,{max:100});field(fields,'Ubicación del diseño',c.location,v=>c.location=v,{choices:['','Pecho','Espalda','Mangas','Pierna','Otra']});body.append(fields);
    body.append(element('h3','Personalización y acabados'));const extras=element('div',undefined,'wizard-extras');for(const e of cat.extras.filter(e=>e.kind==='acabado')){const label=element('label',undefined,'wizard-extra');const check=element('input');check.type='checkbox';check.checked=c.finishes.includes(e.code);check.addEventListener('change',()=>{c.finishes=check.checked?[...c.finishes,e.code]:c.finishes.filter(x=>x!==e.code);setDirty();});label.append(check,element('span',e.label+' · +'+orderCurrency(e.price_cents)+' sin IGV'));extras.append(label);}body.append(extras);
    if(!record){const upload=element('input');upload.type='file';upload.accept='.pdf,.png,.jpg,.jpeg';upload.multiple=true;upload.addEventListener('change',()=>{for(const f of upload.files){if(files.length<8&&f.size<=250000&&['application/pdf','image/png','image/jpeg'].includes(f.type))files.push({file:f,item_ref:m.id});else alert('Máximo 8 documentos PDF/PNG/JPG de 250 KB.');}render();});body.append(element('h3','Archivos de referencia'),upload);for(const [i,f] of files.entries()){const l=element('div',undefined,'wizard-cart-line');l.append(element('span',f.file.name+' · '+f.item_ref),actionButton('Quitar',()=>{files.splice(i,1);render();},'example'));body.append(l);}}
   }else{
    note(body,'Distribuye las cantidades. Para tallas especiales usa ESP- más una referencia; puedes pegar una matriz de Excel en formato tabulado o CSV.');
    const sizes=[...new Set([...m.sizes,...c.variants.map(v=>v.size)])],colors=[...new Set(c.variants.map(v=>v.color))];if(!colors.length)colors.push('Natural');
    const controls=element('div',undefined,'wizard-filters');const color=element('input');color.placeholder='Nuevo color';color.maxLength=40;controls.append(color,actionButton('Agregar color',()=>{const v=color.value.trim();if(!v||colors.includes(v))return;for(const s of sizes)c.variants.push({color:v,size:s,quantity:0,pantone:''});render();},'example','plus'));const special=element('input');special.placeholder='ESP-4XL';controls.append(special,actionButton('Agregar talla',()=>{const v=special.value.trim().toUpperCase();if(!/^ESP-[A-Z0-9]{1,8}$/.test(v))return alert('Usa ESP- y hasta 8 caracteres.');if(!sizes.includes(v)){for(const col of colors)c.variants.push({color:col,size:v,quantity:0,pantone:''});render();}},'example','plus'));body.append(controls);
    const sc=element('div',undefined,'wizard-table-scroll'),t=element('table',undefined,'wizard-matrix'),hd=element('tr');for(const x of ['Color / Pantone',...sizes,'Total',''])hd.append(element('th',x));t.append(hd);
    const footer=element('tr');const counts=sizes.map(()=>element('strong','0'));const total=element('strong','0');footer.append(element('th','Total'));for(const n of counts){const td=element('td');td.append(n);footer.append(td);}const ft=element('td');ft.append(total);footer.append(ft,element('td'));
    const rowTotals=[];
    function update(){let sum=0;sizes.forEach((sz,i)=>{const n=c.variants.filter(v=>v.size===sz).reduce((a,v)=>a+Number(v.quantity||0),0);counts[i].textContent=n;sum+=n;});rowTotals.forEach(([col,node])=>node.textContent=c.variants.filter(v=>v.color===col).reduce((a,v)=>a+Number(v.quantity||0),0));total.textContent=sum;setDirty();if(layout.lastElementChild?.classList.contains('wizard-cart')){layout.lastElementChild.remove();cart(layout);}}
    for(const col of colors){const tr=element('tr'),label=element('td');const sw=element('span',undefined,'wizard-swatch');const palette={natural:'#dfc7a8',blanco:'#fff',negro:'#222',azul:'#325285',rojo:'#b94436',verde:'#537d52',gris:'#888'};sw.style.background=palette[col.toLowerCase().split(' ')[0]]||'#be8d67';label.append(sw,element('strong',col));const pantone=element('input');pantone.placeholder='Pantone';pantone.maxLength=30;pantone.value=c.variants.find(v=>v.color===col)?.pantone||'';pantone.addEventListener('input',()=>{c.variants.filter(v=>v.color===col).forEach(v=>v.pantone=pantone.value);setDirty();});label.append(pantone);tr.append(label);
      for(const sz of sizes){let v=c.variants.find(x=>x.color===col&&x.size===sz);if(!v){v={color:col,size:sz,quantity:0,pantone:pantone.value};c.variants.push(v);}const td=element('td'),n=element('input');n.type='number';n.min=0;n.max=10000;n.step=1;n.value=v.quantity;n.setAttribute('aria-label',col+' '+sz);n.addEventListener('input',()=>{v.quantity=Math.max(0,Math.min(10000,Math.trunc(Number(n.value)||0)));update();});td.append(n);tr.append(td);}
      const td=element('td'),n=element('strong','0');td.append(n);rowTotals.push([col,n]);tr.append(td);const remove=element('td');remove.append(actionButton('Quitar',()=>{c.variants=c.variants.filter(v=>v.color!==col);render();},'example'));tr.append(remove);t.append(tr);
    }t.append(footer);sc.append(t);body.append(sc);update();const bulk=element('input');bulk.type='number';bulk.min=0;bulk.max=10000;bulk.placeholder='Cantidad por celda';body.append(bulk,actionButton('Aplicar a toda la matriz',()=>{const n=Math.max(0,Math.min(10000,Math.trunc(Number(bulk.value)||0)));c.variants.forEach(v=>v.quantity=n);render();},'example'));
    const paste=element('textarea');paste.placeholder='Color\tS\tM\tL\nBlanco\t20\t50\t30';body.append(element('h3','Importar matriz desde Excel (pegar o CSV)'),paste,actionButton('Importar matriz',()=>{try{const rows=paste.value.trim().split(/\r?\n/).map(l=>l.split(l.includes('\t')?'\t':l.includes(';')?';':','));const headings=rows.shift().slice(1).map(x=>x.trim());if(!headings.length||headings.some(x=>!m.sizes.includes(x)&&!/^ESP-[A-Z0-9]{1,8}$/.test(x)))throw Error('Encabezados de talla no válidos.');const result=[];for(const row of rows){if(row.length!==headings.length+1||!row[0].trim())throw Error('Filas inválidas.');headings.forEach((s,i)=>{const q=Number(row[i+1]);if(!Number.isInteger(q)||q<0||q>10000)throw Error('Cantidad inválida.');result.push({color:row[0].trim(),size:s,quantity:q,pantone:''});});}c.variants=result;render();}catch(e){alert(e.message);}},'primary'));
   }
  }else if(step===3||step===5){if(!quote)note(body,'Calculando cotización…');else quoteTable(body,quote);if(step===5){body.append(element('h3','Datos de entrega'),element('p',draft.company+' · RUC '+draft.ruc+' · '+draft.logistics.delivery),element('p','Fecha solicitada: '+draft.logistics.requiredDate+' (sujeta a evaluación de capacidad)'));note(body,record?'Se emitirá una nueva revisión para aprobación del cliente.':'Se enviará una solicitud a Planeamiento. El pedido y la factura simulada solo se generan tras aprobar la cotización.');}}
  else if(step===4){const fields=element('div',undefined,'wizard-fields');for(const [k,label] of [['company','Razón social'],['ruc','RUC (11 dígitos)'],['contact','Persona de contacto'],['dni','DNI (8 dígitos)']])field(fields,label,draft[k],v=>draft[k]=v,{max:k==='ruc'?11:k==='dni'?8:120});for(const [k,label] of [['contactEmail','Correo electrónico'],['phone','Teléfono'],['billing','Dirección de facturación'],['delivery','Dirección de entrega'],['purchaseOrder','Orden de compra']])field(fields,label,draft.logistics[k],v=>draft.logistics[k]=v,{max:240});field(fields,'País',draft.logistics.country,v=>draft.logistics.country=v,{max:60});field(fields,'Fecha requerida',draft.logistics.requiredDate,v=>draft.logistics.requiredDate=v,{type:'date'});field(fields,'Moneda',draft.logistics.currency,v=>draft.logistics.currency=v,{choices:[['PEN','Soles'],['USD','Dólares']]});field(fields,'Despacho',draft.logistics.dispatch,v=>draft.logistics.dispatch=v,{choices:['Recojo en planta','Envío']});field(fields,'Embalaje',draft.logistics.packaging,v=>draft.logistics.packaging=v,{choices:['Estándar','Especial']});field(fields,'Muestra previa',draft.logistics.sample?'Sí':'No',v=>draft.logistics.sample=v==='Sí',{choices:['No','Sí']});field(fields,'Observaciones',draft.logistics.notes,v=>draft.logistics.notes=v,{multiline:true,max:500});body.append(fields);note(body,'La fecha indicada es requerida, no una fecha comprometida. Las operaciones fuera de Perú requieren revisión fiscal personalizada.');}
  const message=element('p',undefined,'commercial-feedback');message.setAttribute('role','alert');const actions=element('div',undefined,'wizard-footer');if(step>0)actions.append(actionButton('Anterior',()=>{step--;render();},'example'));const next=actionButton(step===5?(record?'Emitir revisión':'Enviar solicitud de cotización'):'Continuar',async()=>{if(busy)return;busy=true;next.disabled=true;try{validate(step);if(step===2||step===4){await price();step++;render();}else if(step===5){if(!quote)await price();if(record){await api('/api/commercial/'+record.id+'/editar',{version:record.version,configs:payloadConfigs(),logistics:draft.logistics},'POST');}else{if(!savedId){const result=await api('/api/commercial/solicitar',{...draft,configs:payloadConfigs()},'POST');savedId=result.id;}for(;uploaded<files.length;uploaded++){const f=files[uploaded],buffer=new Uint8Array(await f.file.arrayBuffer());let str='';for(let i=0;i<buffer.length;i+=8192)str+=String.fromCharCode(...buffer.subarray(i,i+8192));await api('/api/commercial/'+savedId+'/adjuntar',{name:f.file.name,mime:f.file.type,data:btoa(str),item_ref:f.item_ref},'POST');}}commercialFilter='Todos';await refreshCommercial();}else{step++;render();}}catch(e){message.textContent=e.message;message.dataset.state='error';next.disabled=false;}finally{busy=false;}},'primary','chevron');actions.append(next);panel.append(message,actions);
 }
 function payloadConfigs(){return draft.configs.map(c=>({...c,variants:c.variants.filter(v=>Number(v.quantity)>0)}));}
 // Only nonzero quantities are sent for draft pricing.
 price=async()=>{quote=await api('/api/catalog/preview',{configs:payloadConfigs(),logistics:draft.logistics});return quote;};
 render();
}
async function openCatalogAdmin(){
 const p=$('#commercial');p.dataset.view='catalog';p.replaceChildren(element('h2','Catálogo y reglas comerciales'));const cat=await api('/api/catalog');p.append(actionButton('Volver a pedidos',renderCommercial,'example'));
 const header=element('p','Precios base sin IGV · soles · datos de demostración. Los cambios no modifican las cotizaciones ya emitidas.');p.append(header);const list=element('div',undefined,'catalog-admin-list');p.append(list);
 for(const m of cat.models){const row=element('div',undefined,'catalog-admin-row');row.append(element('strong',m.name+' · '+m.category));const input=element('input');input.type='number';input.min=0;input.step='.01';input.value=(m.price_cents/100).toFixed(2);row.append(input,actionButton('Guardar',async()=>{try{await api('/api/catalog/prices',{product:m.id,price:Math.round(Number(input.value)*100)},'POST');alert('Precio actualizado');}catch(e){alert(e.message);}},'example'));list.append(row);}
 p.append(element('h3','Descuentos por volumen'));const rules=element('div',undefined,'catalog-admin-row'),min=element('input'),pct=element('input');min.type=pct.type='number';min.placeholder='Cantidad mínima';pct.placeholder='% descuento';rules.append(min,pct,actionButton('Guardar escala',async()=>{try{await api('/api/catalog/rules',{minimum:Number(min.value),percent:Number(pct.value)},'POST');await openCatalogAdmin();}catch(e){alert(e.message);}},'primary'));p.append(rules);for(const x of cat.discounts)p.append(element('p','Desde '+x.minimum+' unidades: '+x.percent+' %'));
 p.append(element('h3','Moneda y cargos de demostración'));const config=element('div',undefined,'wizard-fields');const vals={rate:cat.settings.usd_rate/100,packaging:cat.settings.packaging_cents/100,shipping:cat.settings.shipping_cents/100};for(const [key,label] of [['rate','Tipo de cambio S/ por USD'],['packaging','Cargo fijo de embalaje especial (S/)'],['shipping','Cargo fijo de envío (S/)']]){const l=element('label',label),n=element('input');n.type='number';n.step='.01';n.min=0;n.value=vals[key];n.addEventListener('input',()=>vals[key]=Number(n.value));l.append(n);config.append(l);}p.append(config,actionButton('Guardar parámetros',async()=>{try{await api('/api/catalog/settings',{rate:Math.round(vals.rate*100),packaging:Math.round(vals.packaging*100),shipping:Math.round(vals.shipping*100)},'POST');await openCatalogAdmin();}catch(e){alert(e.message);}},'primary'));
}

try { showWorkspace(await api('/api/session')); } catch { showLogin(); }
