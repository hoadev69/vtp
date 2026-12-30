import React from 'react';
import { AppIcon, VtpLogo } from './Icons.jsx';

function ThemeButton({ theme, onToggle, compact = false }) {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    const label = nextTheme === 'dark' ? 'Bật giao diện tối' : 'Bật giao diện sáng';

    return (
        <button
            className={`navigation__theme${compact ? ' navigation__theme--compact' : ''}`}
            type="button"
            onClick={onToggle}
            aria-label={label}
            title={label}
            aria-pressed={theme === 'dark'}
        >
            <AppIcon className="navigation__icon" name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
        </button>
    );
}

function InstallButton({ onInstall, compact = false }) {
    return (
        <button
            className={`navigation__install${compact ? ' navigation__install--compact' : ''}`}
            type="button"
            onClick={onInstall}
            aria-label="Cài đặt VTP"
            title="Cài đặt VTP"
        >
            <AppIcon className="navigation__icon" name="download" size={16} />
            {!compact && <span className="navigation__install-label">Cài đặt</span>}
        </button>
    );
}

function AccountArea({ authUser, authStatus, onLogout, isLoggingOut, logoutError }) {
    if (!authUser) {
        const label = authStatus === 'checking'
            ? 'Đang kiểm tra...'
            : authStatus === 'error' ? 'Lỗi phiên' : 'Khách';

        return (
            <span className="navigation__session" role={authStatus === 'error' ? 'alert' : 'status'}>
                <span className={`navigation__status-dot${authStatus === 'error' ? ' is-error' : ''}`} aria-hidden="true" />
                <span>{label}</span>
            </span>
        );
    }

    return (
        <div className="navigation__account" aria-busy={isLoggingOut}>
            <span className="navigation__identity">
                <span className="navigation__role">{authUser.role === 'admin' ? 'Admin' : 'Operator'}</span>
                <span className="navigation__username" title={authUser.username}>{authUser.username}</span>
            </span>
            <button
                className="navigation__logout"
                disabled={isLoggingOut}
                onClick={onLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                type="button"
            >
                <AppIcon className="navigation__icon" name="logout" size={16} />
                <span className="navigation__logout-label">{isLoggingOut ? 'Đang thoát...' : 'Đăng xuất'}</span>
            </button>
            {logoutError && <span className="navigation__logout-error" role="alert">{logoutError}</span>}
        </div>
    );
}

function NavigationLink({ link, compact }) {
    return (
        <a
            aria-current={link.isActive ? 'page' : undefined}
            aria-label={link.accessibleLabel || link.label}
            className={`app-navigation__link${compact ? ' bottom-navigation__link' : ''}${link.isActive ? ' is-active' : ''}`}
            href={link.href}
            title={link.accessibleLabel || link.label}
        >
            <AppIcon className="navigation__icon" name={link.icon} size={compact ? 18 : 16} />
            <span>{compact ? link.compactLabel : link.label}</span>
        </a>
    );
}

export default function Navigation({
    theme,
    onThemeToggle,
    canInstall,
    onInstall,
    authUser,
    authStatus,
    currentPath,
    onLogout,
    isLoggingOut,
    logoutError,
}) {
    const normalizedPath = currentPath.replace(/\/+$/, '') || '/';
    const links = [
        {
            href: '/', label: 'Trang chủ', compactLabel: 'Trang chủ', icon: 'home',
        },
        {
            href: '/kiemke', label: 'Kiểm kê', compactLabel: 'Kiểm kê', icon: 'inventory',
        },
    ];

    if (authUser?.role === 'admin') {
        links.push({ href: '/admin', label: 'Quản trị', compactLabel: 'Quản trị', icon: 'admin' });
    }

    links.forEach(link => {
        link.isActive = normalizedPath === link.href;
    });

    return (
        <>
            <header className="app-navigation app-navigation--desktop">
                <div className="app-navigation__inner">
                    <div className="app-navigation__left">
                        <a className="app-navigation__brand" href="/" aria-label="VTP Trang chủ">
                            <VtpLogo />
                        </a>
                        <span className="app-navigation__divider" aria-hidden="true">/</span>
                        <nav className="app-navigation__links" aria-label="Điều hướng chính">
                            {links.map(link => <NavigationLink key={link.href} link={link} />)}
                        </nav>
                    </div>
                    <div className="app-navigation__actions">
                        <AccountArea
                            authStatus={authStatus}
                            authUser={authUser}
                            isLoggingOut={isLoggingOut}
                            logoutError={logoutError}
                            onLogout={onLogout}
                        />
                        <span className="app-navigation__action-sep" aria-hidden="true" />
                        <div className="app-navigation__utility">
                            {canInstall && <InstallButton onInstall={onInstall} />}
                            <ThemeButton theme={theme} onToggle={onThemeToggle} />
                        </div>
                    </div>
                </div>
            </header>

            <header className="app-navigation app-navigation--mobile">
                <a className="app-navigation__brand" href="/" aria-label="VTP Trang chủ">
                    <VtpLogo compact />
                </a>
                <AccountArea
                    authStatus={authStatus}
                    authUser={authUser}
                    isLoggingOut={isLoggingOut}
                    logoutError={logoutError}
                    onLogout={onLogout}
                />
            </header>

            <nav className="bottom-navigation" aria-label="Điều hướng ứng dụng">
                {links.map(link => <NavigationLink compact key={link.href} link={link} />)}
                {canInstall && <InstallButton onInstall={onInstall} compact />}
                <ThemeButton theme={theme} onToggle={onThemeToggle} compact />
            </nav>
        </>
    );
}
