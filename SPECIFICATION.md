# Đặc tả Cơ chế và Cấu trúc Dự án VTP (`vtp-label-generator`)

Tài liệu này mô tả toàn bộ cấu trúc mã nguồn, mô hình dữ liệu, cơ chế vận hành, bảo mật, giao diện và quy trình triển khai được rà soát trực tiếp từ mã nguồn dự án.

---

## 1. Tổng quan Kiến trúc

**VTP Label Generator** là ứng dụng web tạo tem vận chuyển (Code 128 + QR Code, khổ in A7 `105mm × 74mm`), quản lý kiểm kê vận đơn và quản trị hệ thống.

- **Backend**: Node.js (`>= 20`), Express 5 (`server.js`), lưu trữ dữ liệu và phiên đăng nhập trên SQLite qua `better-sqlite3` (`database.js`, `session-store.js`).
- **Frontend chính (Production)**: React 19 + Vite 6 SPA/PWA (`frontend/`), build ra `frontend/dist/`.
- **Frontend Legacy (Development)**: Bộ trang HTML/CSS/JS thuần ở thư mục gốc (`index.html`, `ketqua.html`, `kiemke.html`, `admin.html`, `navigation.js`) chỉ được Express phục vụ khi `NODE_ENV !== 'production'`.
- **Hạ tầng triển khai**: GitHub Actions (`.github/workflows/deploy.yml`) đóng gói artifact (`scripts/package-release.sh`), triển khai nguyên tử qua symlink `current` + backup SQLite + rollback tự động (`ops/deploy-release.sh`), chạy dưới `systemd` (`ops/vtp.service.example`) và `nginx` (`nginx/vtp.conf.example`).

### Sơ đồ phân luồng phục vụ (Development vs Production)

```text
[Dev: NODE_ENV !== 'production']
  ├─ Vite dev server (npm run dev) ──(proxy /api)──► Express (:3001)
  └─ Express trực tiếp: /, /ketqua.html, /kiemke, /admin ──► Legacy HTML/CSS/JS ở root

[Production: NODE_ENV === 'production']
  └─ Nginx (:443 TLS)
       ├─ /assets/, /icons/, /manifest.webmanifest, /sw.js ──► Static từ /var/www/vtp/current/frontend/dist
       ├─ /api, /api/*, /healthz ──► Proxy tới Express (127.0.0.1:3001)
       └─ / (fallback @app) ──► Express sendFrontendApp() ──► frontend/dist/index.html
```

---

## 2. Cấu trúc Thư mục Dự án

| Đường dẫn | Vai trò |
|---|---|
| `server.js` | Máy chủ Express: middleware, bảo mật, định danh ẩn danh, auth/RBAC, toàn bộ REST API, static/SPA serving, cron dọn lịch sử. |
| `database.js` | Khởi tạo kết nối SQLite (WAL, Foreign Keys), DDL bảng/index, nâng cấp schema legacy và seed dữ liệu ban đầu. |
| `barcode-registry.js` | Cơ chế đăng ký, backfill, giải quyết trùng lặp và giải phóng (release) mã vận đơn gắn với `history`. |
| `session-store.js` | Lớp `SQLiteSessionStore` kế thừa `express-session.Store`, lưu và dọn session hết hạn trong bảng `sessions`. |
| `migrations/20261003_barcode_registry.js` | Script CLI migrate bảng `barcode_registry` & `barcode_registry_history` cho DB dev cục bộ kèm backup & kiểm tra fingerprint SHA-256. |
| `frontend/` | Ứng dụng React 19 + Vite 6 PWA (`src/app/`, `src/features/{orders,inventory,admin}/`, `src/shared/`, `src/pwa/`, `public/`). |
| `index.html`, `ketqua.html`, `kiemke.html`, `admin.html`, `login.html`, `navigation.js`, `*.css`, `a7.svg` | Giao diện HTML/CSS/JS legacy ở thư mục gốc và mẫu nền SVG tem A7 (`a7.svg`). Lưu ý `/login` redirect sang `/admin`. |
| `scripts/package-release.sh` | Đóng gói release `.tar.gz` + `.sha256`, kiểm tra phụ thuộc production (không chứa `vite`, `.env`, `node_modules`, `.sqlite`). |
| `ops/deploy-release.sh` | Script triển khai/rollback trên VPS: kiểm tra systemd/quyền/DB, backup SQLite, hoán đổi symlink `current`, healthcheck và tự rollback. |
| `ops/vps-inventory.sh` | Script kiểm tra hiện trạng VPS (`--read-only` và `--check`), ẩn toàn bộ secret. |
| `ops/vtp.service.example` | Mẫu unit `systemd` (user `deploy`, hardening `ProtectSystem=strict`, `ReadWritePaths=/var/www/vtp/data`). |
| `nginx/vtp.conf.example` | Mẫu cấu hình Nginx SSL + static cache + proxy `/api` & `/healthz` tới `127.0.0.1:3001`. |
| `.github/workflows/deploy.yml` | Pipeline CI/CD build & deploy tự động khi push nhánh `main`. |
| `tests/*.test.js`, `prepare-vtp-auth-test.js` | Bộ kiểm thử tích hợp, chấp nhận hệ thống (Playwright + `node:test` + `jsqr`) và script chuẩn bị môi trường test auth cô lập. |

