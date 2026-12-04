import { jsonResponse } from './lib/auth.js';

const PUBLIC_API_PATHS = new Set(['/api/auth/login']);

export async function onRequest(context) {
    const { request, env } = context;
    const path = new URL(request.url).pathname;

    if (!path.startsWith('/api/')) return context.next();

    const origin = request.headers.get('Origin');
    if (origin && origin !== new URL(request.url).origin) {
        return jsonResponse({ error: 'Origen de solicitud no permitido.' }, 403);
    }

    if (PUBLIC_API_PATHS.has(path)) return context.next();

    if (!env.POS_KV) {
        return jsonResponse({ error: "KV binding 'POS_KV' no está configurado." }, 500);
    }

    const cookie = request.headers.get('Cookie') || '';
    const sessionId = cookie.match(/(?:^|;\s*)pos_session=([a-f0-9-]+)/i)?.[1];
    if (!sessionId) return jsonResponse({ error: 'Debes iniciar sesión.' }, 401);

    const user = await env.POS_KV.get(`SESSION_${sessionId}`, { type: 'json' });
    if (!user) return jsonResponse({ error: 'La sesión expiró. Inicia sesión nuevamente.' }, 401);

    context.data.user = user;
    return context.next();
}
