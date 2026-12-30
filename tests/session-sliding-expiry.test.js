const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const bcrypt = require('bcryptjs');
const { applyBarcodeRegistryMigration } = require('../barcode-registry');

const DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * DAY_MS;
const environmentKeys = ['DATABASE_PATH', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SESSION_SECRET', 'NODE_ENV'];

function parseCookies(response) {
    return Object.fromEntries(
        response.headers.getSetCookie().map(header => {
            const pair = header.split(';', 1)[0];
            const idx = pair.indexOf('=');
            return [pair.slice(0, idx), pair.slice(idx + 1)];
        }),
    );
}

function getSidFromCookieValue(cookieValue) {
    const decoded = decodeURIComponent(cookieValue || '');
    return decoded.startsWith('s:') ? decoded.slice(2).split('.')[0] : decoded;
}

function assertAroundSevenDays(actualMs, referenceMs) {
    const delta = actualMs - referenceMs;
    assert.ok(
        delta >= SEVEN_DAYS_MS - 60_000 && delta <= SEVEN_DAYS_MS + 60_000,
        `Expected expiry around 7 days (${SEVEN_DAYS_MS}ms), got ${delta}ms`,
    );
}

test('Sessions slide by 7 days on activity and are revoked after 7 days of inactivity', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vtp-session-sliding-'));
    const previousEnvironment = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]]));
    let database;
    let server;

    try {
        Object.assign(process.env, {
            DATABASE_PATH: path.join(directory, 'history.sqlite'),
            ADMIN_USERNAME: 'session.admin',
            ADMIN_PASSWORD: 'session-admin-password',
            SESSION_SECRET: 'session-sliding-test-secret-with-at-least-32-bytes',
            NODE_ENV: 'test',
        });

        database = require('../database');
        applyBarcodeRegistryMigration(database, new Date().toISOString());

        const operatorId = database.prepare(`
            INSERT INTO users (username, password_hash, role, active, created_at)
            VALUES (?, ?, 'operator', 1, ?)
        `).run('session.operator', bcrypt.hashSync('session-operator-password', 4), new Date().toISOString()).lastInsertRowid;

        server = require('../server').listen(0, '127.0.0.1');
        await once(server, 'listening');
        const origin = `http://127.0.0.1:${server.address().port}`;

        // 1. Guest requests must not create sessions.
        const guestRes = await fetch(`${origin}/api/admin/me`);
        assert.equal(guestRes.status, 401);
        assert.equal(database.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 0);

        // 2. Admin login creates a ~7-day session.
        const adminLoginTime = Date.now();
        const adminLoginRes = await fetch(`${origin}/api/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'session.admin', password: 'session-admin-password' }),
        });
        assert.equal(adminLoginRes.status, 200);
        const adminCookies = parseCookies(adminLoginRes);
        assert.ok(adminCookies['vtp.sid']);
        const adminSid = getSidFromCookieValue(adminCookies['vtp.sid']);
        const adminRowAfterLogin = database.prepare('SELECT expires_at FROM sessions WHERE sid = ?').get(adminSid);
        assert.ok(adminRowAfterLogin);
        assertAroundSevenDays(adminRowAfterLogin.expires_at, adminLoginTime);

        // 3. Admin returning after 5 days (2 days remaining) extends the session by another 7 days.
        database.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?')
            .run(Date.now() + 2 * DAY_MS, adminSid);
        const adminTouchTime = Date.now();
        const adminMeRes = await fetch(`${origin}/api/admin/me`, {
            headers: { Cookie: `vtp.sid=${adminCookies['vtp.sid']}` },
        });
        assert.equal(adminMeRes.status, 200);
        const refreshedAdminCookies = parseCookies(adminMeRes);
        assert.ok(refreshedAdminCookies['vtp.sid'], 'Expected refreshed Set-Cookie for vtp.sid');
        const adminRowAfterTouch = database.prepare('SELECT expires_at FROM sessions WHERE sid = ?').get(adminSid);
        assert.ok(adminRowAfterTouch);
        assertAroundSevenDays(adminRowAfterTouch.expires_at, adminTouchTime);

        // 4. Admin inactive > 7 days is revoked and must re-login.
        database.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?')
            .run(Date.now() - 1000, adminSid);
        const adminExpiredRes = await fetch(`${origin}/api/admin/me`, {
            headers: { Cookie: `vtp.sid=${adminCookies['vtp.sid']}` },
        });
        assert.equal(adminExpiredRes.status, 401);
        assert.equal(database.prepare('SELECT sid FROM sessions WHERE sid = ?').get(adminSid), undefined);

        // 5. Operator login creates ~7-day sessions in both sessions and inventory_sessions.
        const opLoginTime = Date.now();
        const opLoginRes = await fetch(`${origin}/api/kiemke/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'session.operator', password: 'session-operator-password' }),
        });
        assert.equal(opLoginRes.status, 200);
        const opCookies = parseCookies(opLoginRes);
        assert.ok(opCookies['vtp.sid']);
        assert.ok(opCookies['vtp.kiemke.sid']);
        const opSid = getSidFromCookieValue(opCookies['vtp.sid']);
        const opCookieHeader = `vtp.sid=${opCookies['vtp.sid']}; vtp.kiemke.sid=${opCookies['vtp.kiemke.sid']}`;

        const opSessionAfterLogin = database.prepare('SELECT expires_at FROM sessions WHERE sid = ?').get(opSid);
        const opInvAfterLogin = database.prepare('SELECT token_hash, expires_at FROM inventory_sessions WHERE user_id = ?').get(operatorId);
        assert.ok(opSessionAfterLogin);
        assert.ok(opInvAfterLogin);
        assertAroundSevenDays(opSessionAfterLogin.expires_at, opLoginTime);
        assertAroundSevenDays(opInvAfterLogin.expires_at, opLoginTime);

        // 6. Operator returning after 5 days slides both sessions forward by 7 days.
        const twoDaysLeft = Date.now() + 2 * DAY_MS;
        database.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(twoDaysLeft, opSid);
        database.prepare('UPDATE inventory_sessions SET expires_at = ? WHERE token_hash = ?')
            .run(twoDaysLeft, opInvAfterLogin.token_hash);

        const opTouchTime = Date.now();
        const opMeRes = await fetch(`${origin}/api/kiemke/me`, {
            headers: { Cookie: opCookieHeader },
        });
        assert.equal(opMeRes.status, 200);
        const refreshedOpCookies = parseCookies(opMeRes);
        assert.ok(refreshedOpCookies['vtp.sid']);
        assert.ok(refreshedOpCookies['vtp.kiemke.sid']);

        const opSessionAfterTouch = database.prepare('SELECT expires_at FROM sessions WHERE sid = ?').get(opSid);
        const opInvAfterTouch = database.prepare('SELECT expires_at FROM inventory_sessions WHERE token_hash = ?')
            .get(opInvAfterLogin.token_hash);
        assert.ok(opSessionAfterTouch);
        assert.ok(opInvAfterTouch);
        assertAroundSevenDays(opSessionAfterTouch.expires_at, opTouchTime);
        assertAroundSevenDays(opInvAfterTouch.expires_at, opTouchTime);

        // 7. Operator inactive > 7 days is revoked and both rows are removed.
        const past = Date.now() - 1000;
        database.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(past, opSid);
        database.prepare('UPDATE inventory_sessions SET expires_at = ? WHERE token_hash = ?')
            .run(past, opInvAfterLogin.token_hash);

        const opExpiredRes = await fetch(`${origin}/api/kiemke/me`, {
            headers: { Cookie: opCookieHeader },
        });
        assert.equal(opExpiredRes.status, 401);
        assert.equal(database.prepare('SELECT sid FROM sessions WHERE sid = ?').get(opSid), undefined);
        assert.equal(database.prepare('SELECT token_hash FROM inventory_sessions WHERE token_hash = ?')
            .get(opInvAfterLogin.token_hash), undefined);
    } finally {
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        if (database?.open) database.close();
        for (const key of environmentKeys) {
            if (previousEnvironment[key] === undefined) delete process.env[key];
            else process.env[key] = previousEnvironment[key];
        }
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
