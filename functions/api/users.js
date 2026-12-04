import { hashPassword, jsonResponse, publicUser, readUsers, verifyPassword } from '../lib/auth.js';

export async function onRequestGet(context) {
    if (context.data.user.role !== 'owner') {
        return jsonResponse({ error: 'Solo el dueño puede administrar cuentas.' }, 403);
    }

    const users = await readUsers(context.env.POS_KV);
    return jsonResponse(users.map(publicUser));
}

export async function onRequestPost(context) {
    if (context.data.user.role !== 'owner') {
        return jsonResponse({ error: 'Solo el dueño puede crear cuentas.' }, 403);
    }

    try {
        const data = await context.request.json();
        const name = String(data.name || '').trim();
        const username = String(data.username || '').trim().toLowerCase();
        const password = String(data.password || '');

        if (name.length < 2 || name.length > 80) {
            return jsonResponse({ error: 'El nombre debe tener entre 2 y 80 caracteres.' }, 400);
        }
        if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
            return jsonResponse({ error: 'El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.' }, 400);
        }
        if (password.length < 8 || password.length > 128) {
            return jsonResponse({ error: 'La contraseña debe tener entre 8 y 128 caracteres.' }, 400);
        }

        const users = await readUsers(context.env.POS_KV);
        if (users.some(user => user.username === username)) {
            return jsonResponse({ error: 'Ese nombre de usuario ya existe.' }, 409);
        }

        const user = {
            id: crypto.randomUUID(),
            username,
            name,
            role: 'vendedor',
            password: await hashPassword(password),
            created_at: new Date().toISOString(),
            active: true
        };
        users.push(user);
        await context.env.POS_KV.put('USERS_DATA', JSON.stringify(users));

        return jsonResponse({ user: publicUser(user) }, 201);
    } catch (error) {
        console.error('Error al crear cuenta:', error);
        return jsonResponse({ error: 'No se pudo crear la cuenta.' }, 500);
    }
}

export async function onRequestPatch(context) {
    try {
        const data = await context.request.json();
        const currentPassword = String(data.current_password || '');
        const newPassword = String(data.new_password || '');
        if (newPassword.length < 8 || newPassword.length > 128) {
            return jsonResponse({ error: 'La contraseña nueva debe tener entre 8 y 128 caracteres.' }, 400);
        }

        const users = await readUsers(context.env.POS_KV);
        const user = users.find(account => account.id === context.data.user.id && account.active !== false);
        if (!user || !(await verifyPassword(currentPassword, user.password))) {
            return jsonResponse({ error: 'La contraseña actual es incorrecta.' }, 401);
        }

        user.password = await hashPassword(newPassword);
        await context.env.POS_KV.put('USERS_DATA', JSON.stringify(users));
        return jsonResponse({ success: true });
    } catch (error) {
        console.error('Error al cambiar contraseña:', error);
        return jsonResponse({ error: 'No se pudo cambiar la contraseña.' }, 500);
    }
}