---

## 3. Cơ sở dữ liệu SQLite & Cơ chế Dữ liệu

### 3.1. Khởi tạo và Ràng buộc (`database.js`)
- **Đường dẫn DB**: `process.env.DATABASE_PATH` hoặc mặc định `data/history.sqlite`.
- **Bảo vệ Production**: Khi `NODE_ENV === 'production'`, nếu file SQLite chưa tồn tại thì throw error và từ chối tự tạo DB mới (`fileMustExist: true`).
- **Pragma bắt buộc**: `journal_mode = WAL` và `foreign_keys = ON`.
- **Kiểm tra khởi động (`server.js`)**: Gọi `barcodeRegistry.assertBarcodeRegistryReady(database)` — bắt buộc đã tồn tại bảng `barcode_registry`, `barcode_registry_history` và khóa `barcode_registry_v1` trong `app_settings`.

### 3.2. Lược đồ các bảng (Schema)

1. **Quản lý tài khoản & Phiên**:
   - `users`: `id`, `username` (UNIQUE), `password_hash` (bcrypt cost 12), `role` (`'admin' | 'operator'`), `active`, `disabled_reason`, `created_at`.
   - `sessions`: `sid` (PK), `session` (JSON), `expires_at` (index `sessions_expires_at_idx`).
   - `inventory_sessions`: `token_hash` (PK, SHA-256 của cookie `vtp.kiemke.sid`), `user_id` (FK `users.id` `ON DELETE CASCADE`), `expires_at`, `created_at`.

2. **Kiểm soát IP & Định danh ẩn danh**:
   - `ip_controls`: `ip` (PK), `label`, `blocked` (`0|1`), `updated_at`.
   - `anonymous_users`: `id` (PK, dạng `u_<uuidv4>`), `first_seen_at`, `last_seen_at`.
   - `anonymous_sessions`: `id` (PK, SHA-256 của cookie `vtp.anon.sid`), `anonymous_user_id` (FK `anonymous_users.id` `ON DELETE CASCADE`), `first_seen_at`, `last_seen_at`.
   - `anonymous_user_ips`: `(anonymous_user_id, ip)` (PK, FK CASCADE), `first_seen_at`, `last_seen_at`, `request_count`.

3. **Địa bàn hành chính & Trường nhập liệu động**:
   - `districts`: `id`, `name` (UNIQUE), `kind` (`'city' | 'district'`), `is_hidden`, `created_at`.
   - `communes`: `id`, `district_id` (FK `districts.id` `ON DELETE CASCADE`), `name`, `is_hidden`, `created_at`, `UNIQUE(district_id, name)`.
   - `villages`: `id`, `commune_id` (FK `communes.id` `ON DELETE CASCADE`), `name`, `is_hidden`, `created_at`, `UNIQUE(commune_id, name)`.
   - `form_fields`: `field_key` (PK), `label`, `input_type` (`'text' | 'tel' | 'number'`), `visible`, `default_value`, `sort_order`.
   - `app_settings`: `key` (PK), `value` — lưu cờ seed (`geography_seeded`, `villages_seeded`, `form_fields_seeded`) và mốc migration (`barcode_registry_v1`).

