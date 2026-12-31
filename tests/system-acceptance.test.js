const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const bcrypt = require('bcryptjs');
const { chromium } = require('playwright');
const {
    applyBarcodeRegistryMigration,
    pruneExpiredHistory,
} = require('../barcode-registry');

const environmentKeys = ['DATABASE_PATH', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SESSION_SECRET', 'NODE_ENV'];

test('VTP system acceptance integrates React, Express, registry, Admin, Inventory, and SQLite', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vtp-system-acceptance-'));
    const previousEnvironment = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]]));
    let database;
    let apiServer;
    let vite;
    let browser;
    const contexts = [];

    try {
        Object.assign(process.env, {
            DATABASE_PATH: path.join(directory, 'history.sqlite'),
            ADMIN_USERNAME: 'phase97.admin',
            ADMIN_PASSWORD: 'phase97-admin-password',
            SESSION_SECRET: 'phase97-isolated-session-secret-with-at-least-32-bytes',
            NODE_ENV: 'test',
        });

        database = require('../database');
        const now = new Date();
        const createdAt = now.toISOString();
        const insertHistory = database.prepare(`
            INSERT INTO history (ip, barcode, district, commune, village, field_values, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        insertHistory.run('203.0.113.97', 'LEGACY-AMBIG-97', 'TP.Lào Cai', 'Thống Nhất', '', '{"nhapTen":"Ambiguous old"}', new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString());
        insertHistory.run('203.0.113.97', 'LEGACY-AMBIG-97', 'TP.Lào Cai', 'Thống Nhất', '', '{"nhapTen":"Ambiguous recent"}', createdAt);
        insertHistory.run('203.0.113.97', 'RELEASE-SYS-97', 'TP.Lào Cai', 'Thống Nhất', '', '{}', new Date(now.getTime() - 100 * 60 * 60 * 1000).toISOString());
        insertHistory.run('203.0.113.97', 'RELEASE-SYS-97', 'TP.Lào Cai', 'Thống Nhất', '', '{}', new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString());
        database.prepare(`
            INSERT INTO inventory_history (ip, waybill, creator_username, created_at)
            VALUES (?, ?, ?, ?)
        `).run('203.0.113.97', 'INVENTORY-OLD-97', 'legacy', new Date(now.getTime() - 100 * 60 * 60 * 1000).toISOString());
        database.prepare(`
            INSERT INTO inventory_history (ip, waybill, creator_username, created_at)
            VALUES (?, ?, ?, ?)
        `).run('203.0.113.97', 'INVENTORY-RECENT-97', 'legacy', new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString());
        const operatorId = database.prepare(`
            INSERT INTO users (username, password_hash, role, active, created_at)
            VALUES (?, ?, 'operator', 1, ?)
        `).run('phase97.operator', bcrypt.hashSync('phase97-operator-password', 4), createdAt).lastInsertRowid;

        const historyBeforeMigration = database.prepare('SELECT id, barcode, created_at FROM history ORDER BY id').all();
        applyBarcodeRegistryMigration(database, createdAt);
        applyBarcodeRegistryMigration(database, new Date(now.getTime() + 1000).toISOString());
        assert.deepEqual(database.prepare('SELECT id, barcode, created_at FROM history ORDER BY id').all(), historyBeforeMigration);

        apiServer = require('../server').listen(0, '127.0.0.1');
        await once(apiServer, 'listening');
        const apiOrigin = `http://127.0.0.1:${apiServer.address().port}`;
        const { createServer } = await import('vite');
        vite = await createServer({
            configFile: false,
            root: path.join(process.cwd(), 'frontend'),
            appType: 'spa',
            logLevel: 'error',
            server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiOrigin } } },
        });
        await vite.listen();
        const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
        const request = (url, { method = 'GET', body, cookie } = {}) => fetch(`${apiOrigin}${url}`, {
            method,
            headers: {
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
                ...(cookie ? { Cookie: cookie } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const login = async (url, username, password) => {
            const response = await request(url, { method: 'POST', body: { username, password } });
            const cookie = response.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ');
            return { response, cookie };
        };

        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM history WHERE barcode='RELEASE-SYS-97'").get().count, 1);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM barcode_registry_history m JOIN history h ON h.id=m.history_id WHERE m.barcode='RELEASE-SYS-97'").get().count, 1);
        assert.equal(database.prepare("SELECT status FROM barcode_registry WHERE barcode='RELEASE-SYS-97'").get().status, 'legacy_ambiguous');
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM inventory_history WHERE waybill='INVENTORY-OLD-97'").get().count, 0);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM inventory_history WHERE waybill='INVENTORY-RECENT-97'").get().count, 1);

        const anonymousAdmin = await request('/api/admin/history?barcode=LEGACY-AMBIG-97');
        assert.equal(anonymousAdmin.status, 401);
        const operatorLogin = await login('/api/kiemke/login', 'phase97.operator', 'phase97-operator-password');
        assert.equal(operatorLogin.response.status, 200);
        const operatorAdmin = await request('/api/admin/history?barcode=LEGACY-AMBIG-97', { cookie: operatorLogin.cookie });
        assert.equal(operatorAdmin.status, 403);
        const adminLogin = await login('/api/login', 'phase97.admin', 'phase97-admin-password');
        assert.equal(adminLogin.response.status, 200);
        const adminHistory = await request('/api/admin/history?barcode=LEGACY-AMBIG-97', { cookie: adminLogin.cookie });
        assert.equal(adminHistory.status, 200);
        const ambiguousData = await adminHistory.json();
        assert.equal(ambiguousData.barcodeResolution.status, 'ambiguous');
        assert.equal(ambiguousData.barcodeResolution.count, 2);
        assert.equal(ambiguousData.rows.length, 2);

        const pageErrors = [];
        const historyPostRequests = [];
        const adminContext = await browserContext();
        contexts.push(adminContext);
        const page = await adminContext.newPage();
        page.on('pageerror', error => pageErrors.push(error.message));
        page.on('request', browserRequest => {
            if (new URL(browserRequest.url()).pathname === '/api/history' && browserRequest.method() === 'POST') {
                historyPostRequests.push(browserRequest.postDataJSON());
            }
        });
        await page.goto(`${origin}/admin`);
        await page.locator('#admin-username').waitFor();
        await page.goto(`${origin}/kiemke`);
        await page.locator('#inventory-username').waitFor();
        await page.goto(`${origin}/`);
        await page.locator('#barcodeInput').waitFor();
        await page.locator('#barcodeInput').fill('P97-ORDER-001');
        await page.locator('#nhapTen').fill('Nguyen System Acceptance');
        await page.locator('#nhapSdt').fill('0912345678');
        await page.locator('#soHang').fill('2');
        await page.locator('#tenHang').fill('Phase 97 fixture');
        const barcodeImageResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/barcode');
        const qrImageResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/qrcode');
        await page.getByRole('button', { name: 'Gửi' }).click();
        await page.getByRole('heading', { name: 'Tem vận chuyển' }).waitFor();
        const [barcodeResponse, qrResponse] = await Promise.all([barcodeImageResponse, qrImageResponse]);
        const resultLabel = page.locator('.result-label-svg');
        await resultLabel.waitFor();
        assert.equal(await resultLabel.getAttribute('width'), '105mm');
        assert.equal(await resultLabel.getAttribute('height'), '74mm');
        assert.equal(await resultLabel.locator('title').first().textContent(), 'Tem vận chuyển P97-ORDER-001');
        assert.ok((await resultLabel.locator('image[aria-label="Mã vạch"]').getAttribute('href')).includes('/api/barcode?text=P97-ORDER-001'));
        assert.ok((await resultLabel.locator('image[aria-label="Mã QR"]').getAttribute('href')).includes('/api/qrcode?text=P97-ORDER-001'));
        await page.waitForFunction(() => {
            const images = Array.from(document.querySelectorAll('.result-label-svg image'));
            return images.some(image => image.getAttribute('href')?.startsWith('/api/barcode?'))
                && images.some(image => image.getAttribute('href')?.startsWith('/api/qrcode?'));
        });
        assert.equal(barcodeResponse.status(), 200);
        assert.match(barcodeResponse.headers()['content-type'], /image\/png/);
        assert.deepEqual([...((await barcodeResponse.body()).subarray(0, 8))], [137, 80, 78, 71, 13, 10, 26, 10]);
        assert.equal(qrResponse.status(), 200);
        assert.match(qrResponse.headers()['content-type'], /image\/png/);
        assert.deepEqual([...((await qrResponse.body()).subarray(0, 8))], [137, 80, 78, 71, 13, 10, 26, 10]);
        const createdHistory = database.prepare("SELECT id, barcode, field_values FROM history WHERE barcode='P97-ORDER-001'").get();
        assert.ok(createdHistory);
        assert.deepEqual(JSON.parse(createdHistory.field_values), {
            nhapTen: 'Nguyen System Acceptance', nhapSdt: '0912345678', soHang: '2', tenHang: 'Phase 97 fixture',
        });
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM barcode_registry_history WHERE barcode='P97-ORDER-001'").get().count, 1);
        assert.equal(historyPostRequests.length, 1);

        await page.goto(`${origin}/`);
        await page.locator('#barcodeInput').fill('P97-ORDER-001');
        await page.locator('#nhapTen').fill('Retained after conflict');
        await page.locator('#nhapSdt').fill('0987654321');
        await page.locator('#soHang').fill('7');
        await page.locator('#tenHang').fill('Conflict data stays in form');
        await page.getByRole('button', { name: 'Gửi' }).click();
        await page.getByRole('heading', { name: 'Tem vận chuyển' }).waitFor();
        assert.equal(await page.locator('.result-label-svg title').first().textContent(), 'Tem vận chuyển P97-ORDER-001');
        const repeatedHistory = database.prepare("SELECT id, field_values FROM history WHERE barcode='P97-ORDER-001' ORDER BY id DESC LIMIT 1").get();
        assert.ok(repeatedHistory.id > createdHistory.id);
        assert.deepEqual(JSON.parse(repeatedHistory.field_values), {
            nhapTen: 'Retained after conflict', nhapSdt: '0987654321', soHang: '7', tenHang: 'Conflict data stays in form',
        });
        assert.equal(historyPostRequests.length, 2);
        const duplicateResponse = await request('/api/history', {
            method: 'POST', body: { barcode: 'P97-ORDER-001', chonHuyen: 'TP.Lào Cai', chonXa: 'Thống Nhất', chonThon: '', fields: {} },
        });
        assert.equal(duplicateResponse.status, 201);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM history WHERE barcode='P97-ORDER-001'").get().count, 3);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM barcode_registry_history WHERE barcode='P97-ORDER-001'").get().count, 3);
        assert.equal(historyPostRequests.length, 2);

        await page.goto(`${origin}/admin`);
        await page.locator('#admin-username').fill('phase97.admin');
        await page.locator('#admin-password').fill('phase97-admin-password');
        await page.getByRole('button', { name: 'Đăng nhập' }).click();
        await page.getByRole('heading', { name: 'Lịch sử tạo tem' }).waitFor();
        await page.locator('#admin-order-search').fill('LEGACY-AMBIG-97');
        await page.getByRole('button', { name: 'Tìm kiếm' }).click();
        await page.waitForFunction(() => document.querySelectorAll('.admin-order-table tbody tr').length === 2);
        await page.getByRole('button', { name: 'Xem chi tiết' }).first().click();
        await page.getByRole('heading', { name: 'LEGACY-AMBIG-97' }).waitFor();
        const historyPostsBeforeReprint = historyPostRequests.length;
        await page.getByRole('button', { name: 'In lại tem' }).click();
        const reprintDialog = page.getByRole('dialog', { name: 'Xác nhận in lại tem' });
        await reprintDialog.getByText('LEGACY-AMBIG-97').waitFor();
        await page.mouse.click(5, 5);
        await reprintDialog.waitFor({ state: 'hidden' });
        assert.equal(historyPostRequests.length, historyPostsBeforeReprint);
        await page.locator('.admin-order-dialog[open]').waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Xem chi tiết' }).first().click();
        const orderDetailDialog = page.getByRole('dialog', { name: 'LEGACY-AMBIG-97' });
        await orderDetailDialog.waitFor();
        await page.getByRole('button', { name: 'In lại tem' }).click();
        await reprintDialog.getByText('LEGACY-AMBIG-97').waitFor();
        await reprintDialog.getByRole('button', { name: 'In lại tem' }).click();
        await page.getByRole('heading', { name: 'Tem vận chuyển' }).waitFor();
        assert.equal(historyPostRequests.length, historyPostsBeforeReprint);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM history WHERE barcode='LEGACY-AMBIG-97'").get().count, 2);

        await page.goto(`${origin}/admin`);
        await page.locator('.hs-sidebar--desktop').getByRole('button', { name: 'Mở rộng mục Quản trị' }).click();
        await page.locator('.hs-sidebar--desktop').getByRole('link', { name: 'IP truy cập' }).click();
        await page.getByRole('heading', { name: 'IP truy cập' }).waitFor();
        const ipRow = page.locator('.admin-management-table tbody tr').filter({ hasText: '203.0.113.97' });
        await ipRow.waitFor();
        assert.equal(await page.locator('.admin-management-table input[aria-label^="Nhãn IP "]').count(), 0);
        assert.equal(await ipRow.getByRole('button', { name: 'Sửa nhãn' }).count(), 0);
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        assert.equal(await ipRow.locator('input[aria-label^="Nhãn IP "]').count(), 1);
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Hủy' }).click();
        assert.equal(await page.locator('.admin-management-table input[aria-label^="Nhãn IP "]').count(), 0);
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await ipRow.locator('input[aria-label="Nhãn IP 203.0.113.97"]').fill('Nhóm giao nhận');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Lưu nhãn' }).click();
        await page.getByText('Nhóm giao nhận', { exact: true }).waitFor();

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await ipRow.locator('input[aria-label="Nhãn IP 203.0.113.97"]').fill('Nhãn chưa lưu');
        await ipRow.getByRole('button', { name: 'Chặn IP' }).click();
        await page.getByRole('dialog', { name: 'Xác nhận chặn IP' }).getByText('203.0.113.97').waitFor();
        await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();
        assert.equal(database.prepare('SELECT blocked FROM ip_controls WHERE ip = ?').get('203.0.113.97')?.blocked || 0, 0);
        await ipRow.getByRole('button', { name: 'Chặn IP' }).click();
        await page.getByRole('dialog', { name: 'Xác nhận chặn IP' }).getByRole('button', { name: 'Chặn IP' }).click();
        await page.getByText('Đã chặn IP.', { exact: true }).waitFor();
        const blockedIp = database.prepare('SELECT blocked, label FROM ip_controls WHERE ip = ?').get('203.0.113.97');
        assert.equal(blockedIp?.blocked, 1);
        assert.equal(blockedIp?.label, 'Nhóm giao nhận');
        await page.getByText('Nhóm giao nhận', { exact: true }).waitFor();

        await page.locator('.hs-sidebar--desktop').getByRole('link', { name: 'Trường nhập' }).click();
        await page.getByRole('heading', { name: 'Trường nhập liệu' }).waitFor();
        const fieldInput = page.locator('.admin-fields-table input[aria-label="Nhãn nhapTen"]');
        assert.equal(await fieldInput.count(), 0);
        const originalFieldLabel = database.prepare("SELECT label FROM form_fields WHERE field_key = 'nhapTen'").get().label;
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await fieldInput.fill('Nhãn sẽ hủy');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Hủy' }).click();
        assert.equal(await fieldInput.count(), 0);
        assert.equal(database.prepare("SELECT label FROM form_fields WHERE field_key = 'nhapTen'").get().label, originalFieldLabel);
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await fieldInput.fill('Nhãn acceptance tạm');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Lưu thay đổi' }).click();
        await page.getByText('Đã lưu 1 trường nhập.', { exact: true }).waitFor();
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await fieldInput.fill(originalFieldLabel);
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Lưu thay đổi' }).click();
        await page.getByText(`Đã lưu 1 trường nhập.`, { exact: true }).waitFor();

        await page.locator('.hs-sidebar--desktop').getByRole('link', { name: 'Địa chỉ' }).click();
        await page.getByRole('heading', { name: 'Địa bàn' }).waitFor();
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Thêm địa bàn' }).click();
        let addressDialog = page.getByRole('dialog', { name: 'Thêm địa bàn' });
        await addressDialog.getByLabel('Loại địa bàn').selectOption('district');
        await addressDialog.getByLabel('Cấp hành chính').selectOption('city');
        await addressDialog.getByRole('textbox', { name: 'Tên địa bàn' }).fill('Phase97 UI City');
        await addressDialog.getByRole('button', { name: 'Thêm địa bàn' }).click();
        const districtRow = page.locator('.admin-address-table tbody tr.admin-address-row--district').filter({ hasText: 'Phase97 UI City' });
        await districtRow.waitFor();
        assert.equal(await districtRow.getByRole('button', { name: 'Sửa' }).count(), 0);
        await districtRow.getByRole('button', { name: 'Mở xã trực thuộc Phase97 UI City' }).click();

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Thêm địa bàn' }).click();
        addressDialog = page.getByRole('dialog', { name: 'Thêm địa bàn' });
        await addressDialog.getByLabel('Loại địa bàn').selectOption('commune');
        await addressDialog.locator('select').nth(1).selectOption({ label: 'Phase97 UI City' });
        await addressDialog.getByRole('textbox', { name: 'Tên địa bàn' }).fill('Phase97 UI Commune');
        await addressDialog.getByRole('button', { name: 'Thêm địa bàn' }).click();
        const communeRow = page.locator('.admin-address-table tbody tr.admin-address-row--commune').filter({ hasText: 'Phase97 UI Commune' });
        await communeRow.waitFor();
        await communeRow.getByRole('button', { name: 'Mở thôn trực thuộc Phase97 UI Commune' }).click();

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Thêm địa bàn' }).click();
        addressDialog = page.getByRole('dialog', { name: 'Thêm địa bàn' });
        await addressDialog.getByLabel('Loại địa bàn').selectOption('village');
        await addressDialog.locator('select').nth(1).selectOption({ label: 'Phase97 UI City' });
        await addressDialog.locator('select').nth(2).selectOption({ label: 'Phase97 UI City · Phase97 UI Commune' });
        await addressDialog.getByRole('textbox', { name: 'Tên địa bàn' }).fill('Phase97 UI Village');
        await addressDialog.getByRole('button', { name: 'Thêm địa bàn' }).click();
        let villageRow = page.locator('.admin-address-table tbody tr.admin-address-row--village').filter({ hasText: 'Phase97 UI Village' });
        await villageRow.waitFor();

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        assert.equal(await districtRow.getByRole('button', { name: 'Sửa' }).count(), 1);
        await villageRow.getByRole('button', { name: 'Sửa' }).click();
        addressDialog = page.getByRole('dialog', { name: 'Sửa địa bàn' });
        await addressDialog.getByRole('textbox', { name: 'Tên địa bàn' }).fill('Phase97 UI Village Updated');
        await addressDialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
        await page.getByText('Đã cập nhật địa bàn.', { exact: true }).waitFor();
        villageRow = page.locator('.admin-address-table tbody tr.admin-address-row--village').filter({ hasText: 'Phase97 UI Village Updated' });
        await villageRow.waitFor();
        await villageRow.getByRole('button', { name: 'Ẩn' }).click();
        await villageRow.getByText('Đang ẩn').waitFor();
        await villageRow.getByRole('button', { name: 'Hiện' }).click();
        await villageRow.getByText('Đang hiện').waitFor();
        await villageRow.getByRole('button', { name: 'Xóa' }).click();
        const deleteAddressDialog = page.getByRole('dialog', { name: 'Xác nhận xóa địa bàn' });
        await deleteAddressDialog.getByText('Phase97 UI Village Updated').waitFor();
        await deleteAddressDialog.getByRole('button', { name: 'Xóa địa bàn' }).click();
        await villageRow.waitFor({ state: 'detached' });
        await districtRow.getByRole('button', { name: 'Xóa' }).click();
        await page.getByRole('dialog', { name: 'Xác nhận xóa địa bàn' }).getByRole('button', { name: 'Xóa địa bàn' }).click();
        await districtRow.waitFor({ state: 'detached' });

        await page.goto(`${origin}/admin`);
        await page.locator('#admin-order-search').fill('LEGACY-AMBIG-97');
        await page.getByRole('button', { name: 'Tìm kiếm' }).click();
        await page.waitForFunction(() => document.querySelectorAll('.admin-order-table tbody tr').length === 2);
        database.exec('ALTER TABLE history RENAME TO phase97_history_unavailable');
        try {
            await page.locator('#admin-order-search').fill('ADMIN-DB-FAILURE');
            await page.getByRole('button', { name: 'Tìm kiếm' }).click();
            await page.getByRole('alert').filter({ hasText: 'Không thể tải lịch sử đơn hàng.' }).waitFor();
            assert.equal(await page.locator('.admin-order-table tbody tr').count(), 0);
        } finally {
            database.exec('ALTER TABLE phase97_history_unavailable RENAME TO history');
        }

        await adminContext.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { readText: () => Promise.resolve('INV-P97-ADMIN') },
            });
        });
        await page.goto(`${origin}/kiemke`);
        const clipboardButton = page.getByRole('button', { name: 'Lấy mã từ clipboard' });
        await clipboardButton.waitFor();
        const clipboardButtonPosition = await clipboardButton.evaluate(button => {
            const rect = button.getBoundingClientRect();
            const viewport = window.visualViewport;
            const visibleBottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
            return {
                position: getComputedStyle(button).position,
                bottomGap: visibleBottom - rect.bottom,
            };
        });
        assert.equal(clipboardButtonPosition.position, 'fixed');
        assert.ok(clipboardButtonPosition.bottomGap >= 11 && clipboardButtonPosition.bottomGap <= 13);
        await page.getByRole('button', { name: 'Lấy mã từ clipboard' }).click();
        await page.locator('.inventory-dialog[open] .inventory-dialog__qr').waitFor();
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM inventory_history WHERE waybill='INV-P97-ADMIN' AND creator_username='phase97.admin'").get().count, 1);
        await page.locator('.inventory-dialog[open]').getByRole('button', { name: 'Đóng' }).click();
        await page.locator('.inventory-dialog[open]').waitFor({ state: 'hidden' });

        const operatorContext = await browserContext();
        contexts.push(operatorContext);
        await operatorContext.addInitScript(() => {
            window.__clipboardGate = true;
            window.__clipboardReads = 0;
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: {
                    readText: () => {
                        window.__clipboardReads += 1;
                        return new Promise(resolve => { window.__releaseClipboard = () => resolve('INV-P97-DOUBLE'); });
                    },
                },
            });
        });
        const operatorPage = await operatorContext.newPage();
        operatorPage.on('pageerror', error => pageErrors.push(error.message));
        await operatorPage.goto(`${origin}/kiemke`);
        await operatorPage.locator('#inventory-username').fill('phase97.operator');
        await operatorPage.locator('#inventory-password').fill('phase97-operator-password');
        await operatorPage.getByRole('button', { name: 'Đăng nhập' }).click();
        await operatorPage.getByRole('button', { name: 'Lấy mã từ clipboard' }).waitFor();
        await operatorPage.evaluate(() => {
            const button = document.querySelector('.inventory-page__create');
            button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        assert.equal(await operatorPage.evaluate(() => window.__clipboardReads), 1);
        await operatorPage.evaluate(() => window.__releaseClipboard());
        await operatorPage.locator('.inventory-dialog[open] .inventory-dialog__qr').waitFor();
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM inventory_history WHERE waybill='INV-P97-DOUBLE' AND creator_username='phase97.operator'").get().count, 1);

        await page.goto(`${origin}/admin`);
        await page.locator('.hs-sidebar--desktop').getByRole('button', { name: 'Mở rộng mục Quản trị' }).click();
        await page.locator('.hs-sidebar--desktop').getByRole('link', { name: 'Tài khoản' }).click();
        await page.getByRole('heading', { name: 'Tài khoản' }).waitFor();
        const operatorRow = page.locator('.admin-account-table tbody tr').filter({ hasText: 'phase97.operator' });
        await operatorRow.waitFor();
        assert.equal(await operatorRow.locator('select').count(), 0);
        await operatorRow.getByRole('button', { name: '1', exact: true }).click();
        const ordersDialog = page.getByRole('dialog', { name: 'Đơn hàng · phase97.operator' });
        await ordersDialog.getByText('INV-P97-DOUBLE', { exact: true }).waitFor();
        await ordersDialog.getByRole('button', { name: 'Tạo QR' }).click();
        const waybillQr = ordersDialog.locator('img[alt="Mã QR INV-P97-DOUBLE"]');
        await page.waitForFunction(() => {
            const image = document.querySelector('img[alt="Mã QR INV-P97-DOUBLE"]');
            return image?.complete && image.naturalWidth > 0;
        });
        assert.equal(new URL(await waybillQr.getAttribute('src'), origin).searchParams.get('text'), 'INV-P97-DOUBLE');
        await ordersDialog.getByRole('button', { name: 'Đóng hộp thoại' }).click();

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Tạo tài khoản' }).click();
        let accountDialog = page.getByRole('dialog', { name: 'Tạo tài khoản' });
        await accountDialog.locator('input[name="username"]').fill('phase97.ui-account');
        await accountDialog.locator('input[name="password"]').fill('phase97-ui-password');
        await accountDialog.locator('select[name="role"]').selectOption('operator');
        await accountDialog.getByRole('button', { name: 'Hủy' }).click();
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM users WHERE username = 'phase97.ui-account'").get().count, 0);

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Tạo tài khoản' }).click();
        accountDialog = page.getByRole('dialog', { name: 'Tạo tài khoản' });
        await accountDialog.locator('input[name="username"]').fill('phase97.ui-account');
        await accountDialog.locator('input[name="password"]').fill('phase97-ui-password');
        await accountDialog.locator('select[name="role"]').selectOption('operator');
        await accountDialog.getByRole('button', { name: 'Tạo tài khoản' }).click();
        await page.getByText('Đã tạo tài khoản phase97.ui-account.', { exact: true }).waitFor();
        await page.locator('.admin-management-filters input').first().fill('phase97.ui-account');
        await page.getByRole('button', { name: 'Tìm kiếm' }).click();
        const uiAccountRow = page.locator('.admin-account-table tbody tr').filter({ hasText: 'phase97.ui-account' });
        await uiAccountRow.waitFor();

        await uiAccountRow.getByRole('button', { name: 'Đặt mật khẩu' }).click();
        const passwordDialog = page.getByRole('dialog', { name: 'Đặt mật khẩu' });
        await passwordDialog.locator('input[name="password"]').fill('phase97-ui-password-reset');
        await passwordDialog.getByRole('button', { name: 'Hủy' }).click();
        await uiAccountRow.getByRole('button', { name: 'Đặt mật khẩu' }).click();
        const savedPasswordDialog = page.getByRole('dialog', { name: 'Đặt mật khẩu' });
        await savedPasswordDialog.locator('input[name="password"]').fill('phase97-ui-password-reset');
        await savedPasswordDialog.getByRole('button', { name: 'Lưu mật khẩu' }).click();
        await page.getByText('Đã đặt lại mật khẩu cho phase97.ui-account.', { exact: true }).waitFor();
        assert.equal((await login('/api/kiemke/login', 'phase97.ui-account', 'phase97-ui-password-reset')).response.status, 200);

        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await uiAccountRow.locator('select[aria-label="Vai trò phase97.ui-account"]').selectOption('admin');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Hủy' }).click();
        assert.equal(database.prepare("SELECT role FROM users WHERE username = 'phase97.ui-account'").get().role, 'operator');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await uiAccountRow.locator('select[aria-label="Vai trò phase97.ui-account"]').selectOption('admin');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Lưu vai trò' }).click();
        await page.getByText('Đã cập nhật 1 vai trò.', { exact: true }).waitFor();
        assert.equal(database.prepare("SELECT role FROM users WHERE username = 'phase97.ui-account'").get().role, 'admin');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Sửa' }).click();
        await uiAccountRow.locator('select[aria-label="Vai trò phase97.ui-account"]').selectOption('operator');
        await page.locator('.admin-mini-toolbar').getByRole('button', { name: 'Lưu vai trò' }).click();
        await page.getByText('Đã cập nhật 1 vai trò.', { exact: true }).waitFor();

        await uiAccountRow.getByRole('button', { name: 'Khóa' }).click();
        const statusDialog = page.getByRole('dialog', { name: 'Xác nhận khóa tài khoản' });
        await statusDialog.getByLabel('Lý do khóa').fill('Acceptance UI lock reason');
        await statusDialog.getByRole('button', { name: 'Hủy' }).click();
        assert.equal(database.prepare("SELECT active FROM users WHERE username = 'phase97.ui-account'").get().active, 1);
        await uiAccountRow.getByRole('button', { name: 'Khóa' }).click();
        const confirmedStatusDialog = page.getByRole('dialog', { name: 'Xác nhận khóa tài khoản' });
        await confirmedStatusDialog.getByLabel('Lý do khóa').fill('Acceptance UI lock reason');
        await confirmedStatusDialog.getByRole('button', { name: 'Khóa tài khoản' }).click();
        await page.getByText('Đã khóa tài khoản.', { exact: true }).waitFor();
        assert.equal(database.prepare("SELECT active FROM users WHERE username = 'phase97.ui-account'").get().active, 0);
        await uiAccountRow.getByRole('button', { name: 'Mở khóa' }).click();
        await page.getByRole('dialog', { name: 'Xác nhận mở khóa tài khoản' }).getByRole('button', { name: 'Mở khóa' }).click();
        await page.getByText('Đã mở khóa tài khoản.', { exact: true }).waitFor();
        assert.equal(database.prepare("SELECT active FROM users WHERE username = 'phase97.ui-account'").get().active, 1);

        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
        await page.setViewportSize({ width: 1280, height: 720 });

        const guestInventory = await request('/api/kiemke/me');
        assert.equal(guestInventory.status, 401);
        const guestCreate = await request('/api/kiemke', { method: 'POST', body: { waybill: 'INV-P97-GUEST' } });
        assert.equal(guestCreate.status, 401);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM inventory_history WHERE waybill='INV-P97-GUEST'").get().count, 0);

        const duplicateWhileReferenced = await request('/api/history', {
            method: 'POST',
            body: { barcode: 'RELEASE-SYS-97', chonHuyen: 'TP.Lào Cai', chonXa: 'Thống Nhất', chonThon: '', fields: {} },
        });
        assert.equal(duplicateWhileReferenced.status, 201);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM history WHERE barcode='RELEASE-SYS-97'").get().count, 2);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM barcode_registry_history WHERE barcode='RELEASE-SYS-97'").get().count, 2);
        database.prepare("UPDATE history SET created_at = ? WHERE barcode='RELEASE-SYS-97'")
            .run(new Date(now.getTime() - 100 * 60 * 60 * 1000).toISOString());
        const releaseCleanup = pruneExpiredHistory(database, now.toISOString());
        assert.equal(releaseCleanup.historyDeleted >= 1, true);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM history WHERE barcode='RELEASE-SYS-97'").get().count, 0);
        assert.equal(database.prepare("SELECT COUNT(*) AS count FROM barcode_registry_history WHERE barcode='RELEASE-SYS-97'").get().count, 0);
        assert.equal(database.prepare("SELECT status FROM barcode_registry WHERE barcode='RELEASE-SYS-97'").get().status, 'released');
        const secondCleanup = pruneExpiredHistory(database, now.toISOString());
        assert.equal(secondCleanup.historyDeleted, 0);
        assert.equal(secondCleanup.inventoryDeleted, 0);
        const releasedBarcodeReuse = await request('/api/history', {
            method: 'POST',
            body: { barcode: 'RELEASE-SYS-97', chonHuyen: 'TP.Lào Cai', chonXa: 'Thống Nhất', chonThon: '', fields: {} },
        });
        assert.equal(releasedBarcodeReuse.status, 201);
        assert.equal(database.prepare("SELECT status FROM barcode_registry WHERE barcode='RELEASE-SYS-97'").get().status, 'new');

        assert.deepEqual(pageErrors, []);
        assert.equal(database.pragma('integrity_check', { simple: true }), 'ok');
        assert.deepEqual(database.pragma('foreign_key_check'), []);

        await new Promise((resolve, reject) => apiServer.close(error => error ? reject(error) : resolve()));
        apiServer = null;
        database.close();
        database = null;
        delete require.cache[require.resolve('../database')];
        delete require.cache[require.resolve('../server')];

        const routeProbeSource = `
            const assert = require('node:assert/strict');
            const app = require(${JSON.stringify(path.join(process.cwd(), 'server.js'))});
            (async () => {
                const server = app.listen(0, '127.0.0.1');
                await new Promise(resolve => server.once('listening', resolve));
                const base = 'http://127.0.0.1:' + server.address().port;
                try {
                    const results = {};
                    for (const route of ['/', '/admin', '/kiemke']) {
                        const response = await fetch(base + route);
                        results[route] = { status: response.status, body: await response.text() };
                    }
                    for (const route of ['/api/form-fields', '/api/geography']) {
                        const response = await fetch(base + route);
                        results[route] = { status: response.status, type: response.headers.get('content-type'), body: await response.text() };
                    }
                    const unknownApi = await fetch(base + '/api/system-acceptance-not-a-route');
                    results.unknownApi = { status: unknownApi.status, body: await unknownApi.text() };
                    console.log('PHASE97_RESULTS=' + JSON.stringify(results));
                } finally {
                    await new Promise(resolve => server.close(resolve));
                }
            })().catch(error => { console.error(error); process.exitCode = 1; });
        `;
        const productionRoutes = spawnSync(process.execPath, ['-e', routeProbeSource], {
            cwd: process.cwd(),
            encoding: 'utf8',
            env: {
                ...process.env,
                DATABASE_PATH: path.join(directory, 'history.sqlite'),
                ADMIN_USERNAME: 'phase97.admin',
                ADMIN_PASSWORD: 'phase97-admin-password',
                SESSION_SECRET: 'phase97-isolated-session-secret-with-at-least-32-bytes',
                NODE_ENV: 'production',
            },
        });
        assert.equal(productionRoutes.status, 0, `${productionRoutes.stderr}\n${productionRoutes.stdout}`);
        const resultLine = productionRoutes.stdout.split('\n').find(line => line.startsWith('PHASE97_RESULTS='));
        assert.ok(resultLine, productionRoutes.stdout);
        const routeResults = JSON.parse(resultLine.slice('PHASE97_RESULTS='.length));
        assert.equal(routeResults['/'].status, 200);
        assert.match(routeResults['/'].body, /index(?:-[^" ]+)?\.js|barcodeInput/);
        assert.doesNotMatch(routeResults['/'].body, /src="\/src\/main\.jsx"/);
        assert.equal(routeResults['/admin'].status, 200);
        assert.match(routeResults['/admin'].body, /<div id="root"><\/div>/);
        assert.match(routeResults['/admin'].body, /assets\/index-[^" ]+\.js/);
        assert.equal(routeResults['/kiemke'].status, 200);
        assert.match(routeResults['/kiemke'].body, /<div id="root"><\/div>/);
        assert.match(routeResults['/kiemke'].body, /assets\/index-[^" ]+\.js/);
        assert.equal(routeResults['/api/form-fields'].status, 200);
        assert.match(routeResults['/api/form-fields'].type, /application\/json/);
        assert.equal(routeResults['/api/geography'].status, 200);
        assert.match(routeResults['/api/geography'].type, /application\/json/);
        assert.equal(routeResults.unknownApi.status, 404);
        assert.doesNotMatch(routeResults.unknownApi.body, /id="root"|src="\/src\/main\.jsx"/);

        console.log('System acceptance passed; Express production routing remains legacy at /, /admin, and /kiemke.');
    } finally {
        for (const context of contexts) await context.close();
        if (browser) await browser.close();
        if (vite) await vite.close();
        if (apiServer) await new Promise(resolve => apiServer.close(resolve));
        if (database) database.close();
        for (const key of environmentKeys) {
            if (previousEnvironment[key] === undefined) delete process.env[key];
            else process.env[key] = previousEnvironment[key];
        }
        delete require.cache[require.resolve('../database')];
        delete require.cache[require.resolve('../server')];
        fs.rmSync(directory, { recursive: true, force: true });
    }

    async function browserContext() {
        if (!browser) browser = await chromium.launch({ headless: true });
        return browser.newContext();
    }
});