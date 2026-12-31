import React, { useEffect, useState } from 'react';
import { AppIcon, HoaSpaceLogo, VtpLogo } from './Icons.jsx';

const ADMIN_SECTIONS = [
    { id: 'overview', label: 'Tổng quan', icon: 'overview', href: '/admin?section=overview' },
    { id: 'accounts', label: 'Tài khoản', icon: 'accounts', href: '/admin?section=accounts' },
    { id: 'addresses', label: 'Địa chỉ', icon: 'addresses', href: '/admin?section=addresses' },
    { id: 'fields', label: 'Trường nhập', icon: 'fields', href: '/admin?section=fields' },
    { id: 'ips', label: 'IP truy cập', icon: 'ips', href: '/admin?section=ips' },
];

function getActiveAdminSection(search) {
    const params = new URLSearchParams(search || '');
    const value = params.get('section') || 'overview';
    return ADMIN_SECTIONS.some(item => item.id === value) ? value : 'overview';
}

export default function HoaSpaceSidebar({
    theme,
    onThemeToggle,
    canInstall,
    onInstall,
    authUser,
    authStatus,
    currentPath,
    currentSearch,
    onLogout,
    isLoggingOut,
    logoutError,
}) {
    const normalizedPath = currentPath.replace(/\/+$/, '') || '/';
    const isFakeImasage = normalizedPath === '/fake-imasage' || normalizedPath.startsWith('/fake-imasage/');
    const isVtpRoute = !isFakeImasage;
    const isAdminRoute = normalizedPath === '/admin';
    const isAdminUser = authUser?.role === 'admin';
    const activeAdminSection = getActiveAdminSection(currentSearch);

    const [vtpExpanded, setVtpExpanded] = useState(true);
    const [adminExpanded, setAdminExpanded] = useState(isAdminRoute || isAdminUser);
    const [drawerOpen, setDrawerOpen] = useState(false);

    useEffect(() => {
        if (isVtpRoute) setVtpExpanded(true);
        if (isAdminRoute || isAdminUser) setAdminExpanded(true);
    }, [isVtpRoute, isAdminRoute, isAdminUser]);

    useEffect(() => {
        setDrawerOpen(false);
    }, [normalizedPath, currentSearch]);

    useEffect(() => {
        if (!drawerOpen) return;
        const onKeyDown = event => {
            if (event.key === 'Escape') setDrawerOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [drawerOpen]);

    const showAdminLink = isAdminUser || isAdminRoute;

    const sidebarTree = (
        <div className="hs-sidebar__inner">
            <div className="hs-sidebar__header">
                <a className="hs-sidebar__brand" href="/" aria-label="HOA SPACE Trang chủ">
                    <HoaSpaceLogo />
                </a>
                <button
                    className="hs-sidebar__close"
                    type="button"
                    aria-label="Đóng menu HOA SPACE"
                    onClick={() => setDrawerOpen(false)}
                >
                    <AppIcon name="x" size={18} />
                </button>
            </div>

            <nav className="hs-sidebar__nav" aria-label="HOA SPACE Applications">
                <p className="hs-nav__section-label">APPLICATIONS</p>

                <ul className="hs-nav__list">
                    {/* Level 1: VTP Application */}
                    <li className="hs-nav__item">
                        <div className={`hs-nav__app-row${isVtpRoute ? ' is-current-app' : ''}`}>
                            <button
                                className="hs-nav__app-toggle"
                                type="button"
                                aria-expanded={vtpExpanded}
                                aria-controls="hs-vtp-children"
                                onClick={() => setVtpExpanded(value => !value)}
                            >
                                <span className={`hs-nav__chevron${vtpExpanded ? ' is-expanded' : ''}`} aria-hidden="true">
                                    <AppIcon name="chevronRight" size={14} />
                                </span>
                                <VtpLogo compact />
                                <span className="hs-nav__app-badge">Host</span>
                            </button>
                        </div>

                        {vtpExpanded && (
                            <ul className="hs-nav__sublist app-navigation__links" id="hs-vtp-children">
                                <li>
                                    <a
                                        href="/"
                                        className={`hs-nav__link${normalizedPath === '/' || normalizedPath === '/ketqua.html' ? ' is-active' : ''}`}
                                        aria-current={normalizedPath === '/' || normalizedPath === '/ketqua.html' ? 'page' : undefined}
                                    >
                                        <AppIcon name="home" size={15} />
                                        <span>Trang chủ</span>
                                    </a>
                                </li>
                                <li>
                                    <a
                                        href="/kiemke"
                                        className={`hs-nav__link${normalizedPath === '/kiemke' ? ' is-active' : ''}`}
                                        aria-current={normalizedPath === '/kiemke' ? 'page' : undefined}
                                    >
                                        <AppIcon name="inventory" size={15} />
                                        <span>Kiểm kê</span>
                                    </a>
                                </li>
                                {showAdminLink && (
                                    <li className="hs-nav__admin-group">
                                        <div className="hs-nav__admin-row">
                                            <a
                                                href="/admin"
                                                className={`hs-nav__link hs-nav__link--admin${isAdminRoute ? ' is-active' : ''}`}
                                                aria-current={isAdminRoute ? 'page' : undefined}
                                            >
                                                <AppIcon name="admin" size={15} />
                                                <span>Quản trị</span>
                                            </a>
                                            <button
                                                className="hs-nav__subtoggle"
                                                type="button"
                                                aria-label={adminExpanded ? 'Thu gọn mục Quản trị' : 'Mở rộng mục Quản trị'}
                                                aria-expanded={adminExpanded}
                                                aria-controls="hs-vtp-admin-children"
                                                onClick={() => setAdminExpanded(value => !value)}
                                            >
                                                <span className={`hs-nav__chevron${adminExpanded ? ' is-expanded' : ''}`} aria-hidden="true">
                                                    <AppIcon name="chevronRight" size={13} />
                                                </span>
                                            </button>
                                        </div>

                                        {adminExpanded && (
                                            <ul className="hs-nav__sublist hs-nav__sublist--nested" id="hs-vtp-admin-children">
                                                {ADMIN_SECTIONS.map(section => {
                                                    const isActiveSection = isAdminRoute && activeAdminSection === section.id;
                                                    return (
                                                        <li key={section.id}>
                                                            <a
                                                                href={section.href}
                                                                className={`hs-nav__link hs-nav__link--nested${isActiveSection ? ' is-active' : ''}`}
                                                                aria-current={isActiveSection ? 'page' : undefined}
                                                            >
                                                                <AppIcon name={section.icon} size={14} />
                                                                <span>{section.label}</span>
                                                            </a>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        )}
                                    </li>
                                )}
                            </ul>
                        )}
                    </li>

                    {/* Level 1: fake-imasage Independent Application */}
                    <li className="hs-nav__item hs-nav__item--independent">
                        <a
                            href="/fake-imasage"
                            className={`hs-nav__app-link${isFakeImasage ? ' is-active' : ''}`}
                            aria-current={isFakeImasage ? 'page' : undefined}
                        >
                            <span className="hs-app-icon hs-app-icon--messages" aria-hidden="true">
                                <AppIcon name="messageSquare" size={15} />
                            </span>
                            <span className="hs-nav__app-name">fake-imasage</span>
                        </a>
                    </li>
                </ul>
            </nav>

            <div className="hs-sidebar__footer">
                {!authUser ? (
                    <span className="hs-session" role={authStatus === 'error' ? 'alert' : 'status'}>
                        <span className={`hs-session__dot${authStatus === 'error' ? ' is-error' : ''}`} aria-hidden="true" />
                        <span>
                            {authStatus === 'checking'
                                ? 'Đang kiểm tra...'
                                : authStatus === 'error' ? 'Lỗi phiên' : 'Khách'}
                        </span>
                    </span>
                ) : (
                    <div className="hs-account" aria-busy={isLoggingOut}>
                        <div className="hs-account__info">
                            <span className="hs-account__role">{authUser.role === 'admin' ? 'Admin' : 'Operator'}</span>
                            <span className="hs-account__name" title={authUser.username}>{authUser.username}</span>
                        </div>
                        <button
                            className="hs-icon-btn"
                            disabled={isLoggingOut}
                            onClick={onLogout}
                            title="Đăng xuất"
                            aria-label="Đăng xuất"
                            type="button"
                        >
                            <AppIcon name="logout" size={15} />
                        </button>
                        {logoutError && <span className="hs-logout-error" role="alert">{logoutError}</span>}
                    </div>
                )}

                <div className="hs-utility">
                    {canInstall && (
                        <button
                            className="hs-utility-btn"
                            type="button"
                            onClick={onInstall}
                            aria-label="Cài đặt VTP"
                            title="Cài đặt VTP"
                        >
                            <AppIcon name="download" size={15} />
                            <span>Cài đặt</span>
                        </button>
                    )}
                    <button
                        className="hs-icon-btn"
                        type="button"
                        onClick={onThemeToggle}
                        aria-label={theme === 'dark' ? 'Bật giao diện sáng' : 'Bật giao diện tối'}
                        title={theme === 'dark' ? 'Bật giao diện sáng' : 'Bật giao diện tối'}
                        aria-pressed={theme === 'dark'}
                    >
                        <AppIcon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
                    </button>
                </div>
            </div>
        </div>
    );

    return (
        <>
            {/* Desktop Sticky Vertical Sidebar */}
            <aside className="hs-sidebar hs-sidebar--desktop" aria-label="Điều hướng HOA SPACE">
                {sidebarTree}
            </aside>

            {/* Mobile Top Header & Drawer Trigger */}
            <header className="hs-mobile-header">
                <button
                    className="hs-mobile-header__menu"
                    type="button"
                    aria-label="Mở menu HOA SPACE"
                    aria-expanded={drawerOpen}
                    onClick={() => setDrawerOpen(true)}
                >
                    <AppIcon name="menu" size={19} />
                </button>
                <a className="hs-mobile-header__brand" href="/" aria-label="HOA SPACE">
                    <HoaSpaceLogo />
                </a>
                <div className="hs-mobile-header__right">
                    <span className="hs-mobile-header__app-label">
                        {isFakeImasage ? 'fake-imasage' : 'VTP'}
                    </span>
                    {authUser && (
                        <button
                            className="hs-icon-btn"
                            disabled={isLoggingOut}
                            onClick={onLogout}
                            title="Đăng xuất"
                            aria-label="Đăng xuất"
                            type="button"
                        >
                            <AppIcon name="logout" size={15} />
                        </button>
                    )}
                </div>
            </header>

            {/* Mobile Slide-Over Drawer (Single Navigation System on Mobile) */}
            {drawerOpen && (
                <div className="hs-drawer-overlay" onClick={() => setDrawerOpen(false)}>
                    <aside
                        className="hs-sidebar hs-sidebar--drawer"
                        aria-label="Menu ứng dụng HOA SPACE"
                        role="dialog"
                        aria-modal="true"
                        onClick={event => event.stopPropagation()}
                    >
                        {sidebarTree}
                    </aside>
                </div>
            )}
        </>
    );
}