4. **Lịch sử tạo tem, Kiểm kê & Barcode Registry**:
   - `history`: `id`, `ip`, `barcode`, `district`, `commune`, `village`, `legacy_username`, `creator_username`, `field_values` (JSON snapshot), `short_token` (UNIQUE index, 8 ký tự ngẫu nhiên cho link rút gọn), `anonymous_user_id`, `created_at`.
   - `inventory_history`: `id`, `ip`, `waybill`, `creator_username`, `anonymous_user_id`, `created_by_user_id` (FK `users.id` `ON DELETE SET NULL`), `created_at`.
   - `barcode_registry`: `barcode` (`COLLATE BINARY` PK), `status` (`'legacy_unique' | 'legacy_ambiguous' | 'new' | 'released'`), `origin` (`'legacy' | 'new'`), `registered_at`, `released_at`, `legacy_history_count`. Có `CHECK` đồng bộ `status = 'released'` ⇔ `released_at IS NOT NULL`.
   - `barcode_registry_history`: `(barcode, history_id)` PK, `history_id` UNIQUE, FK CASCADE tới `barcode_registry(barcode)` và `history(id)`.

### 3.3. Cơ chế Barcode Registry & Lưu giữ 72 giờ (`barcode-registry.js`)
- **Tạo mới & Cho phép trùng mã (`registerHistory`)**:
  - Chuẩn hóa mã bằng `trim()` (giữ phân biệt hoa/thường `COLLATE BINARY`).
  - Thực thi trong `transaction.immediate()`: upsert `barcode_registry` về `status = 'new', origin = 'new', released_at = NULL`, chèn dòng mới vào `history` và ánh xạ vào `barcode_registry_history`.
  - Việc gửi cùng một mã vận đơn nhiều lần (kể cả đồng thời) đều tạo ra bản ghi `history` riêng biệt dưới cùng một khóa `barcode_registry`.
- **Tra cứu (`resolveBarcodeHistory`)**:
  - Join `barcode_registry_history` → `history` → `ip_controls`. Trả về `not_found`, `released`/`expired`, `unique` (1 dòng) hoặc `ambiguous` (>1 dòng).
- **Dọn lịch sử quá hạn (`pruneExpiredHistory`)**:
  - Thời hạn lưu giữ: `generatedCodeRetentionMs = 3 * 24 * 60 * 60 * 1000` (72 giờ).
  - Chạy khi khởi động `server.js`, định kỳ mỗi 1 giờ (`setInterval(...).unref()`), và trước các thao tác ghi/truy vấn lịch sử.
  - Xóa `history` và `inventory_history` có `created_at < cutoff` (khi xóa `history`, `barcode_registry_history` tự xóa theo `ON DELETE CASCADE`) và xóa `inventory_sessions` đã hết hạn (`expires_at <= Date.now()`). Chỉ khi có bản ghi `history` bị xóa (`history.changes > 0`), hệ thống mới cập nhật các mã không còn tham chiếu trong `barcode_registry` sang `status = 'released'`.
  - Ngoài ra, tác vụ nền mỗi giờ (`pruneStaleAnonymousActivity`) dọn `anonymous_sessions` và `anonymous_users` không hoạt động quá 30 ngày và không còn liên kết tới `history`/`inventory_history`.

---

## 4. Cơ chế Bảo mật, Xác thực và Định danh

### 4.1. Biến môi trường & Khởi tạo Admin (`server.js`)
- Bắt buộc khi khởi động (thiếu hoặc sai sẽ `process.exit(1)`):
  - `ADMIN_USERNAME`: khớp `/^[a-z0-9._-]{3,32}$/`
  - `ADMIN_PASSWORD`: tối thiểu 6 ký tự, tối đa 72 bytes UTF-8
  - `SESSION_SECRET`: tối thiểu 32 ký tự
