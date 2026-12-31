const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const { chromium } = require('playwright');
const { applyBarcodeRegistryMigration } = require('../barcode-registry');

const environmentKeys = ['DATABASE_PATH', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SESSION_SECRET', 'NODE_ENV'];

test('HOA SPACE integrates VTP and isolated fake-imasage with hierarchical sidebar, deep links, CSS isolation, and mobile drawer', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hoa-space-integration-'));
    const previousEnvironment = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]]));
    let database;
    let apiServer;
    let vite;
    let browser;

    try {
        Object.assign(process.env, {
            DATABASE_PATH: path.join(directory, 'history.sqlite'),
            ADMIN_USERNAME: 'hs.admin',
            ADMIN_PASSWORD: 'hs-admin-password',
            SESSION_SECRET: 'hoa-space-integration-secret-with-at-least-32-bytes',
            NODE_ENV: 'test',
        });

        database = require('../database');
        applyBarcodeRegistryMigration(database, new Date().toISOString());
        apiServer = require('../server').listen(0, '127.0.0.1');
        await once(apiServer, 'listening');
        const apiOrigin = `http://127.0.0.1:${apiServer.address().port}`;

        const { createServer } = await import('vite');
        vite = await createServer({
            configFile: path.join(process.cwd(), 'frontend', 'vite.config.js'),
            root: path.join(process.cwd(), 'frontend'),
            appType: 'spa',
            logLevel: 'error',
            server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiOrigin } } },
        });
        await vite.listen();
        const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;

        browser = await chromium.launch();
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));

        // 1. VTP Home inside HOA SPACE vertical sidebar
        await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
        await page.locator('#barcodeInput').waitFor();
        assert.equal(await page.title(), 'Hoa Space - VTP');

        const sidebar = page.locator('.hs-sidebar--desktop');
        await sidebar.waitFor();
        assert.equal(await page.locator('.hs-skip-link').getAttribute('href'), '#app-main');
        assert.equal(await sidebar.getByText('HOA SPACE').isVisible(), true);
        assert.equal(await sidebar.getByText('APPLICATIONS').isVisible(), true);
        assert.equal(await sidebar.locator('a[href="/fake-imasage"]').isVisible(), true);

        // VTP submenu auto-expands on VTP routes and supports manual toggle
        const vtpToggle = sidebar.locator('.hs-nav__app-toggle');
        assert.equal(await vtpToggle.getAttribute('aria-expanded'), 'true');
        assert.equal(await sidebar.locator('.hs-nav__sublist a[href="/"]').isVisible(), true);
        assert.equal(await sidebar.locator('.hs-nav__sublist a[href="/kiemke"]').isVisible(), true);

        // Desktop collapsible rail toggle via button & hover-to-expand + leave-to-collapse + Ctrl+B
        await page.getByRole('button', { name: 'Thu gọn thanh bên' }).click();
        assert.ok((await sidebar.getAttribute('class')).includes('hs-sidebar--collapsed'));
        // Move mouse away first (clears click suppressHover), then hover back to auto-expand
        await page.mouse.move(600, 300);
        await page.mouse.move(24, 240);
        await page.waitForFunction(() => (
            document.querySelector('.hs-sidebar--desktop')?.classList.contains('hs-sidebar--hover-expanded')
        ));
        assert.equal(await sidebar.locator('#hs-vtp-children').isVisible(), true);
        // Move mouse away to auto-collapse back to rail
        await page.mouse.move(600, 300);
        await page.waitForFunction(() => (
            !document.querySelector('.hs-sidebar--desktop')?.classList.contains('hs-sidebar--hover-expanded')
        ));
        await page.keyboard.press('Control+b');
        assert.ok(!(await sidebar.getAttribute('class')).includes('hs-sidebar--collapsed'));

        // Toggle VTP group collapse & expand again
        await vtpToggle.click();
        assert.equal(await vtpToggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await sidebar.locator('#hs-vtp-children').count(), 0);
        await vtpToggle.click();
        assert.equal(await vtpToggle.getAttribute('aria-expanded'), 'true');
        assert.equal(await sidebar.locator('#hs-vtp-children').isVisible(), true);

        // Host VTP CSS must NOT be polluted by fake-imasage
        const hostBgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
        assert.equal(hostBgBefore, 'none');

        // 2. Navigate to fake-imasage via sidebar (VTP submenu auto-collapses off VTP routes)
        await sidebar.locator('a[href="/fake-imasage"]').click();
        await page.waitForURL(`${origin}/fake-imasage`);
        assert.equal(await page.title(), 'Hoa Space - Tin Nhắn');
        assert.equal(await vtpToggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await sidebar.locator('#hs-vtp-children').count(), 0);
        const iframe = page.locator('iframe.hs-app-frame');
        await iframe.waitFor();
        assert.equal(await iframe.getAttribute('src'), '/apps/fake-imasage/index.html');

        const frame = page.frameLocator('iframe.hs-app-frame');
        await frame.getByRole('heading', { name: 'Dựng một cuộc trò chuyện.' }).waitFor();

        // Interact inside fake-imasage iframe (customize dialog)
        await frame.getByRole('button', { name: 'Tùy chỉnh hội thoại', exact: true }).click();
        await frame.locator('#setting-name').fill('+84 98 7654321');
        await frame.getByRole('button', { name: 'Lưu thay đổi' }).click();
        assert.equal(await frame.locator('#contact-name').textContent(), '+84 98 7654321');

        // CSS isolation check: host document still has no dotted background & iframe has dotted background
        const hostBgWithIframe = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
        assert.equal(hostBgWithIframe, 'none');
        const iframeBg = await page.locator('iframe.hs-app-frame').evaluate(el => (
            el.contentWindow.getComputedStyle(el.contentDocument.body).backgroundImage
        ));
        assert.match(iframeBg, /radial-gradient/);

        // Light/Dark theme synchronization between HOA SPACE aside and Tin nhắn iframe
        await sidebar.getByRole('button', { name: 'Bật giao diện tối' }).click();
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
        await page.waitForFunction(() => {
            const doc = document.querySelector('iframe.hs-app-frame')?.contentDocument;
            return doc?.documentElement?.dataset?.hsTheme === 'dark'
                && doc?.querySelector('.conversation')?.getAttribute('data-wallpaper') === 'dark';
        });
        await sidebar.getByRole('button', { name: 'Bật giao diện sáng' }).click();
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
        await page.waitForFunction(() => {
            const doc = document.querySelector('iframe.hs-app-frame')?.contentDocument;
            return doc?.documentElement?.dataset?.hsTheme === 'light'
                && doc?.querySelector('.conversation')?.getAttribute('data-wallpaper') === 'light';
        });

        // 3. Direct refresh & back/forward navigation
        await page.reload({ waitUntil: 'networkidle' });
        await page.locator('iframe.hs-app-frame').waitFor();
        assert.equal(await sidebar.locator('a[href="/fake-imasage"]').getAttribute('aria-current'), 'page');

        await page.goBack();
        await page.waitForURL(`${origin}/`);
        await page.locator('#barcodeInput').waitFor();
        assert.equal(await vtpToggle.getAttribute('aria-expanded'), 'true');
        assert.equal(await sidebar.locator('.hs-nav__sublist a[href="/"]').getAttribute('aria-current'), 'page');

        await page.goForward();
        await page.waitForURL(`${origin}/fake-imasage`);
        await page.locator('iframe.hs-app-frame').waitFor();

        // 4. Admin login + deep-link /admin?section=ips synced with sidebar nested nav
        await page.goto(`${origin}/admin?section=ips`, { waitUntil: 'networkidle' });
        await page.locator('#admin-username').fill('hs.admin');
        await page.locator('#admin-password').fill('hs-admin-password');
        await page.getByRole('button', { name: 'Đăng nhập' }).click();
        await page.getByRole('heading', { name: 'IP truy cập' }).waitFor();
        assert.equal(await page.locator('.admin-management-nav').count(), 0);
        assert.equal(await page.locator('.app-navigation--desktop').count(), 0);
        assert.equal(await page.locator('.app-navigation--mobile').count(), 0);
        // Admin submenu auto-expands on /admin (and VTP auto-expands on /admin)
        assert.equal(await sidebar.locator('#hs-vtp-admin-children').isVisible(), true);
        assert.equal(await sidebar.locator('a[href="/admin?section=ips"]').getAttribute('aria-current'), 'page');

        // Switch admin tab inside page -> sidebar nested item follows
        await sidebar.locator('a[href="/admin?section=accounts"]').click();
        await page.waitForURL(`${origin}/admin?section=accounts`);
        assert.equal(await sidebar.locator('a[href="/admin?section=accounts"]').getAttribute('aria-current'), 'page');

        // 5. Mobile responsive drawer: Escape closes & restores focus to trigger
        await page.setViewportSize({ width: 390, height: 844 });
        const menuTrigger = page.getByRole('button', { name: 'Mở menu HOA SPACE' });
        await menuTrigger.click();
        const drawer = page.locator('.hs-sidebar--drawer');
        await drawer.waitFor();
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });
        assert.equal(await menuTrigger.evaluate(el => document.activeElement === el), true);

        await menuTrigger.click();
        await drawer.waitFor();
        await drawer.locator('a[href="/fake-imasage"]').click();
        await page.waitForURL(`${origin}/fake-imasage`);
        await drawer.waitFor({ state: 'hidden' });
        await page.locator('iframe.hs-app-frame').waitFor();
        assert.equal(await page.locator('.bottom-navigation').count(), 0);

        // Return to VTP on mobile -> single HOA SPACE drawer only (no legacy bottom navigation)
        await page.getByRole('button', { name: 'Mở menu HOA SPACE' }).click();
        await drawer.waitFor();
        await drawer.getByRole('button', { name: 'Mở rộng mục VTP' }).click();
        await drawer.locator('.hs-nav__sublist a[href="/"]').click();
        await page.waitForURL(`${origin}/`);
        await page.locator('#barcodeInput').waitFor();
        assert.equal(await page.locator('.bottom-navigation').count(), 0);

        assert.deepEqual(pageErrors, []);
        await context.close();
    } finally {
        if (browser) await browser.close();
        if (vite) await vite.close();
        if (apiServer) await new Promise(resolve => apiServer.close(resolve));
        if (database?.open) database.close();
        for (const key of environmentKeys) {
            if (previousEnvironment[key] === undefined) delete process.env[key];
            else process.env[key] = previousEnvironment[key];
        }
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
