import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useToast } from './ToastContext';
import PasswordInput from './PasswordInput';

export default function AdminUsersView({ user, refreshKey, campusConfig, onCampusConfigUpdated }) {
    const { showToast } = useToast();
    const departmentsList = campusConfig?.departments?.length
        ? campusConfig.departments
        : ['Computer Science', 'Artificial Intelligence', 'Information Technology', 'Data Science'];
    const groupsList = campusConfig?.groups?.length ? campusConfig.groups : ['Group A', 'Group B', 'Group C'];

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [roleFilter, setRoleFilter] = useState('ALL');
    const [search, setSearch] = useState('');
    const [newDept, setNewDept] = useState('');
    const [newGroup, setNewGroup] = useState('');
    const [savingConfig, setSavingConfig] = useState(false);

    const [form, setForm] = useState({
        username: '',
        fullName: '',
        email: '',
        mobile: '',
        department: departmentsList[0] || 'Computer Science',
        role: 'STUDENT',
        section: groupsList[0] || 'Group A',
        password: '',
    });
    const [creating, setCreating] = useState(false);

    const isPrimaryAdmin = (user?.username || '').toLowerCase() === 'admin';

    const saveCampusConfig = async (nextDepts, nextGroups) => {
        setSavingConfig(true);
        try {
            const res = await api.put('/api/campus-config', { departments: nextDepts, groups: nextGroups });
            showToast(res.data?.message || 'Campus settings updated!', 'success');
            onCampusConfigUpdated?.();
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to update campus settings.', 'error');
        } finally {
            setSavingConfig(false);
        }
    };

    const loadUsers = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api.get('/api/admin/users');
            setUsers(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to load campus users.', 'error');
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        loadUsers();
    }, [loadUsers, refreshKey]);

    const handleCreateUser = async (e) => {
        e.preventDefault();
        setCreating(true);
        try {
            const payload = {
                ...form,
                section: form.role === 'STUDENT' ? form.section : '',
            };
            const res = await api.post('/api/admin/users', payload);
            showToast(res.data?.message || 'Account created!', 'success');
            setForm({
                username: '',
                fullName: '',
                email: '',
                mobile: '',
                department: 'Computer Science',
                role: 'STUDENT',
                section: 'Group A',
                password: '',
            });
            loadUsers();
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to create account.', 'error');
        } finally {
            setCreating(false);
        }
    };

    const handleRoleChange = async (targetUser, nextRole) => {
        try {
            const res = await api.put(`/api/admin/users/${targetUser.id}/role`, {
                role: nextRole,
                section: nextRole === 'STUDENT' ? (targetUser.section || 'Group A') : '',
            });
            showToast(res.data?.message || 'Role updated!', 'success');
            loadUsers();
        } catch (err) {
            showToast(err.response?.data?.message || 'Unable to update role.', 'error');
        }
    };

    const handleVerifyToggle = async (targetUser) => {
        try {
            const res = await api.put(`/api/admin/users/${targetUser.id}/role`, {
                emailVerified: !targetUser.emailVerified,
            });
            showToast(res.data?.message || 'Verification updated!', 'success');
            loadUsers();
        } catch (err) {
            showToast(err.response?.data?.message || 'Unable to update verification.', 'error');
        }
    };

    const handleDeleteUser = async (targetUser) => {
        try {
            const res = await api.delete(`/api/admin/users/${targetUser.id}`);
            showToast(res.data?.message || 'User removed.', 'success');
            loadUsers();
        } catch (err) {
            showToast(err.response?.data?.message || 'Unable to delete user.', 'error');
        }
    };

    const handlePurgeDemo = async () => {
        try {
            const res = await api.delete('/api/admin/users/demo-data');
            showToast(res.data?.message || 'Demo data cleared!', 'success');
            loadUsers();
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to purge demo data.', 'error');
        }
    };

    const counts = {
        total: users.length,
        hod: users.filter((u) => u.role === 'HOD').length,
        prof: users.filter((u) => u.role === 'PROFESSOR').length,
        student: users.filter((u) => u.role === 'STUDENT').length,
    };

    const filtered = users.filter((u) => {
        if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
            (u.username || '').toLowerCase().includes(q) ||
            (u.fullName || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.department || '').toLowerCase().includes(q)
        );
    });

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>👑 Admin &amp; User Governance Center</h2>
                    <p className="page-subtitle">
                        Full administrative authority over campus users, role assignments, verification, and account provisioning.
                        Admins &amp; Faculty have governance/teaching scopes without student batch groups.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="badge badge-amber" style={{ padding: '6px 12px', fontSize: '12px' }}>
                        {isPrimaryAdmin ? '👑 Primary Super Admin (All Powers)' : '🏛️ Co-Admin / HOD'}
                    </span>
                    {isPrimaryAdmin && (
                        <button type="button" className="btn btn-danger" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={handlePurgeDemo}>
                            🧹 Purge Seeded Demo Data
                        </button>
                    )}
                </div>
            </div>

            <div className="stats-grid" style={{ marginBottom: '20px' }}>
                <div className="stat-card">
                    <div className="stat-label">Total Accounts</div>
                    <div className="stat-value">{counts.total}</div>
                </div>
                <div className="stat-card">
                    <div className="stat-label">Admins / HODs</div>
                    <div className="stat-value" style={{ color: '#b45309' }}>{counts.hod}</div>
                </div>
                <div className="stat-card">
                    <div className="stat-label">Faculty / Professors</div>
                    <div className="stat-value" style={{ color: '#1d4ed8' }}>{counts.prof}</div>
                </div>
                <div className="stat-card">
                    <div className="stat-label">Students (Grouped)</div>
                    <div className="stat-value" style={{ color: '#059669' }}>{counts.student}</div>
                </div>
            </div>

            <div className="chart-grid" style={{ alignItems: 'start' }}>
                {/* Create Account by Admin */}
                <form onSubmit={handleCreateUser} className="card-surface">
                    <h3 style={{ marginBottom: '6px' }}>➕ Provision Campus Account</h3>
                    <p style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '14px' }}>
                        Fields adapt automatically by role: only <strong>Students</strong> receive a Group/Batch; <strong>Admins &amp; Faculty</strong> do not.
                    </p>

                    <div style={{ display: 'grid', gap: '11px' }}>
                        <div>
                            <label className="input-label">Academic Role</label>
                            <select
                                className="input-base"
                                value={form.role}
                                onChange={(e) => {
                                    const nextRole = e.target.value;
                                    setForm({
                                        ...form,
                                        role: nextRole,
                                        section: nextRole === 'STUDENT' ? (form.section || 'Group A') : '',
                                    });
                                }}
                            >
                                <option value="STUDENT">🎒 Student (Assigned to Group / Section)</option>
                                <option value="PROFESSOR">👨‍🏫 Professor / Faculty (No Group)</option>
                                <option value="HOD">🏛️ New Co-Admin / HOD (No Group • Protected Root Admin)</option>
                            </select>
                        </div>

                        <div className="modal-grid-2">
                            <div>
                                <label className="input-label">Username / Academic ID</label>
                                <input
                                    className="input-base"
                                    placeholder="e.g. kavya.rao or email"
                                    value={form.username}
                                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label className="input-label">Full Name</label>
                                <input
                                    className="input-base"
                                    placeholder="Dr. Kavya Rao"
                                    value={form.fullName}
                                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                                    required
                                />
                            </div>
                        </div>

                        <div className="modal-grid-2">
                            <div>
                                <label className="input-label">Contact Email</label>
                                <input
                                    type="email"
                                    className="input-base"
                                    placeholder="user@campus.edu"
                                    value={form.email}
                                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="input-label">Phone Number</label>
                                <input
                                    type="tel"
                                    className="input-base"
                                    placeholder="+91 98765 43210"
                                    value={form.mobile}
                                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="modal-grid-2">
                            <div>
                                <label className="input-label">Department</label>
                                <select
                                    className="input-base"
                                    value={form.department}
                                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                                >
                                    {departmentsList.map((d) => <option key={d} value={d}>{d}</option>)}
                                </select>
                            </div>
                            {form.role === 'STUDENT' ? (
                                <div>
                                    <label className="input-label">Student Group / Section</label>
                                    <select
                                        className="input-base"
                                        value={form.section || groupsList[0] || 'Group A'}
                                        onChange={(e) => setForm({ ...form, section: e.target.value })}
                                    >
                                        {groupsList.map((g) => <option key={g} value={g}>{g}</option>)}
                                    </select>
                                </div>
                            ) : (
                                <div>
                                    <label className="input-label">Role Scope</label>
                                    <div
                                        className="input-base"
                                        style={{
                                            fontSize: '12px',
                                            fontWeight: 600,
                                            background: form.role === 'HOD' ? '#fffbeb' : '#eff6ff',
                                            color: form.role === 'HOD' ? '#92400e' : '#1e40af',
                                        }}
                                    >
                                        {form.role === 'HOD'
                                            ? '🏛️ Co-Admin (No Group • Cannot override Primary Admin)'
                                            : '👨‍🏫 Faculty Access (No Student Group)'}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div>
                            <label className="input-label">Initial Password</label>
                            <PasswordInput
                                className="input-base"
                                placeholder="Set account password"
                                value={form.password}
                                onChange={(e) => setForm({ ...form, password: e.target.value })}
                                required
                            />
                        </div>

                        <button type="submit" disabled={creating} className="btn btn-primary" style={{ width: '100%' }}>
                            {creating ? 'Creating Account…' : `Create ${form.role === 'HOD' ? 'Co-Admin / HOD' : form.role === 'STUDENT' ? 'Student' : 'Faculty'} Account`}
                        </button>
                    </div>
                </form>

                {/* Registered Users Directory */}
                <div className="card-surface">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
                        <h3>👥 Campus User Directory</h3>
                        <button type="button" className="btn btn-ghost" style={{ padding: '5px 10px', fontSize: '12px' }} onClick={loadUsers}>
                            🔄 Refresh
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
                        <input
                            className="input-base"
                            style={{ flex: 1, minWidth: '170px' }}
                            placeholder="Search name, ID, email..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                        <select className="input-base" style={{ width: 'auto' }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                            <option value="ALL">All Roles</option>
                            <option value="HOD">Admins / HOD</option>
                            <option value="PROFESSOR">Faculty</option>
                            <option value="STUDENT">Students</option>
                        </select>
                    </div>

                    {loading ? (
                        <p style={{ color: '#64748b', fontSize: '13px' }}>Loading campus directory…</p>
                    ) : filtered.length === 0 ? (
                        <p style={{ color: '#64748b', fontSize: '13px' }}>No matching users found.</p>
                    ) : (
                        <div style={{ display: 'grid', gap: '10px', maxHeight: '520px', overflowY: 'auto' }}>
                            {filtered.map((u) => {
                                const lockedHod = u.isPrimaryAdmin || (u.role === 'HOD' && !isPrimaryAdmin);
                                return (
                                    <div
                                        key={u.id}
                                        style={{
                                            padding: '12px',
                                            borderRadius: '10px',
                                            border: '1px solid #e2e8f0',
                                            background: u.isPrimaryAdmin ? '#fffbeb' : '#f8fafc',
                                            display: 'grid',
                                            gap: '8px',
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                            <div>
                                                <strong style={{ fontSize: '13.5px' }}>{u.fullName}</strong>{' '}
                                                {u.isPrimaryAdmin && <span className="badge badge-amber">👑 Primary Admin</span>}
                                                <div style={{ fontSize: '12px', color: '#64748b' }}>
                                                    ID: <code>{u.username}</code>
                                                    {u.email ? ` • ${u.email}` : ''}
                                                    {u.mobile ? ` • ${u.mobile}` : ''}
                                                </div>
                                                <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
                                                    {u.department} • {u.role === 'STUDENT' ? `Section: ${u.section || 'Group A'}` : 'No Student Group'}
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                <select
                                                    className="input-base"
                                                    style={{ width: 'auto', padding: '5px 8px', fontSize: '12px' }}
                                                    value={u.role}
                                                    disabled={lockedHod}
                                                    onChange={(e) => handleRoleChange(u, e.target.value)}
                                                >
                                                    <option value="STUDENT">STUDENT</option>
                                                    <option value="PROFESSOR">PROFESSOR</option>
                                                    <option value="HOD">HOD / ADMIN</option>
                                                </select>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost"
                                                    style={{ padding: '5px 8px', fontSize: '11.5px' }}
                                                    disabled={lockedHod}
                                                    onClick={() => handleVerifyToggle(u)}
                                                >
                                                    {u.emailVerified ? '✓ Verified' : 'Verify'}
                                                </button>
                                                {!u.isPrimaryAdmin && !lockedHod && (u.username || '').toLowerCase() !== (user?.username || '').toLowerCase() && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-danger"
                                                        style={{ padding: '5px 8px', fontSize: '11.5px' }}
                                                        onClick={() => handleDeleteUser(u)}
                                                    >
                                                        Delete
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* Dynamic Campus Departments & Student Groups Manager */}
            <div className="card-surface" style={{ marginTop: '20px' }}>
                <h3 style={{ marginBottom: '6px' }}>🏢 Dynamic Academic Departments &amp; Student Groups</h3>
                <p style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '14px' }}>
                    Add or remove academic departments and student sections. Updates sync immediately across Registration, Profiles, and Timetables.
                </p>

                <div className="chart-grid" style={{ marginBottom: 0 }}>
                    <div>
                        <label className="input-label">Academic Departments ({departmentsList.length})</label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                            {departmentsList.map((d) => (
                                <span key={d} className="badge badge-blue" style={{ padding: '5px 10px', fontSize: '12px' }}>
                                    {d}
                                    {departmentsList.length > 1 && (
                                        <button
                                            type="button"
                                            disabled={savingConfig}
                                            onClick={() => saveCampusConfig(departmentsList.filter((x) => x !== d), groupsList)}
                                            style={{ background: 'none', border: 'none', color: 'inherit', marginLeft: '6px', cursor: 'pointer', fontWeight: 800 }}
                                            aria-label={`Remove ${d}`}
                                        >
                                            ×
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                                className="input-base"
                                placeholder="e.g. Electronics & Comm (ECE)"
                                value={newDept}
                                onChange={(e) => setNewDept(e.target.value)}
                            />
                            <button
                                type="button"
                                disabled={savingConfig || !newDept.trim()}
                                className="btn btn-primary"
                                onClick={() => {
                                    const val = newDept.trim();
                                    if (val && !departmentsList.includes(val)) {
                                        saveCampusConfig([...departmentsList, val], groupsList);
                                        setNewDept('');
                                    }
                                }}
                            >
                                Add Dept
                            </button>
                        </div>
                    </div>

                    <div>
                        <label className="input-label">Student Groups / Sections ({groupsList.length})</label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                            {groupsList.map((g) => (
                                <span key={g} className="badge badge-green" style={{ padding: '5px 10px', fontSize: '12px' }}>
                                    {g}
                                    {groupsList.length > 1 && (
                                        <button
                                            type="button"
                                            disabled={savingConfig}
                                            onClick={() => saveCampusConfig(departmentsList, groupsList.filter((x) => x !== g))}
                                            style={{ background: 'none', border: 'none', color: 'inherit', marginLeft: '6px', cursor: 'pointer', fontWeight: 800 }}
                                            aria-label={`Remove ${g}`}
                                        >
                                            ×
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                                className="input-base"
                                placeholder="e.g. Group D"
                                value={newGroup}
                                onChange={(e) => setNewGroup(e.target.value)}
                            />
                            <button
                                type="button"
                                disabled={savingConfig || !newGroup.trim()}
                                className="btn btn-emerald"
                                onClick={() => {
                                    const val = newGroup.trim();
                                    if (val && !groupsList.includes(val)) {
                                        saveCampusConfig(departmentsList, [...groupsList, val]);
                                        setNewGroup('');
                                    }
                                }}
                            >
                                Add Group
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