- Nếu bảng `users` chưa có tài khoản `role = 'admin'`, hệ thống tự tạo tài khoản admin từ `.env` với `bcrypt.hashSync(adminPassword, 12)`.

### 4.2. Kiểm soát IP, Proxy & Giới hạn tốc độ (Rate Limit)
- **Proxy**: `app.set('trust proxy', TRUST_PROXY_HOPS)`. `getClientIp(req)` tách tiền tố `::ffff:` và xác thực qua `net.isIP`, trả `'unknown'` nếu không hợp lệ.
- **Chặn IP (`blockIfIpBlocked`)**: Kiểm tra `ip_controls.blocked` trước khi phục vụ trang public (`/`, `/index.html`, `/ketqua.html`, `/kiemke`), API tạo mã (`/api/history`, `/api/barcode`, `/api/qrcode`, `/api/kiemke`), `/api/geography`, `/api/form-fields` và `/api/kiemke/login`. Trả HTTP `403`.
- **Rate Limit (trong bộ nhớ tiến trình)**:
  - `loginRateLimit` (`/api/login`): tối đa 10 lần thất bại / 15 phút (`skipSuccessfulRequests: true`).
  - `inventoryLoginRateLimit` (`/api/kiemke/login`): tối đa 10 lần thất bại / 15 phút (`skipSuccessfulRequests: true`).
  - `generationRateLimit` (`/api/history`, `/api/kiemke`, `/api/barcode`, `/api/qrcode`): tối đa 120 yêu cầu / phút / IP.

### 4.3. Định danh Ẩn danh (`identifyAnonymousUser`)
- Cấp 2 cookie `HttpOnly`, `SameSite=Lax`, `Secure` (khi `NODE_ENV === 'production'`):
  - `vtp.uid`: `u_<uuidv4>`, thời hạn 1 năm (`maxAge: 365 ngày`).
  - `vtp.anon.sid`: `s_<uuidv4>`, session cookie, giá trị lưu trong `anonymous_sessions.id` được băm SHA-256.
- Mỗi request hợp lệ ghi nhận/cập nhật `anonymous_users`, `anonymous_sessions` và tăng `request_count` trong `anonymous_user_ips`. Khi tạo tem hoặc tạo QR kiểm kê, `anonymous_user_id` được gắn vào bản ghi lịch sử.

### 4.4. Xác thực, Phiên & Phân quyền (RBAC)
- **Session chính (`vtp.sid`)**: `express-session` lưu trong `SQLiteSessionStore` (hết hạn sau 8 giờ; dọn session hết hạn mỗi 1 giờ). Đăng nhập thành công gọi `req.session.regenerate()` chống session fixation.
- **Session kiểm kê legacy (`vtp.kiemke.sid`)**: Khi `operator` đăng nhập tại `/api/kiemke/login`, hệ thống tạo thêm token ngẫu nhiên 32 bytes (lưu SHA-256 vào `inventory_sessions`, hạn 8 giờ). Middleware `requireInventoryUser` chấp nhận cả `vtp.sid` lẫn `vtp.kiemke.sid` (và tự nâng cấp sang `req.session`).
- **Tài khoản bị khóa**: Khi `users.active = 0`, đăng nhập tại `/api/kiemke/login` trả HTTP `403` với `code: 'ACCOUNT_DISABLED'` và `reason: disabled_reason`.
- **Thu hồi phiên (`revokeInventorySessions`)**: Khi admin đổi role, khóa tài khoản, đặt lại mật khẩu hoặc xóa user, hệ thống xóa toàn bộ bản ghi trong `inventory_sessions` và quét xóa các session của `userId` đó trong bảng `sessions`.
- **Bảo vệ Admin cuối cùng**: Cấm tự đổi role/tự khóa/tự xóa chính mình và cấm hạ quyền/khóa/xóa tài khoản `admin` đang hoạt động cuối cùng (HTTP `409`).
- **Ẩn chi tiết lỗi 5xx**: Error handler cuối cùng trong `server.js` trả JSON chung `"Máy chủ đang gặp sự cố. Vui lòng thử lại sau."` cho lỗi 5xx của `/api/*`, không lộ stacktrace hay lỗi SQLite.

