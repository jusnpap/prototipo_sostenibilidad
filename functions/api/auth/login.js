import { hashPassword, jsonResponse, publicUser, readUsers, verifyPassword } from '../../lib/auth.js';

export async function onRequestPost(context) {
    try {
        if (!context.env.POS_KV) {
            return jsonResponse({ error: "KV binding 'POS_KV' no está configurado." }, 500);
        }

        const { username, password } = await context.request.json();
        const normalizedUsername = String(username || '').trim().toLowerCase();
        if (!normalizedUsername || !password) {
            return jsonResponse({ error: 'Escribe tu usuario y contraseña.' }, 400);
        }

        let users = await readUsers(context.env.POS_KV);
        if (users.length === 0) {
            const createdAt = new Date().toISOString();
            users = [
                {
                    id: crypto.randomUUID(),
                    username: 'admin',
                    name: 'Admin',
                    role: 'owner',
                    password: await hashPassword('admin123'),
                    created_at: createdAt,
                    active: true
                },
                {
                    id: crypto.randomUUID(),
                    username: 'vendedor',
                    name: 'Vendedor',
                    role: 'vendedor',
                    password: await hashPassword('vendedor123'),
                    created_at: createdAt,
                    active: true
                }
            ];
            await context.env.POS_KV.put('USERS_DATA', JSON.stringify(users));
        }

        const user = users.find(account => account.username === normalizedUsername && account.active !== false);
        if (!user || !(await verifyPassword(String(password), user.password))) {
            return jsonResponse({ error: 'Usuario o contraseña incorrectos.' }, 401);
        }

        const sessionId = crypto.randomUUID();
        await context.env.POS_KV.put(`SESSION_${sessionId}`, JSON.stringify(publicUser(user)), { expirationTtl: 604800 });
        const secure = new URL(context.request.url).protocol === 'https:' ? '; Secure' : '';

        return jsonResponse({ user: publicUser(user) }, 200, {
            'Set-Cookie': `pos_session=${sessionId}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure}`
        });
    } catch (error) {
        console.error('Error al iniciar sesión:', error);
        return jsonResponse({
            error: 'No se pudo iniciar sesión.',
            diagnostic: error instanceof Error ? error.message : String(error)
        }, 500);
    }
}
