import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../shared/api/client.js';
import AdminDialog from '../../shared/components/AdminDialog.jsx';
import ConfirmationDialog from '../../shared/components/ConfirmationDialog.jsx';
import { AppIcon } from '../../shared/components/Icons.jsx';
import InputControl from '../../shared/components/InputControl.jsx';
import { useAppNavigation } from '../../shared/NavigationContext.jsx';
import { getAdminErrorMessage, handleAdminAuthorizationError } from './adminManagementUtils.js';
import OrderDetailDialog from './OrderDetailDialog.jsx';

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

export default function IpManagement({ initialBlockedOnly = false, onSessionExpired }) {
    const navigate = useAppNavigation();
    const [ips, setIps] = useState(null);
    const [selectedIp, setSelectedIp] = useState(null);
    const [labelDraft, setLabelDraft] = useState('');
    const [pendingAction, setPendingAction] = useState(null);
    const [ordersIp, setOrdersIp] = useState(null);
    const [ordersPage, setOrdersPage] = useState(1);
    const [ordersResult, setOrdersResult] = useState(null);
    const [ordersLoading, setOrdersLoading] = useState(false);
    const [ordersError, setOrdersError] = useState('');
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [search, setSearch] = useState('');
    const [blockedOnly, setBlockedOnly] = useState(initialBlockedOnly);
    const [loading, setLoading] = useState(true);
    const [busyIp, setBusyIp] = useState('');
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [reload, setReload] = useState(0);

    useEffect(() => {
        setBlockedOnly(initialBlockedOnly);
    }, [initialBlockedOnly]);

    useEffect(() => {
        let current = true;
        setLoading(true);
        setError('');
        apiRequest('/api/admin/ips')
            .then(result => {
                if (!current) return;
                setIps(result);
            })
            .catch(requestError => {
                if (!current) return;
                setIps(null);
                if (!handleAdminAuthorizationError(requestError, onSessionExpired)) setError(getAdminErrorMessage(requestError, 'Không thể tải danh sách IP.'));
            })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [reload, onSessionExpired]);

    useEffect(() => {
        if (!ordersIp) return undefined;
        let current = true;
        setOrdersLoading(true);
        setOrdersError('');
        const limit = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches ? '10' : '20';
        const query = new URLSearchParams({ page: String(ordersPage), limit, search: ordersIp.ip });
        apiRequest(`/api/admin/history?${query}`)
            .then(result => {
                if (!current) return;
                setOrdersResult(result);
            })
            .catch(requestError => {
                if (!current) return;
                setOrdersResult(null);
                if (!handleAdminAuthorizationError(requestError, onSessionExpired)) setOrdersError(getAdminErrorMessage(requestError, 'Không thể tải danh sách đơn theo IP.'));
            })
            .finally(() => { if (current) setOrdersLoading(false); });
        return () => { current = false; };
    }, [ordersIp, ordersPage, onSessionExpired]);

    function printSelectedOrder(order) {
        setSelectedOrder(null);
        if (order.short_token) {
            navigate(`/ketqua.html?${order.short_token}`);
            return;
        }
        const query = new URLSearchParams({
            barcode: order.barcode,
            chonHuyen: order.district,
            chonXa: order.commune,
            chonThon: order.village,
            createdAt: order.created_at || '',
        });
        Object.entries(order.fields || {}).forEach(([key, value]) => query.set(key, value));
        navigate(`/ketqua.html?${query}`);
    }

    function openIpModal(entry) {
        if (entry.ip === 'unknown') return;
        setError('');
        setSelectedIp(entry);
        setLabelDraft(entry.label || '');
    }

    async function saveIp(entry, blocked = Boolean(entry.blocked), labelOverride = entry.label || '') {
        setError('');
        setMessage('');
        setBusyIp(entry.ip);
        try {
            await apiRequest('/api/admin/ips', { method: 'PUT', body: { ip: entry.ip, label: labelOverride, blocked } });
            setMessage(blocked !== Boolean(entry.blocked) ? (blocked ? 'Đã chặn IP.' : 'Đã bỏ chặn IP.') : 'Đã lưu nhãn IP.');
            setReload(value => value + 1);
            return true;
        } catch (requestError) {
            if (!handleAdminAuthorizationError(requestError, onSessionExpired)) setError(getAdminErrorMessage(requestError, 'Không thể cập nhật IP.'));
            return false;
        } finally {
            setBusyIp('');
        }
    }

    async function saveSelectedLabel(event) {
        event.preventDefault();
        if (!selectedIp) return;
        const ok = await saveIp(selectedIp, Boolean(selectedIp.blocked), labelDraft);
        if (ok) setSelectedIp(null);
    }

    async function confirmPendingAction() {
        if (!pendingAction) return;
        const { entry, blocked } = pendingAction;
        setPendingAction(null);
        await saveIp(entry, blocked, entry.label || '');
    }

    const visibleIps = (ips || []).filter(entry => (
        (!blockedOnly || Boolean(entry.blocked))
        && `${entry.ip} ${entry.label || ''}`.toLowerCase().includes(search.trim().toLowerCase())
    ));

    return (
        <section className="admin-management" aria-labelledby="ip-management-title">
            <header className="admin-management__heading">
                <div><p className="admin-eyebrow">QUẢN TRỊ</p><h1 id="ip-management-title">IP truy cập</h1></div>
            </header>
            <div className="admin-management-filters">
                <label>Tìm IP hoặc nhãn<InputControl clearLabel="tìm IP hoặc nhãn" clearable onChange={event => setSearch(event.target.value)} onClear={() => setSearch('')} value={search} /></label>
                <label className="admin-toggle"><input checked={blockedOnly} onChange={event => setBlockedOnly(event.target.checked)} type="checkbox" />Chỉ hiện IP đang chặn</label>
            </div>
            {error && !selectedIp && <p className="admin-message admin-message--error" role="alert">{error}</p>}
            {message && <p className="admin-message admin-message--success" role="status">{message}</p>}
            {loading ? <p className="admin-list-state" role="status">Đang tải IP...</p>
                : visibleIps.length === 0 ? <p className="admin-list-state">{search ? 'Không tìm thấy IP phù hợp.' : 'Chưa có IP tạo mã.'}</p>
                    : <div className="admin-table-scroll"><table className="admin-management-table admin-ip-table">
                        <thead><tr><th>Địa chỉ IP</th><th>Hoạt động</th><th>Trạng thái</th></tr></thead>
                        <tbody>{visibleIps.map(entry => {
                            const unknown = entry.ip === 'unknown';
                            return <tr
                                className={unknown ? '' : 'admin-account-row--clickable'}
                                key={entry.ip}
                                onClick={unknown ? undefined : () => openIpModal(entry)}
                            >
                                <td data-label="Địa chỉ IP">
                                    <div className="admin-ip-meta">
                                        <strong className="admin-ip-code">{unknown ? 'Chưa ghi nhận IP' : entry.ip}</strong>
                                        {entry.label && <span className="admin-ip-label-display">{entry.label}</span>}
                                    </div>
                                </td>
                                <td data-label="Hoạt động">
                                    <div className="admin-ip-activity">
                                        {unknown ? (
                                            <span>{Number(entry.code_count || 0).toLocaleString('vi-VN')} mã</span>
                                        ) : (
                                            <button
                                                className="admin-account-order-count"
                                                onClick={event => {
                                                    event.stopPropagation();
                                                    setOrdersIp(entry);
                                                    setOrdersPage(1);
                                                    setOrdersResult(null);
                                                    setOrdersError('');
                                                }}
                                                type="button"
                                            >
                                                <strong>{Number(entry.code_count || 0).toLocaleString('vi-VN')}</strong>
                                                <span>mã</span>
                                            </button>
                                        )}
                                        <small>{formatDate(entry.last_seen)}</small>
                                    </div>
                                </td>
                                <td data-label="Trạng thái"><span className={`admin-address-status ${entry.blocked ? 'is-hidden' : 'is-visible'}`}>{entry.blocked ? 'Đang chặn' : 'Đang cho phép'}</span></td>
                            </tr>;
                        })}</tbody>
                    </table></div>}

            <AdminDialog
                description={selectedIp ? `${Number(selectedIp.code_count || 0).toLocaleString('vi-VN')} mã · ${selectedIp.blocked ? 'Đang chặn' : 'Đang cho phép'}` : ''}
                onClose={() => setSelectedIp(null)}
                open={Boolean(selectedIp)}
                title={selectedIp ? `Quản lý IP · ${selectedIp.ip}` : 'Quản lý IP'}
            >
                {error && selectedIp && <p className="admin-message admin-message--error" role="alert">{error}</p>}
                {selectedIp && (
                    <>
                        <form className="admin-dialog-form" onSubmit={saveSelectedLabel}>
                            <label>
                                Nhãn IP
                                <InputControl
                                    aria-label={`Nhãn IP ${selectedIp.ip}`}
                                    clearLabel={`nhãn IP ${selectedIp.ip}`}
                                    clearable
                                    disabled={busyIp === selectedIp.ip}
                                    maxLength="80"
                                    onChange={event => setLabelDraft(event.target.value)}
                                    onClear={() => setLabelDraft('')}
                                    placeholder="Thêm nhãn..."
                                    value={labelDraft}
                                />
                            </label>
                            <footer className="admin-dialog__actions">
                                <button className="admin-secondary-button" disabled={busyIp === selectedIp.ip} onClick={() => setSelectedIp(null)} type="button">Đóng</button>
                                <button className="admin-primary-button" disabled={busyIp === selectedIp.ip} type="submit">{busyIp === selectedIp.ip ? 'Đang lưu...' : 'Lưu nhãn'}</button>
                            </footer>
                        </form>
                        <div className="admin-ip-modal-actions">
                            <button
                                className={selectedIp.blocked ? 'admin-secondary-button' : 'admin-secondary-button admin-danger-button'}
                                disabled={busyIp === selectedIp.ip}
                                onClick={() => {
                                    const entry = selectedIp;
                                    setSelectedIp(null);
                                    setPendingAction({ entry, blocked: !Boolean(entry.blocked) });
                                }}
                                type="button"
                            >
                                {selectedIp.blocked ? 'Bỏ chặn' : 'Chặn IP'}
                            </button>
                        </div>
                    </>
                )}
            </AdminDialog>

            <AdminDialog
                description={ordersIp ? `${Number(ordersResult?.total ?? ordersIp.code_count ?? 0).toLocaleString('vi-VN')} mã đã tạo${ordersIp.label ? ` · ${ordersIp.label}` : ''}` : ''}
                onClose={() => { setOrdersIp(null); setOrdersResult(null); setOrdersError(''); }}
                open={Boolean(ordersIp)}
                size="large"
                title={ordersIp ? `Đơn hàng · ${ordersIp.ip === 'unknown' ? 'Chưa ghi nhận IP' : ordersIp.ip}` : 'Đơn hàng'}
            >
                {ordersError && <p className="admin-message admin-message--error" role="alert">{ordersError}</p>}
                {ordersLoading ? <p className="admin-list-state" role="status">Đang tải đơn hàng...</p>
                    : !ordersResult?.rows?.length ? <p className="admin-list-state">Chưa có đơn hàng nào từ IP này.</p>
                        : <div className="admin-account-orders">{ordersResult.rows.map(order => {
                            const address = [order.district, order.commune, order.village].filter(Boolean).join(' · ') || '—';
                            return <article className="admin-account-order admin-account-order--clickable" key={order.id} onClick={() => setSelectedOrder(order)}>
                                <div className="admin-account-order__details">
                                    <strong className="admin-order-code">{order.barcode || '—'}</strong>
                                    <span>{address}</span>
                                    <span>{formatDate(order.created_at)}</span>
                                </div>
                                <span aria-hidden="true" className="admin-row-chevron"><AppIcon name="chevronRight" size={16} /></span>
                            </article>;
                        })}</div>}
                {ordersResult?.pages > 1 && <footer className="admin-pagination"><span>Trang {ordersResult.page} / {ordersResult.pages}</span><div>
                    <button className="admin-secondary-button" disabled={ordersLoading || ordersPage <= 1} onClick={() => setOrdersPage(value => Math.max(1, value - 1))} type="button">Trang trước</button>
                    <button className="admin-secondary-button" disabled={ordersLoading || ordersPage >= ordersResult.pages} onClick={() => setOrdersPage(value => value + 1)} type="button">Trang sau</button>
                </div></footer>}
            </AdminDialog>

            <OrderDetailDialog onClose={() => setSelectedOrder(null)} onPrintAgain={printSelectedOrder} order={selectedOrder} />

            <ConfirmationDialog
                cancelLabel="Hủy"
                confirmLabel={pendingAction?.blocked ? 'Chặn IP' : 'Bỏ chặn IP'}
                danger
                description={pendingAction
                    ? `Bạn sắp ${pendingAction.blocked ? 'chặn' : 'bỏ chặn'} địa chỉ IP ${pendingAction.entry.ip}${pendingAction.entry.label ? ` (${pendingAction.entry.label})` : ''}.`
                    : ''}
                onCancel={() => setPendingAction(null)}
                onConfirm={confirmPendingAction}
                open={Boolean(pendingAction)}
                title={pendingAction?.blocked ? 'Xác nhận chặn IP' : 'Xác nhận bỏ chặn IP'}
            />
        </section>
    );
}