import { jsonResponse } from '../lib/auth.js';

export async function onRequestGet(context) {
    const credits = JSON.parse(await context.env.POS_KV.get('CREDIT_DATA') || '[]');
    credits.sort((first, second) => new Date(second.created_at) - new Date(first.created_at));
    return jsonResponse(credits);
}
