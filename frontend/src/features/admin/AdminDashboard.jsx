import React, { useEffect, useState } from 'react';
import OrderManagementPage from './OrderManagementPage.jsx';
import AccountManagement from './AccountManagement.jsx';
import AddressManagement from './AddressManagement.jsx';
import FormFieldManagement from './FormFieldManagement.jsx';
import IpManagement from './IpManagement.jsx';

const VALID_SECTIONS = ['overview', 'accounts', 'addresses', 'fields', 'ips'];

function readSectionFromSearch(search) {
    const value = new URLSearchParams(search || '').get('section') || 'overview';
    return VALID_SECTIONS.includes(value) ? value : 'overview';
}

export default function AdminDashboard({ onSessionExpired, search = '', user }) {
    const [section, setSection] = useState(() => readSectionFromSearch(search));

    useEffect(() => {
        setSection(readSectionFromSearch(search));
    }, [search]);

    return (
        <div className="admin-dashboard-shell">
            {section === 'overview' && <OrderManagementPage onSessionExpired={onSessionExpired} />}
            {section === 'accounts' && <AccountManagement currentUser={user} onSessionExpired={onSessionExpired} />}
            {section === 'addresses' && <AddressManagement onSessionExpired={onSessionExpired} />}
            {section === 'fields' && <FormFieldManagement onSessionExpired={onSessionExpired} />}
            {section === 'ips' && <IpManagement onSessionExpired={onSessionExpired} />}
        </div>
    );
}