---

## 5. Đặc tả REST API (`server.js`)

### 5.1. Health & Xác thực
| Method & Path | Quyền / Middleware | Chức năng |
|---|---|---|
| `GET /healthz` | Công khai | Chạy `SELECT 1` trên SQLite; trả `200 { status: "ok" }` hoặc `503`. |
| `POST /api/login` | `loginRateLimit` | Đăng nhập tài khoản `role = 'admin'` & `active = 1`, tạo session `vtp.sid`. |
| `POST /api/logout` | `requireAuthenticatedUser` | Hủy `vtp.sid` và `vtp.kiemke.sid` (nếu có), trả `204`. |
| `GET /api/admin/me` | `requireAdmin` | Trả `{ username }` nếu là admin hợp lệ; `401`/`403` nếu không. |
| `POST /api/kiemke/login` | `blockIfIpBlocked`, `inventoryLoginRateLimit` | Đăng nhập `admin` hoặc `operator`; trả `403 ACCOUNT_DISABLED` kèm lý do nếu bị khóa. |
| `POST /api/kiemke/logout` | `requireInventoryUser` | Xóa `inventory_sessions` và `req.session`, xóa cookie, trả `204`. |
| `GET /api/kiemke/me` | `requireInventoryUser` | Trả `{ id, username }`. |

### 5.2. Nghiệp vụ Tạo tem & Kiểm kê
| Method & Path | Quyền / Middleware | Chức năng |
|---|---|---|
| `GET /api/geography` | `blockIfIpBlocked`, `identifyAnonymousUser` | Trả cây `districts → communes → villages` (chỉ mục `is_hidden = 0`). |
| `GET /api/form-fields` | `blockIfIpBlocked`, `identifyAnonymousUser` | Trả danh sách cấu hình 4 trường nhập liệu theo `sort_order`. |
| `POST /api/history` | `blockIfIpBlocked`, `identifyAnonymousUser`, `generationRateLimit` | Lưu bản ghi tạo tem vào `history` + `barcode_registry`, sinh `short_token` 8 ký tự. Trường ẩn (`visible = 0`) bị server ép dùng `default_value`. Trả `201 { id, token, fields }`. |
| `GET /api/ketqua/:token` | `blockIfIpBlocked`, `identifyAnonymousUser` | Tra cứu thông tin tem theo `short_token` (hoặc trả `404` nếu không tồn tại/quá hạn 72 giờ). |
| `GET /api/barcode?text=...` | `blockIfIpBlocked`, `identifyAnonymousUser`, `generationRateLimit` | Sinh ảnh PNG barcode Code 128 qua `bwip-js` (`scale: 3, height: 12`), tối đa 512 ký tự. |
| `GET /api/qrcode?text=...` | `blockIfIpBlocked`, `identifyAnonymousUser`, `generationRateLimit` | Sinh ảnh PNG QR Code qua `qrcode` (`width: 150, margin: 1`), tối đa 512 ký tự. |
| `POST /api/kiemke` | `blockIfIpBlocked`, `identifyAnonymousUser`, `requireInventoryUser`, `generationRateLimit` | Sinh QR DataURL (`width: 260, margin: 1`) cho `waybill` và lưu vào `inventory_history`. Trả `201 { id, qrCode }`. |

