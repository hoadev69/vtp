import React, { useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../../shared/api/client.js';
import InputControl from '../../shared/components/InputControl.jsx';
import { useAppNavigation } from '../../shared/NavigationContext.jsx';
import OrderDetailDialog from './OrderDetailDialog.jsx';
import { AppIcon } from '../../shared/components/Icons.jsx';
import { getAdminErrorMessage } from './adminManagementUtils.js';

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

function creatorIdentity(order) {
    return [order.creator_username, order.legacy_username].find(value => typeof value === 'string' && value.trim())
        || (order.ip && order.ip !== 'unknown' ? order.ip : 'Chưa ghi nhận IP');
}

function countGeographyItems(districts) {
    if (!Array.isArray(districts)) return 0;
    return districts.reduce((sum, district) => {
        const communes = Array.isArray(district.communes) ? district.communes : [];
        const villagesCount = communes.reduce(
            (villageSum, commune) => villageSum + (Array.isArray(commune.villages) ? commune.villages.length : 0),
            0,
        );
        return sum + 1 + communes.length + villagesCount;
    }, 0);
}

export default function OrderManagementPage({ initialSearch = '', onSessionExpired }) {
    const navigate = useAppNavigation();
    const trimmedInitial = initialSearch.trim();
    const [searchInput, setSearchInput] = useState(() => trimmedInitial.slice(0, 120));
    const [search, setSearch] = useState(() => trimmedInitial.slice(0, 120));
    const [barcodeLookup, setBarcodeLookup] = useState(() => trimmedInitial.slice(0, 512));
    const [page, setPage] = useState(1);
    const [result, setResult] = useState(null);
    const [ipSummary, setIpSummary] = useState(null);
    const [accountTotal, setAccountTotal] = useState(null);
    const [addressTotal, setAddressTotal] = useState(null);
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [listError, setListError] = useState('');
    const [summaryError, setSummaryError] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [ordersHighlighted, setOrdersHighlighted] = useState(false);
    const [isMobile, setIsMobile] = useState(() => (
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(max-width: 760px)').matches
            : false
    ));

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
        const mq = window.matchMedia('(max-width: 760px)');
        const onChange = event => {
            setIsMobile(event.matches);
            setPage(1);
        };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else mq.addListener(onChange);
        return () => {
            if (mq.removeEventListener) mq.removeEventListener('change', onChange);
            else mq.removeListener(onChange);
        };
    }, []);

    const pageSize = isMobile ? 10 : 20;

    useEffect(() => {
        const next = initialSearch.trim();
        setSearchInput(next.slice(0, 120));
        setSearch(next.slice(0, 120));
        setBarcodeLookup(next.slice(0, 512));
        setPage(1);
        if (next) {
            setTimeout(() => {
                document.getElementById('admin-orders-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
        }
    }, [initialSearch]);

    useEffect(() => {
        let current = true;
        const query = new URLSearchParams({ page: String(page), limit: String(pageSize), search });
        if (barcodeLookup) query.set('barcode', barcodeLookup);
        setIsLoading(true);
        setListError('');
        apiRequest(`/api/admin/history?${query}`)
            .then(data => { if (current) setResult(data); })
            .catch(error => {
                if (!current) return;
                if (error instanceof ApiError && error.status === 401) onSessionExpired('login');
                else if (error instanceof ApiError && error.status === 403) onSessionExpired('forbidden');
                else setListError(getAdminErrorMessage(error, 'Không thể tải lịch sử đơn hàng.'));
                setResult(null);
            })
            .finally(() => { if (current) setIsLoading(false); });
        return () => { current = false; };
    }, [page, pageSize, search, barcodeLookup, onSessionExpired]);

    useEffect(() => {
        let current = true;
        setSummaryError('');
        Promise.allSettled([
            apiRequest('/api/admin/ips'),
            apiRequest('/api/admin/users?page=1'),
            apiRequest('/api/admin/geography'),
        ]).then(([ipResult, userResult, geographyResult]) => {
            if (!current) return;
            const errors = [ipResult, userResult, geographyResult]
                .filter(entry => entry.status === 'rejected')
                .map(entry => entry.reason);
            const unauthorized = errors.find(error => error instanceof ApiError && error.status === 401);
            const forbidden = errors.find(error => error instanceof ApiError && error.status === 403);
            if (unauthorized) {
                onSessionExpired('login');
                return;
            }
            if (forbidden) {
                onSessionExpired('forbidden');
                return;
            }

            let nextError = '';
            if (ipResult.status === 'fulfilled') {
                setIpSummary(ipResult.value);
            } else {
                setIpSummary(null);
                nextError = getAdminErrorMessage(ipResult.reason, 'Không thể tải tổng quan IP.');
            }

            if (userResult.status === 'fulfilled') {
                setAccountTotal(Number(userResult.value?.total ?? 0));
            } else {
                setAccountTotal(null);
                if (!nextError) {
                    nextError = getAdminErrorMessage(userResult.reason, 'Không thể tải tổng quan tài khoản.');
                }
            }

            if (geographyResult.status === 'fulfilled') {
                setAddressTotal(countGeographyItems(geographyResult.value));
            } else {
                setAddressTotal(null);
                if (!nextError) {
                    nextError = getAdminErrorMessage(geographyResult.reason, 'Không thể tải tổng quan địa danh.');
                }
            }

            if (nextError) setSummaryError(nextError);
        });
        return () => { current = false; };
    }, [onSessionExpired]);

    function submitSearch(event) {
        event.preventDefault();
        setPage(1);
        const normalizedSearch = searchInput.trim();
        setSearch(normalizedSearch.slice(0, 120));
        setBarcodeLookup(normalizedSearch.slice(0, 512));
    }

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

    const pages = Math.max(1, result?.pages || 1);
    const rows = result?.rows || [];

    function focusOrdersSection() {
        if (search || searchInput || barcodeLookup) {
            setSearchInput('');
            setSearch('');
            setBarcodeLookup('');
            setPage(1);
            if (window.location.search.includes('search=')) {
                navigate('/admin');
            }
        }
        document.getElementById('admin-orders-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setOrdersHighlighted(true);
        setTimeout(() => document.getElementById('admin-order-search')?.focus({ preventScroll: true }), 180);
        setTimeout(() => setOrdersHighlighted(false), 900);
    }

    return (
        <section className="admin-dashboard" aria-labelledby="admin-dashboard-title">
            <header className="admin-dashboard__topline"><div><p className="admin-eyebrow">THEO DÕI HOẠT ĐỘNG</p><h1 id="admin-dashboard-title">Tổng quan hệ thống</h1></div></header>
            <div className="admin-metrics" aria-label="Thống kê hệ thống">
                <button className="admin-metric admin-metric--interactive" onClick={() => focusOrdersSection()} type="button">
                    <div className="admin-metric__header">
                        <span>Tổng mã đã tạo</span>
                        <span className="admin-metric__icon" aria-hidden="true"><AppIcon name="orders" size={16} /></span>
                    </div>
                    <strong>{result ? Number(result.generatedCodeTotal ?? result.total).toLocaleString('vi-VN') : '—'}</strong>
                </button>
                <button className="admin-metric admin-metric--interactive" onClick={() => navigate('/admin?section=accounts')} type="button">
                    <div className="admin-metric__header">
                        <span>Tài khoản</span>
                        <span className="admin-metric__icon" aria-hidden="true"><AppIcon name="accounts" size={16} /></span>
                    </div>
                    <strong>{accountTotal == null ? '—' : accountTotal.toLocaleString('vi-VN')}</strong>
                </button>
                <button className="admin-metric admin-metric--interactive" onClick={() => navigate('/admin?section=addresses')} type="button">
                    <div className="admin-metric__header">
                        <span>Địa danh</span>
                        <span className="admin-metric__icon" aria-hidden="true"><AppIcon name="addresses" size={16} /></span>
                    </div>
                    <strong>{addressTotal == null ? '—' : addressTotal.toLocaleString('vi-VN')}</strong>
                </button>
                <button className="admin-metric admin-metric--interactive" onClick={() => navigate('/admin?section=ips')} type="button">
                    <div className="admin-metric__header">
                        <span>Địa chỉ IP</span>
                        <span className="admin-metric__icon" aria-hidden="true"><AppIcon name="network" size={16} /></span>
                    </div>
                    <strong>{ipSummary ? ipSummary.length.toLocaleString('vi-VN') : '—'}</strong>
                </button>
            </div>
            {summaryError && <p className="admin-message admin-message--error" role="alert">{summaryError}</p>}
            {result?.barcodeResolution?.status === 'ambiguous' && (
                <p className="admin-message" role="status">
                    Mã {result.barcodeResolution.barcode} có {result.barcodeResolution.count} đơn lịch sử. Chọn đúng dòng đơn cần xem hoặc in lại.
                </p>
            )}
            {result?.barcodeResolution?.status === 'released' && (
                <p className="admin-message" role="status">Mã này đã được giải phóng sau khi hết thời hạn lưu lịch sử.</p>
            )}

            <section className={`admin-orders${ordersHighlighted ? ' admin-orders--highlight' : ''}`} id="admin-orders-section" aria-labelledby="admin-orders-title">
                <div className="admin-orders__heading">
                    <div><p className="admin-eyebrow">ĐƠN HÀNG</p><h2 id="admin-orders-title">Lịch sử tạo tem</h2></div>
                    <form className="admin-search" onSubmit={submitSearch} role="search">
                        <label htmlFor="admin-order-search">Tìm mã, địa chỉ, IP hoặc người tạo</label>
                        <div className="admin-search__controls">
                            <InputControl className="admin-search__input" clearLabel="tìm kiếm đơn hàng" clearable id="admin-order-search" onChange={event => setSearchInput(event.target.value)} onClear={() => setSearchInput('')} placeholder="Nhập nội dung tìm kiếm" type="search" value={searchInput} />
                            <button className="admin-primary-button" type="submit">Tìm kiếm</button>
                        </div>
                    </form>
                </div>

                {listError && <p className="admin-message admin-message--error" role="alert">{listError}</p>}
                {isLoading ? <p className="admin-list-state" role="status">Đang tải lịch sử...</p>
                    : rows.length === 0 ? <p className="admin-list-state">{search ? 'Không tìm thấy đơn phù hợp.' : 'Chưa có lịch sử đơn hàng.'}</p>
                        : <div className="admin-table-scroll"><table className="admin-order-table">
                            <thead><tr><th>Thời gian</th><th>Mã vận đơn</th><th>Người nhận / SĐT</th><th>Địa chỉ</th><th>IP</th><th>Người tạo</th><th aria-label="Chi tiết" /></tr></thead>
                            <tbody>{rows.map(order => {
                                const address = [order.district, order.commune, order.village].filter(Boolean).join(' · ') || '—';
                                return <tr className="admin-order-row--clickable" key={order.id} onClick={() => setSelectedOrder(order)}>
                                    <td data-label="Thời gian">{formatDate(order.created_at)}</td>
                                    <td className="admin-order-code" data-label="Mã vận đơn">{order.barcode || '—'}</td>
                                    <td data-label="Người nhận / SĐT"><span>{order.fields?.nhapTen || '—'}</span><small>{order.fields?.nhapSdt || '—'}</small></td>
                                    <td data-label="Địa chỉ">{address}</td>
                                    <td data-label="IP">{order.ip === 'unknown' ? 'Chưa ghi nhận IP' : order.ip || '—'}</td>
                                    <td data-label="Người tạo">{creatorIdentity(order)}</td>
                                    <td data-label="Chi tiết"><span aria-hidden="true" className="admin-row-chevron"><AppIcon name="chevronRight" size={16} /></span></td>
                                </tr>;
                            })}</tbody>
                        </table></div>}

                <footer className="admin-pagination" aria-label="Phân trang đơn hàng">
                    <span>{result ? `Trang ${result.page} / ${pages} · ${Number(result.total).toLocaleString('vi-VN')} đơn` : ' '}</span>
                    <div>
                        <button className="admin-secondary-button" disabled={isLoading || page <= 1} onClick={() => { setPage(value => Math.max(1, value - 1)); document.getElementById('admin-orders-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} type="button">Trang trước</button>
                        <button className="admin-secondary-button" disabled={isLoading || page >= pages} onClick={() => { setPage(value => Math.min(pages, value + 1)); document.getElementById('admin-orders-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} type="button">Trang sau</button>
                    </div>
                </footer>
            </section>
            <OrderDetailDialog onClose={() => setSelectedOrder(null)} onPrintAgain={printSelectedOrder} order={selectedOrder} />
        </section>
    );
}