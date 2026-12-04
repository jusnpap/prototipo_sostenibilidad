import { jsonResponse } from '../../lib/auth.js';

export async function onRequestPost(context) {
    const cookie = context.request.headers.get('Cookie') || '';
    const sessionId = cookie.match(/(?:^|;\s*)pos_session=([a-f0-9-]+)/i)?.[1];

    if (sessionId) await context.env.POS_KV.delete(`SESSION_${sessionId}`);

    return jsonResponse({ success: true }, 200, {
        'Set-Cookie': 'pos_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
    });
}