### 5.3. API Quản trị (yêu cầu `requireAdmin`)
- **Lịch sử & Tra cứu**:
  - `GET /api/admin/history?page=&search=&barcode=`: Phân trang 50 dòng/trang; nếu có `barcode` khớp chính xác trong `barcode_registry`, trả toàn bộ các dòng khớp kèm `barcodeResolution` (`unique` / `ambiguous` / `released`). Trả kèm `generatedCodeTotal` (tổng `history + inventory_history`).
  - `GET /api/admin/created-codes?page=&ip=&anonymousUserId=&search=`: Hợp nhất (`UNION ALL`) `history` (`'tem'`) và `inventory_history` (`'kiểm kê'`).
  - `GET /api/admin/kiemke-history?page=&search=`: Lịch sử `inventory_history`.
  - `GET /api/admin/anonymous-users` & `GET /api/admin/anonymous-users/:id`: Danh sách và chi tiết anonymous UID, session, IP và số mã đã tạo.
- **Tài khoản (`users` & `inventory-accounts`)**:
  - `GET /api/admin/users?page=&search=&role=&status=`, `POST /api/admin/users`, `PATCH /api/admin/users/:id/role`, `PATCH /api/admin/users/:id/status`, `PUT /api/admin/users/:id/password`, `DELETE /api/admin/users/:id`.
  - `GET /api/admin/inventory-accounts`, `GET /api/admin/inventory-accounts/:id/orders?from=&to=&timezoneOffset=&page=`, `POST /api/admin/inventory-accounts`, `PATCH /api/admin/inventory-accounts/:id`, `PUT /api/admin/inventory-accounts/:id/password`.
- **IP Controls**:
  - `GET /api/admin/ips` (thống kê tổng hợp từ `history` + `inventory_history` join `ip_controls`).
  - `GET /api/admin/ips/:ip/history?page=`
  - `PUT /api/admin/ips` (cập nhật `label` và `blocked`).
- **Địa bàn & Trường nhập**:
  - `GET /api/admin/geography` (bao gồm cả mục `is_hidden = 1`).
  - CRUD + visibility cho `districts`, `communes`, `villages`: `POST /api/admin/{type}`, `PUT /api/admin/{type}/:id`, `DELETE /api/admin/{type}/:id`, `PATCH /api/admin/{type}/:id/visibility`.
  - `GET /api/admin/form-fields`, `PUT /api/admin/form-fields/:key` (kiểm tra `defaultValue` là số hợp lệ nếu `input_type === 'number'`).

---

## 6. Kiến trúc & Cơ chế Frontend (`frontend/`)

### 6.1. Điều hướng, Giao diện chung & Trạng thái
- **Client-side Router (`frontend/src/app/App.jsx`, `NavigationContext.jsx`)**:
  - Không dùng thư viện router ngoài; dùng `window.history.pushState`, lắng nghe `popstate` và chặn click trên thẻ `<a href>` cùng origin.
  - Khớp route theo hậu tố đường dẫn: `/admin` → `AdminPage`, `/kiemke` → `InventoryPage`, `/ketqua.html` → `OrderResultPage`, mặc định (`/`, `/index.html`) → `PublicOrderPage`. Mỗi route được bọc trong `PageErrorBoundary`.
- **Shell & Auth Sync (`AppShell.jsx`, `Navigation.jsx`)**:
  - Kiểm tra phiên tuần tự qua `GET /api/admin/me` rồi `GET /api/kiemke/me` (`authStatus`: `checking | authenticated | guest | error`).
  - Đồng bộ trạng thái đăng nhập/đăng xuất giữa các trang bằng sự kiện DOM `vtp:authchange`.
  - Lưu theme sáng/tối vào `localStorage['vtp-theme']`, cập nhật `document.documentElement.dataset.theme` và `<meta name="theme-color">`.
  - Hiển thị thanh điều hướng responsive (top bar desktop + bottom bar mobile), nút cài đặt PWA (`beforeinstallprompt`), banner offline và banner có bản cập nhật mới.
- **API Client (`frontend/src/shared/api/client.js`)**: `apiRequest()` chỉ nhận đường dẫn tương đối `/api/`, gửi `credentials: 'same-origin'`, ném `ApiError(message, status, data)`.

