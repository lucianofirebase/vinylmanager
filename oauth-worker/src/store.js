/**
 * Almacenamiento del backend OAuth sobre Durable Objects (no Workers KV).
 *
 * Por qué no KV: es eventualmente consistente (un borrado tarda hasta ~60 s en verse en otras regiones)
 * y no tiene leer-y-borrar atómico. Con KV, el mismo código de canje o request token podría usarse dos
 * veces desde dos regiones, y una sesión cerrada seguiría sirviendo un rato en otra región.
 *
 * Con Durable Objects cada registro (código, request token, sesión) es su propio objeto, con una sola
 * instancia en el mundo que procesa sus pedidos de a uno: "take" (leer y borrar) es atómico, y un
 * borrado (logout, revocación) vale al instante en todas partes. Cada registro vence solo (alarma).
 */

// Un Durable Object por registro: guarda { v, exp } bajo la clave 'r'.
export class OAuthRecord {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    const { op, value, ttl } = await request.json();
    const now = Date.now();
    const rec = await this.storage.get('r');
    const live = rec && rec.exp > now ? rec : null;
    if (rec && !live) await this.clear();
    switch (op) {
      case 'get':
        return Response.json({ value: live ? live.v : null });
      case 'take': // leer y borrar en el mismo turno: nadie más puede leerlo después
        if (live) await this.clear();
        return Response.json({ value: live ? live.v : null });
      case 'add': // solo si no existe: un registro pendiente no se puede pisar
        if (live) return Response.json({ ok: false });
        // falls through
      case 'put': {
        const exp = now + Math.max(1, Number(ttl) || 0) * 1000;
        await this.storage.put('r', { v: value, exp });
        await this.storage.setAlarm(exp);
        return Response.json({ ok: true });
      }
      case 'delete':
        await this.clear();
        return Response.json({ ok: true });
      default:
        return new Response('op', { status: 400 });
    }
  }

  async clear() {
    await this.storage.deleteAll();
    await this.storage.deleteAlarm();
  }

  // Vencimiento: no quedan registros viejos guardados.
  async alarm() {
    await this.clear();
  }
}

// Cliente del namespace: cada clave va a su propio objeto (idFromName).
export function createStore(namespace) {
  async function call(key, body) {
    const stub = namespace.get(namespace.idFromName(key));
    const resp = await stub.fetch('https://oauth-record/', { method: 'POST', body: JSON.stringify(body) });
    if (!resp.ok) throw new Error('store');
    return resp.json();
  }
  return {
    get: async (key) => (await call(key, { op: 'get' })).value,
    take: async (key) => (await call(key, { op: 'take' })).value,
    put: (key, value, ttl) => call(key, { op: 'put', value, ttl }),
    add: async (key, value, ttl) => (await call(key, { op: 'add', value, ttl })).ok,
    delete: (key) => call(key, { op: 'delete' })
  };
}
