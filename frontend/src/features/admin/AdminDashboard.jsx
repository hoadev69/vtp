import React, { useState } from 'react';
import OrderManagementPage from './OrderManagementPage.jsx';
import AccountManagement from './AccountManagement.jsx';
import AddressManagement from './AddressManagement.jsx';
import FormFieldManagement from './FormFieldManagement.jsx';
import IpManagement from './IpManagement.jsx';
import { AppIcon } from '../../shared/components/Icons.jsx';

export default function AdminDashboard({ onSessionExpired, user }) {
    const [section, setSection] = useState('overview');
    const sections = [
        ['overview', 'Tổng quan', 'overview'],
        ['accounts', 'Tài khoản', 'accounts'],
        ['addresses', 'Địa chỉ', 'addresses'],
        ['fields', 'Trường nhập', 'fields'],
        ['ips', 'IP truy cập', 'ips'],
    ];

    return (
        <div className="admin-dashboard-shell">
            <nav className="admin-management-nav" aria-label="Chức năng quản trị">
                {sections.map(([id, label, icon]) => (
                    <button
                        aria-current={section === id ? 'page' : undefined}
                        className={section === id ? 'is-active' : ''}
                        key={id}
                        onClick={() => setSection(id)}
                        type="button"
                    >
                        <AppIcon name={icon} size={15} />
                        <span>{label}</span>
                    </button>
                ))}
            </nav>
            {section === 'overview' && <OrderManagementPage onSessionExpired={onSessionExpired} />}
            {section === 'accounts' && <AccountManagement currentUser={user} onSessionExpired={onSessionExpired} />}
            {section === 'addresses' && <AddressManagement onSessionExpired={onSessionExpired} />}
            {section === 'fields' && <FormFieldManagement onSessionExpired={onSessionExpired} />}
            {section === 'ips' && <IpManagement onSessionExpired={onSessionExpired} />}
        </div>
    );
}