### 6.2. Các phân hệ chức năng
1. **Tạo tem & In A7 (`frontend/src/features/orders/`)**:
   - `PublicOrderPage`: Tải mới `/api/geography` và `/api/form-fields` mỗi lần mount (kèm `isCurrent` guard) để phản ánh ngay thay đổi từ Admin; dùng `submitLock` ref chống gửi trùng; sau khi `POST /api/history` thành công, điều hướng sang `/ketqua.html?<query>`.
   - `OrderResultPage`: Đọc tham số từ `URLSearchParams`, dùng `ResizeObserver` tính `--label-preview-scale` vừa màn hình. Hỗ trợ 2 renderer: `LabelSvg` (mặc định, dựng SVG trên nền tem A7 `105mm × 74mm` kèm đo/ngắt dòng text) và `ResultLabel` (khi có `?__renderer=legacy`). Vô hiệu hóa nút `In tem A7` nếu ảnh `/api/barcode` hoặc `/api/qrcode` lỗi.
2. **Kiểm kê (`frontend/src/features/inventory/InventoryPage.jsx`)**:
   - Hỗ trợ 2 cách nhập mã vận đơn: đọc Clipboard (`navigator.clipboard.readText()`) qua nút cố định (`createPortal` vào `document.body`) và Kéo-Thả (Drag & Drop, từ chối dữ liệu rỗng hoặc URL qua `isDraggedUrl()`).
   - Dùng `createInFlight` ref khóa đồng bộ để chặn double-click/submit kép.
   - Hiển thị modal QR trả về hoặc modal lý do khóa tài khoản (`ACCOUNT_DISABLED`).
3. **Quản trị (`frontend/src/features/admin/`)**:
   - `AdminPage` hiển thị `AdminLoginForm` nếu chưa đăng nhập admin, hoặc `AdminDashboard` với 5 tab nội bộ: `overview` (`OrderManagementPage` + `OrderDetailDialog` hỗ trợ xem chi tiết & in lại tem), `accounts` (`AccountManagement`), `addresses` (`AddressManagement`), `fields` (`FormFieldManagement`), `ips` (`IpManagement`).

### 6.3. Cơ chế PWA & Cập nhật Service Worker
- **Build-time (`frontend/vite.config.js`)**: Plugin `vtp-shell-service-worker` thu thập `index.html`, JS chunks, CSS/font/SVG và `publicAssets` (`manifest.webmanifest`, 4 icon PNG), tính SHA-256 lấy 12 ký tự tạo `CACHE_NAME = "vtp-shell-<version>"`, nhúng vào `frontend/src/pwa/service-worker.js` và xuất ra `sw.js`.
- **Chiến lược Cache (`service-worker.js`)**:
  - `install`: precache toàn bộ shell + `self.skipWaiting()`.
  - `activate`: xóa cache `vtp-shell-*` cũ, `self.clients.claim()`, và gửi message `{ type: 'VTP_APP_UPDATED' }` tới các cửa sổ đang mở nếu vừa thay thế cache cũ.
  - `fetch`: Bỏ qua non-GET, cross-origin và `/api/*`. Với navigation tới 5 route ứng dụng dùng **network-first** (fallback về `index.html` trong cache khi offline); với static precache dùng **cache-first**.
- **Tự động cập nhật phía Client (`frontend/src/main.jsx`)**:
  - Ở môi trường production, đăng ký `sw.js` với `updateViaCache: 'none'`.
  - Gọi `registration.update()` khi `load`, `pageshow`, `online`, `visibilitychange` (khi online & tab visible) và định kỳ mỗi 30 phút.
  - Khi `controllerchange` xảy ra (và trước đó đã có controller), tự động `window.location.reload()` một lần để nạp phiên bản mới.

---

## 7. Quy trình Build, Triển khai & Kiểm thử

