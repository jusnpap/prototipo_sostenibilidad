const PASSWORD_ITERATIONS = 120000;

export function jsonResponse(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...headers }
    });
}

export async function readUsers(kv) {
    return JSON.parse(await kv.get('USERS_DATA') || '[]');
}

export function publicUser(user) {
    return {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role
    };
}

export async function hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: PASSWORD_ITERATIONS
    }, key, 256);

    return { salt: toHex(salt), hash: toHex(new Uint8Array(bits)) };
}

export async function verifyPassword(password, stored) {
    const salt = fromHex(stored.salt);
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: PASSWORD_ITERATIONS
    }, key, 256);
    const actual = new Uint8Array(bits);
    const expected = fromHex(stored.hash);
    let difference = actual.length ^ expected.length;

    for (let index = 0; index < actual.length; index++) {
        difference |= actual[index] ^ (expected[index] || 0);
    }

    return difference === 0;
}

function toHex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value) {
    return new Uint8Array(value.match(/.{2}/g).map(byte => parseInt(byte, 16)));
}
