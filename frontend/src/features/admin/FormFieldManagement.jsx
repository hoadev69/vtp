import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../shared/api/client.js';
import AdminDialog from '../../shared/components/AdminDialog.jsx';
import InputControl from '../../shared/components/InputControl.jsx';
import { getAdminErrorMessage, handleAdminAuthorizationError } from './adminManagementUtils.js';

export default function FormFieldManagement({ onSessionExpired }) {
    const [fields, setFields] = useState(null);
    const [selectedField, setSelectedField] = useState(null);
    const [draft, setDraft] = useState({ label: '', visible: true, defaultValue: '' });
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    useEffect(() => {
        let current = true;
        setLoading(true);
        setError('');
        apiRequest('/api/admin/form-fields')
            .then(result => {
                if (!current) return;
                setFields(result);
            })
            .catch(requestError => {
                if (!current) return;
                setFields(null);
                if (!handleAdminAuthorizationError(requestError, onSessionExpired)) setError(getAdminErrorMessage(requestError, 'Không thể tải cấu hình trường nhập.'));
            })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [onSessionExpired]);

    function openFieldModal(field) {
        setError('');
        setMessage('');
        setSelectedField(field);
        setDraft({
            label: field.label,
            visible: Boolean(field.visible),
            defaultValue: field.defaultValue ?? '',
        });
    }

    async function saveSelectedField(event) {
        event.preventDefault();
        if (!selectedField) return;
        const field = selectedField;
        setError('');
        setMessage('');
        setSaving(true);
        try {
            await apiRequest(`/api/admin/form-fields/${encodeURIComponent(field.key)}`, {
                method: 'PUT',
                body: { label: draft.label, visible: draft.visible, defaultValue: draft.defaultValue },
            });
            setFields(current => current.map(item => item.key === field.key
                ? { ...item, label: draft.label, visible: draft.visible ? 1 : 0, defaultValue: draft.defaultValue }
                : item));
            setSelectedField(null);
            setMessage('Đã lưu trường nhập.');
        } catch (requestError) {
            if (!handleAdminAuthorizationError(requestError, onSessionExpired)) setError(getAdminErrorMessage(requestError, 'Không thể lưu trường nhập.'));
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="admin-management" aria-labelledby="form-field-management-title">
            <header className="admin-management__heading">
                <div><p className="admin-eyebrow">QUẢN TRỊ</p><h1 id="form-field-management-title">Trường nhập liệu</h1></div>
            </header>
            {error && !selectedField && <p className="admin-message admin-message--error" role="alert">{error}</p>}
            {message && <p className="admin-message admin-message--success" role="status">{message}</p>}
            {loading ? <p className="admin-list-state" role="status">Đang tải trường nhập...</p>
                : fields?.length === 0 ? <p className="admin-list-state">Chưa có trường nhập liệu.</p>
                    : <div className="admin-table-scroll"><table className="admin-management-table admin-fields-table">
                        <thead><tr><th>Trường nhập</th><th>Mặc định</th><th>Hiển thị</th></tr></thead>
                        <tbody>{(fields || []).map(field => (
                            <tr
                                className="admin-account-row--clickable"
                                data-field-key={field.key}
                                key={field.key}
                                onClick={() => openFieldModal(field)}
                            >
                                <td data-label="Trường nhập">
                                    <div className="admin-field-meta">
                                        <strong>{field.label}</strong>
                                        {field.defaultValue && <small className="admin-field-default-mobile">Mặc định: {field.defaultValue}</small>}
                                    </div>
                                </td>
                                <td data-label="Mặc định"><span>{field.defaultValue || '—'}</span></td>
                                <td data-label="Hiển thị"><span className={`admin-address-status ${field.visible ? 'is-visible' : 'is-hidden'}`}>{field.visible ? 'Bật' : 'Tắt'}</span></td>
                            </tr>
                        ))}</tbody>
                    </table></div>}

            <AdminDialog
                description={selectedField ? `Mã trường: ${selectedField.key}` : ''}
                onClose={() => setSelectedField(null)}
                open={Boolean(selectedField)}
                title={selectedField ? `Sửa trường nhập · ${selectedField.label}` : 'Sửa trường nhập'}
            >
                {error && selectedField && <p className="admin-message admin-message--error" role="alert">{error}</p>}
                {selectedField && (
                    <form className="admin-dialog-form" onSubmit={saveSelectedField}>
                        <label>
                            Nhãn hiển thị
                            <InputControl
                                aria-label={`Nhãn ${selectedField.key}`}
                                clearLabel={`nhãn ${selectedField.label}`}
                                clearable
                                disabled={saving}
                                maxLength="60"
                                onChange={event => setDraft(value => ({ ...value, label: event.target.value }))}
                                onClear={() => setDraft(value => ({ ...value, label: '' }))}
                                value={draft.label}
                            />
                        </label>
                        <label>
                            Giá trị mặc định
                            <InputControl
                                aria-label={`Giá trị mặc định ${selectedField.key}`}
                                clearLabel={`giá trị mặc định ${selectedField.label}`}
                                clearable
                                disabled={saving}
                                maxLength="160"
                                onChange={event => setDraft(value => ({ ...value, defaultValue: event.target.value }))}
                                onClear={() => setDraft(value => ({ ...value, defaultValue: '' }))}
                                type={selectedField.inputType}
                                value={draft.defaultValue}
                            />
                        </label>
                        <label className="admin-toggle">
                            <input
                                checked={draft.visible}
                                disabled={saving}
                                onChange={event => setDraft(value => ({ ...value, visible: event.target.checked }))}
                                type="checkbox"
                            />
                            <span>Hiển thị trên form nhập đơn</span>
                        </label>
                        <footer className="admin-dialog__actions">
                            <button className="admin-secondary-button" disabled={saving} onClick={() => setSelectedField(null)} type="button">Hủy</button>
                            <button className="admin-primary-button" disabled={saving} type="submit">{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
                        </footer>
                    </form>
                )}
            </AdminDialog>
        </section>
    );
}