### 7.1. Đóng gói & CI/CD (`.github/workflows/deploy.yml`, `scripts/package-release.sh`)
- Kích hoạt khi push nhánh `main` (`concurrency: vtp-production`, không hủy job đang chạy).
- **Job `build`**: `npm ci` → `npm run build` (`vite build frontend`) → `scripts/package-release.sh` gom `frontend/dist`, `server.js`, `database.js`, `barcode-registry.js`, `session-store.js`, `package*.json`, `migrations/`, `ops/deploy-release.sh`, `RELEASE_SHA`; cài thử `npm ci --omit=dev` để xác minh đủ dependency production và không có `vite`, sau đó xóa `node_modules` trước khi nén `.tar.gz` + `.sha256`.
- **Job `deploy`**: Upload qua SCP vào `/var/www/vtp/incoming/`, kiểm tra `sha256sum`, giải nén vào `/var/www/vtp/staging/<sha>-<run_id>-<run_attempt>` và chạy `ops/deploy-release.sh deploy`.

### 7.2. Cơ chế Deploy & Rollback an toàn trên VPS (`ops/deploy-release.sh`)
- **Kiểm tra Fail-Closed trước khi đổi bản**:
  - Kiểm tra `systemd` (`WorkingDirectory=/var/www/vtp`, `ExecStart` trỏ `/var/www/vtp/current/server.js`, `User`/`Group` khác `root`, `NODE_ENV=production`, `PORT=3001`, `DATABASE_PATH=/var/www/vtp/data/history.sqlite`, `EnvironmentFile` chỉ chấp nhận `/var/www/vtp/.env` không symlink và không mở quyền ghi/đọc cho group/other).
  - Kiểm tra quyền `sudo -n` restart service, dịch vụ hiện tại đang chạy và khỏe mạnh (`/healthz` + `/`).
  - Cài `npm ci --omit=dev` trong thư mục `staging`, symlink `data` tới `/var/www/vtp/data`, kiểm tra sở hữu và quyền `0700` (thư mục `data`) / `0600` (file DB và `-wal`/`-shm`).
- **Backup & Hoán đổi nguyên tử**:
  - Backup online bằng `better-sqlite3` `source.backup()` vào `/var/www/vtp/backups/` (`0600`), kiểm tra `PRAGMA integrity_check` và `foreign_key_check`.
  - Di chuyển `staging` → `releases/<release_id>`, trỏ symlink `current` nguyên tử bằng `ln -s` + `mv -Tf`, restart `systemd` và kiểm tra `wait_for_health` (15 lần × 2s). Nếu thất bại, `rollback_after_failure` tự động khôi phục `current` về `previous_release` và restart lại.
- **Công cụ kiểm tra VPS (`ops/vps-inventory.sh`)**: Cung cấp `--read-only` (thu thập thông tin OS, Node, Nginx, systemd, quyền DB/file, ẩn secret) và `--check` (preflight PASS/FAIL/CONFIRM).

### 7.3. Kiểm thử (`tests/` & `prepare-vtp-auth-test.js`)
- Dự án dùng `node:test` (không khai báo script `test` trong `package.json`), Playwright và `jsqr`:
  - `tests/barcode-registry.test.js`: Migration backfill, trùng lặp/concurrent `worker_threads`, retention 72h & release, API `/api/admin/history` & `POST /api/history`.
  - `tests/database-integrity.test.js`: Idempotency, rollback transaction, ràng buộc FK/CHECK, xử lý `SQLITE_BUSY` không lộ lỗi nội bộ, từ chối tự tạo DB ở production.
  - `tests/admin-integration.test.js`: RBAC, cookie `HttpOnly`/`SameSite=Lax`, phân trang, quản lý user/khóa tài khoản/xóa session, CRUD địa bàn, trường nhập, IP.
  - `tests/inventory-integration.test.js`: Playwright kiểm tra Clipboard API, Drag & Drop, giải mã ảnh QR bằng `jsqr`, chặn double-submit, khóa tài khoản, responsive.
  - `tests/system-acceptance.test.js`: E2E toàn hệ thống (tạo tem, in A7, trùng mã, admin, kiểm kê, retention, mobile overflow, probe `NODE_ENV=production`).
  - `tests/deployment-config.test.js`, `tests/deployment-pipeline.test.js`, `tests/vps-inventory.test.js`: Kiểm tra đồng bộ cấu hình port `3001`, pipeline deploy/rollback với systemd/curl giả lập và WAL SQLite thật, tính read-only/ẩn secret của `vps-inventory.sh`.
