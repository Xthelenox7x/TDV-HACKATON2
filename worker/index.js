const sessionName = '__Host-tdv_session';
const duration = 2 * 60 * 60;
const maxBodyBytes = 512 * 1024;
const encoder = new TextEncoder();

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function decode(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function sessionCookie(value, age) {
  return sessionName + '=' + value + '; Max-Age=' + age + '; Path=/; Secure; HttpOnly; SameSite=Strict';
}

function identity(request) {
  return request.headers.get('oai-authenticated-user-id') ?? '';
}

async function getSession(request, key) {
  const cookie = (request.headers.get('Cookie') ?? '').split('; ').find(value => value.startsWith(sessionName + '='));
  if (!cookie) return null;
  const token = cookie.slice(sessionName.length + 1);
  if (token.length > 1024 || !/^[\w-]+\.[\w-]+$/.test(token)) return null;
  const [payload, signature] = token.split('.');
  try {
    if (!await crypto.subtle.verify('HMAC', key, decode(signature), encoder.encode(payload))) return null;
    const [role, expiry, account] = JSON.parse(new TextDecoder().decode(decode(payload)));
    if (!Object.hasOwn(profiles, role) || expiry <= Math.floor(Date.now() / 1000) || account !== identity(request)) return null;
    return role;
  } catch {
    return null;
  }
}

async function login(request, db, accounts, key) {
  const input = await request.json().catch(() => null);
  const user = typeof input?.user === 'string' ? input.user.trim().toLowerCase() : '';
  const password = input?.password;
  if (!Object.hasOwn(profiles, user) || typeof password !== 'string' || password.length > 128) {
    return json({ error: 'Usuario o contraseña incorrectos.' }, 401);
  }
  const expected = await crypto.subtle.sign('HMAC', key, encoder.encode(user + ':' + accounts[user]));
  if (!await crypto.subtle.verify('HMAC', key, expected, encoder.encode(user + ':' + password))) {
    return json({ error: 'Usuario o contraseña incorrectos.' }, 401);
  }

  const account = await getUser(db, user);
  if (!account) return json({ error: 'La cuenta de demostración no está disponible.' }, 401);
  const expiry = Math.floor(Date.now() / 1000) + duration;
  const payload = encode(encoder.encode(JSON.stringify([user, expiry, identity(request)])));
  const signature = encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload))));
  return json(profileInfo(account), 200, {
    'Set-Cookie': sessionCookie(payload + '.' + signature, duration)
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && Object.hasOwn(assets, url.pathname)) {
      const { body, type, binary } = assets[url.pathname];
      return new Response(binary ? Uint8Array.from(atob(body), char => char.charCodeAt(0)) : body, {
        headers: {
          'Content-Type': type,
          'Cache-Control': url.pathname === '/' ? 'no-store' : 'no-cache',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'"
        }
      });
    }

    if (!url.pathname.startsWith('/api/')) return new Response('Página no encontrada.', { status: 404 });
    if (['POST', 'PATCH'].includes(request.method)) {
      if ((request.headers.has('Origin') && request.headers.get('Origin') !== url.origin) ||
        !request.headers.get('Content-Type')?.startsWith('application/json')) {
        return json({ error: 'Solicitud no válida.' }, 403);
      }
      const body = await request.text();
      if (encoder.encode(body).length > maxBodyBytes) return json({ error: 'La solicitud es demasiado larga.' }, 413);
      request = new Request(request.url, { method: request.method, headers: request.headers, body });
    }

    if (url.pathname === '/api/logout' && request.method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
    }
    try {
      const config = JSON.parse(env.DEMO_AUTH || 'null');
      if (!env.DB || !config?.key || !Object.keys(profiles).every(role => typeof config.accounts?.[role] === 'string')) {
        return json({ error: 'El servicio de demostración no está disponible.' }, 503);
      }
      const db = env.DB;
      await seedDemo(db);
      if (url.pathname === '/api/demo-accounts' && request.method === 'GET') {
        const users = await rows(db, 'SELECT u.username, COALESCE(c.role,u.role) AS role, u.area FROM users u LEFT JOIN commercial_accounts c ON c.username=u.username ORDER BY u.username');
        return json({ accounts: users.filter(user => Object.hasOwn(config.accounts, user.username)).map(user => ({
          user: user.username, label: profiles[user.role].label, password: config.accounts[user.username]
        })) });
      }
      const key = await crypto.subtle.importKey('raw', decode(config.key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
      if (url.pathname === '/api/login' && request.method === 'POST') return await login(request, db, config.accounts, key);

      const username = await getSession(request, key);
      const user = username && await getUser(db, username);
      if (!user) return json({ error: 'Inicia sesión para consultar.' }, 401);
      if (url.pathname === '/api/session' && request.method === 'GET') return json(profileInfo(user));

      if (url.pathname === '/api/query' && request.method === 'POST') {
        const input = await request.json().catch(() => null);
        if (!queryModes.has(input?.mode) || !trimText(input?.query, 240)) {
          return json({ error: 'Revisa el tipo de consulta y el texto ingresado.' }, 400);
        }
        return json(await search(db, user, input.mode, input.query));
      }
      if (url.pathname.startsWith('/api/catalog')) return await catalogEndpoint(request,db,user,url);
      if (url.pathname.startsWith('/api/floor')) return await floorApi(request,db,user,url);
      if (url.pathname.startsWith('/api/commercial')) return await commercialApi(request,db,user,url);
      const report = url.pathname.match(/^\/api\/incidents(?:\/([^/]+))?$/);
      if (report) return await incidentsApi(request, db, user, report[1]);
      if (url.pathname === '/api/orders') {
        if (!['supervisor','planeamiento'].includes(user.role)) return json({ error: 'Tu perfil no tiene acceso a los pedidos de producción.' }, 403);
        if (request.method === 'GET') return await ordersList(db, user);
        if (request.method === 'POST') return json({error:'Registra los pedidos de clientes en el portal comercial.'},403);
      }
      const lifecycle = url.pathname.match(/^\/api\/orders\/([^/]+)\/(aceptar|iniciar)$/);
      if (lifecycle && request.method === 'PATCH') {
        const update = lifecycle[2] === 'aceptar' ? acceptOrder : startOrder;
        return await update(request, db, user, lifecycle[1]);
      }
      const order = url.pathname.match(/^\/api\/orders\/([^/]+)\/(avance|entrega)$/);
      if (order && request.method === 'PATCH') return await orderEdit(request, db, user, order[1], order[2]);
      return json({ error: 'Operación no disponible.' }, 404);
    } catch (error) {
      console.error('Error en el servicio de operaciones:', error.message);
      return json({ error: 'No pudimos completar la solicitud. Intenta de nuevo.' }, 500);
    }
  }
};
