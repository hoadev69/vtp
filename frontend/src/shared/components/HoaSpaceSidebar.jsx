import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppIcon, HoaSpaceLogo, VtpLogo } from './Icons.jsx';

const ADMIN_SECTIONS = [
    { id: 'overview', label: 'Tổng quan', icon: 'overview', href: '/admin?section=overview' },
    { id: 'accounts', label: 'Tài khoản', icon: 'accounts', href: '/admin?section=accounts' },
    { id: 'addresses', label: 'Địa chỉ', icon: 'addresses', href: '/admin?section=addresses' },
    { id: 'fields', label: 'Trường nhập', icon: 'fields', href: '/admin?section=fields' },
    { id: 'ips', label: 'IP truy cập', icon: 'ips', href: '/admin?section=ips' },
];

const COLLAPSE_STORAGE_KEY = 'hs-sidebar-collapsed';
const DRAWER_EXIT_MS = 160;
const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getActiveAdminSection(search) {
    const params = new URLSearchParams(search || '');
    const value = params.get('section') || 'overview';
    return ADMIN_SECTIONS.some(item => item.id === value) ? value : 'overview';
}

function getInitialCollapsed() {
    try {
        return localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

function prefersReducedMotion() {
    return typeof window !== 'undefined'
        && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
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

    const [sidebarCollapsed, setSidebarCollapsed] = useState(getInitialCollapsed);
    const [hoverExpanded, setHoverExpanded] = useState(false);
    const [vtpExpanded, setVtpExpanded] = useState(isVtpRoute);
    const [adminExpanded, setAdminExpanded] = useState(isAdminRoute);
    const [drawerState, setDrawerState] = useState('closed'); // 'closed' | 'open' | 'closing'

    const menuButtonRef = useRef(null);
    const drawerCloseRef = useRef(null);
    const drawerRef = useRef(null);
    const closeTimerRef = useRef(null);
    const hoverTimerRef = useRef(null);
    const suppressHoverRef = useRef(false);
    const restoreFocusRef = useRef(false);
    const touchStartRef = useRef(null);

    const toggleSidebarCollapsed = useCallback(() => {
        if (hoverTimerRef.current) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
        }
        setSidebarCollapsed(prev => {
            const next = !prev;
            suppressHoverRef.current = next;
            setHoverExpanded(false);
            return next;
        });
    }, []);

    const handleSidebarMouseEnter = useCallback(() => {
        if (hoverTimerRef.current) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
        }
        if (!sidebarCollapsed || suppressHoverRef.current) return;
        hoverTimerRef.current = setTimeout(() => {
            hoverTimerRef.current = null;
            setHoverExpanded(true);
        }, 70);
    }, [sidebarCollapsed]);

    const handleSidebarMouseLeave = useCallback(() => {
        if (hoverTimerRef.current) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
        }
        suppressHoverRef.current = false;
        if (!hoverExpanded) return;
        hoverTimerRef.current = setTimeout(() => {
            hoverTimerRef.current = null;
            setHoverExpanded(false);
        }, 120);
    }, [hoverExpanded]);

    const openDrawer = useCallback(() => {
        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        restoreFocusRef.current = true;
        setDrawerState('open');
    }, []);

    const closeDrawer = useCallback((shouldRestoreFocus = true) => {
        if (drawerState === 'closed' || drawerState === 'closing') return;
        restoreFocusRef.current = shouldRestoreFocus;
        if (prefersReducedMotion()) {
            setDrawerState('closed');
            if (shouldRestoreFocus) menuButtonRef.current?.focus();
            return;
        }
        setDrawerState('closing');
        closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null;
            setDrawerState('closed');
            if (shouldRestoreFocus) menuButtonRef.current?.focus();
        }, DRAWER_EXIT_MS);
    }, [drawerState]);

    useEffect(() => () => {
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    }, []);

    useEffect(() => {
        try {
            localStorage.setItem(COLLAPSE_STORAGE_KEY, sidebarCollapsed ? '1' : '0');
        } catch {
            // Ignore storage failures.
        }
    }, [sidebarCollapsed]);

    // Global keyboard shortcut: Ctrl+B / Cmd+B toggles desktop sidebar rail
    useEffect(() => {
        const onKeyDown = event => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
            if (event.key.toLowerCase() !== 'b') return;
            const target = event.target;
            if (target instanceof HTMLElement
                && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) {
                return;
            }
            if (window.innerWidth <= 760) return;
            event.preventDefault();
            toggleSidebarCollapsed();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [toggleSidebarCollapsed]);

    useEffect(() => {
        setVtpExpanded(isVtpRoute);
    }, [isVtpRoute]);

    useEffect(() => {
        setAdminExpanded(isAdminRoute);
    }, [isAdminRoute]);

    // Close mobile drawer immediately on route changes without stealing focus
    useEffect(() => {
        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        restoreFocusRef.current = false;
        setDrawerState('closed');
    }, [normalizedPath, currentSearch]);

    // Mobile drawer scroll lock, initial focus, Escape handler & Tab focus trap
    useEffect(() => {
        if (drawerState !== 'open') return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const focusTimer = requestAnimationFrame(() => {
            drawerCloseRef.current?.focus();
        });

        const onKeyDown = event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeDrawer(true);
                return;
            }
            if (event.key !== 'Tab' || !drawerRef.current) return;
            const focusable = Array.from(drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR));
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown);
        return () => {
            cancelAnimationFrame(focusTimer);
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [drawerState, closeDrawer]);

    function handleDrawerTouchStart(event) {
        const touch = event.touches[0];
        if (!touch) return;
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }

    function handleDrawerTouchEnd(event) {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        const touch = event.changedTouches[0];
        if (!start || !touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (dx < -56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            closeDrawer(true);
        }
    }

    const showAdminLink = isAdminUser || isAdminRoute;

    function renderSidebarTree(isDrawer) {
        const isCollapsed = !isDrawer && sidebarCollapsed && !hoverExpanded;
        const vtpListId = isDrawer ? 'hs-vtp-children-drawer' : 'hs-vtp-children';
        const adminListId = isDrawer ? 'hs-vtp-admin-children-drawer' : 'hs-vtp-admin-children';

        return (
            <div className="hs-sidebar__inner">
                <div
                    className="hs-sidebar__header"
                    onMouseEnter={!isDrawer ? handleSidebarMouseEnter : undefined}
                >
                    <a
                        className="hs-sidebar__brand"
                        href="/"
                        aria-label="HOA SPACE Trang chủ"
                        title={isCollapsed ? 'HOA SPACE' : undefined}
                    >
                        <HoaSpaceLogo />
                    </a>
                    {isDrawer && (
                        <button
                            ref={drawerCloseRef}
                            className="hs-sidebar__close"
                            type="button"
                            aria-label="Đóng menu HOA SPACE"
                            onClick={() => closeDrawer(true)}
                        >
                            <AppIcon name="x" size={18} />
                        </button>
                    )}
                </div>

                <nav
                    className="hs-sidebar__nav"
                    aria-label="HOA SPACE Applications"
                    onMouseEnter={!isDrawer ? handleSidebarMouseEnter : undefined}
                >
                    <p className="hs-nav__section-label">APPLICATIONS</p>

                    <ul className="hs-nav__list">
                        {/* Level 1: VTP Application */}
                        <li className="hs-nav__item">
                            <div className={`hs-nav__app-row${isVtpRoute ? ' is-current-app' : ''}`}>
                                <a
                                    href="/"
                                    className={`hs-nav__app-link hs-nav__app-link--vtp${isVtpRoute ? ' is-active' : ''}`}
                                    title={isCollapsed ? 'VTP' : undefined}
                                >
                                    <VtpLogo compact />
                                </a>
                                {!isCollapsed && (
                                    <button
                                        className="hs-nav__app-toggle hs-nav__subtoggle"
                                        type="button"
                                        aria-label={vtpExpanded ? 'Thu gọn mục VTP' : 'Mở rộng mục VTP'}
                                        aria-expanded={vtpExpanded}
                                        aria-controls={vtpListId}
                                        onClick={() => setVtpExpanded(value => !value)}
                                    >
                                        <span className={`hs-nav__chevron${vtpExpanded ? ' is-expanded' : ''}`} aria-hidden="true">
                                            <AppIcon name="chevronRight" size={14} />
                                        </span>
                                    </button>
                                )}
                            </div>

                            {!isCollapsed && vtpExpanded && (
                                <ul className="hs-nav__sublist app-navigation__links" id={vtpListId}>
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
                                                    onClick={() => setAdminExpanded(value => (isAdminRoute ? !value : true))}
                                                >
                                                    <AppIcon name="admin" size={15} />
                                                    <span>Quản trị</span>
                                                </a>
                                                <button
                                                    className="hs-nav__subtoggle"
                                                    type="button"
                                                    aria-label={adminExpanded ? 'Thu gọn mục Quản trị' : 'Mở rộng mục Quản trị'}
                                                    aria-expanded={adminExpanded}
                                                    aria-controls={adminListId}
                                                    onClick={() => setAdminExpanded(value => !value)}
                                                >
                                                    <span className={`hs-nav__chevron${adminExpanded ? ' is-expanded' : ''}`} aria-hidden="true">
                                                        <AppIcon name="chevronRight" size={13} />
                                                    </span>
                                                </button>
                                            </div>

                                            {adminExpanded && (
                                                <ul className="hs-nav__sublist hs-nav__sublist--nested" id={adminListId}>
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

                        {/* Level 1: Tin nhắn (fake-imasage) Independent Application */}
                        <li className="hs-nav__item hs-nav__item--independent">
                            <a
                                href="/fake-imasage"
                                className={`hs-nav__app-link${isFakeImasage ? ' is-active' : ''}`}
                                aria-current={isFakeImasage ? 'page' : undefined}
                                title={isCollapsed ? 'Tin nhắn' : undefined}
                            >
                                <span className="hs-app-icon hs-app-icon--messages" aria-hidden="true">
                                    <AppIcon name="messageSquare" size={15} />
                                </span>
                                <span className="hs-nav__app-name">Tin nhắn</span>
                            </a>
                        </li>
                    </ul>
                </nav>

                <div className="hs-sidebar__footer">
                    {!isCollapsed && (
                        !authUser ? (
                            <span
                                className="hs-session"
                                role={authStatus === 'error' ? 'alert' : 'status'}
                            >
                                <span className={`hs-session__dot${authStatus === 'error' ? ' is-error' : ''}`} aria-hidden="true" />
                                <span className="hs-session__label">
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
                        )
                    )}

                    <div className="hs-utility">
                        {!isDrawer && (
                            <button
                                className="hs-icon-btn hs-sidebar__collapse"
                                type="button"
                                aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                                title={sidebarCollapsed ? 'Mở rộng thanh bên (Ctrl+B)' : 'Thu gọn thanh bên (Ctrl+B)'}
                                aria-pressed={sidebarCollapsed}
                                onClick={toggleSidebarCollapsed}
                            >
                                <AppIcon name={sidebarCollapsed ? 'panelLeftOpen' : 'panelLeftClose'} size={15} />
                            </button>
                        )}
                        {!isCollapsed && (
                            <div className="hs-utility__right">
                                {canInstall && (
                                    <button
                                        className="hs-utility-btn"
                                        type="button"
                                        onClick={onInstall}
                                        aria-label="Cài đặt Hoa Space"
                                        title="Cài đặt Hoa Space"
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
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <>
            {/* Desktop Sticky Vertical Sidebar */}
            <aside
                className={`hs-sidebar hs-sidebar--desktop${sidebarCollapsed ? ' hs-sidebar--collapsed' : ''}${sidebarCollapsed && hoverExpanded ? ' hs-sidebar--hover-expanded' : ''}`}
                aria-label="Điều hướng HOA SPACE"
                onMouseLeave={handleSidebarMouseLeave}
            >
                {renderSidebarTree(false)}
            </aside>

            {/* Mobile Top Header & Drawer Trigger */}
            <header className="hs-mobile-header">
                <button
                    ref={menuButtonRef}
                    className="hs-mobile-header__menu"
                    type="button"
                    aria-label="Mở menu HOA SPACE"
                    aria-expanded={drawerState === 'open'}
                    onClick={openDrawer}
                >
                    <AppIcon name="menu" size={19} />
                </button>
                <a className="hs-mobile-header__brand" href="/" aria-label="HOA SPACE">
                    <HoaSpaceLogo />
                </a>
                <div className="hs-mobile-header__right">
                    {isFakeImasage ? (
                        <span className="hs-mobile-header__app-pill">
                            <span className="hs-app-icon hs-app-icon--messages hs-app-icon--sm" aria-hidden="true">
                                <AppIcon name="messageSquare" size={12} />
                            </span>
                            <span>Tin nhắn</span>
                        </span>
                    ) : (
                        <span className="hs-mobile-header__app-pill">
                            <VtpLogo compact className="hs-mobile-header__vtp-logo" />
                        </span>
                    )}
                </div>
            </header>

            {/* Mobile Slide-Over Drawer (Single Navigation System on Mobile) */}
            {drawerState !== 'closed' && (
                <div
                    className={`hs-drawer-overlay${drawerState === 'closing' ? ' is-closing' : ''}`}
                    onClick={() => closeDrawer(true)}
                >
                    <aside
                        ref={drawerRef}
                        className={`hs-sidebar hs-sidebar--drawer${drawerState === 'closing' ? ' is-closing' : ''}`}
                        aria-label="Menu ứng dụng HOA SPACE"
                        role="dialog"
                        aria-modal="true"
                        onClick={event => event.stopPropagation()}
                        onTouchStart={handleDrawerTouchStart}
                        onTouchEnd={handleDrawerTouchEnd}
                    >
                        {renderSidebarTree(true)}
                    </aside>
                </div>
            )}
        </>
    );
}
