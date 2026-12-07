import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useToast } from './ToastContext';
import PasswordInput from './PasswordInput';

export default function SecurityView({ user, onUserUpdate }) {
    const { showToast } = useToast();
    const [profile, setProfile] = useState({
        fullName: user.fullName || '',
        email: user.email || (user.username?.includes('@') ? user.username : ''),
        mobile: user.mobile || '',
        department: user.department || 'Computer Science',
        section: user.section || (user.role === 'STUDENT' ? 'Group A' : ''),
    });
    const [savingProfile, setSavingProfile] = useState(false);

    const [oldPassword, setOldPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [otp, setOtp] = useState('');
    const [verified, setVerified] = useState(user.emailVerified !== false);

    // Email diagnostics (HOD)
    const [emailStatus, setEmailStatus] = useState(null);
    const [testRecipient, setTestRecipient] = useState('udaykumar042005@gmail.com');
    const [emailTesting, setEmailTesting] = useState(false);

    // Backup & Restore (HOD)
    const [replaceExisting, setReplaceExisting] = useState(false);
    const [restoring, setRestoring] = useState(false);

    const onUserUpdateRef = React.useRef(onUserUpdate);
    onUserUpdateRef.current = onUserUpdate;

    const loadProfile = useCallback(async () => {
        try {
            const r = await api.get('/api/auth/profile');
            if (r.data) {
                setProfile({
                    fullName: r.data.fullName || '',
                    email: r.data.email || '',
                    mobile: r.data.mobile || '',
                    department: r.data.department || 'Computer Science',
                    section: r.data.section || '',
                });
                setVerified(r.data.emailVerified !== false);
                onUserUpdateRef.current?.(r.data);
            }
        } catch {
            // fallback to stored user
        }
    }, []);

    const loadEmailStatus = useCallback(async () => {
        if (user.role !== 'HOD') return;
        try {
            const r = await api.get('/api/email/status');
            setEmailStatus(r.data);
            if (r.data?.senderEmail) setTestRecipient(r.data.senderEmail);
        } catch {
            // ignore
        }
    }, [user.role]);

    useEffect(() => {
        loadProfile();
        loadEmailStatus();
    }, [loadProfile, loadEmailStatus]);

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        setSavingProfile(true);
        try {
            const r = await api.put('/api/auth/profile', profile);
            if (r.data?.data) {
                onUserUpdate?.(r.data.data);
            }
            showToast(r.data?.message || 'Profile updated successfully!', 'success');
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to update profile.', 'error');
        } finally {
            setSavingProfile(false);
        }
    };

    const strengthScore =
        (newPassword.length >= 6 ? 1 : 0) +
        (/[A-Z]/.test(newPassword) ? 1 : 0) +
        (/[0-9]/.test(newPassword) ? 1 : 0) +
        (/[^A-Za-z0-9]/.test(newPassword) ? 1 : 0);

    const strengthLabel = ['Enter password', 'Weak', 'Fair', 'Good', 'Strong'][strengthScore];
    const strengthColor = ['#cbd5e1', '#ef4444', '#f59e0b', '#3b82f6', '#10b981'][strengthScore];

    const handleChange = async (e) => {
        e.preventDefault();
        try {
            const r = await api.post('/api/auth/change-password', { username: user.username, oldPassword, newPassword });
            showToast(r.data.message || 'Password updated!', 'success');
            setOldPassword('');
            setNewPassword('');
        } catch (err) {
            showToast(err.response?.data?.message || 'Password change failed.', 'error');
        }
    };

    const handleSendOtp = async () => {
        try {
            const r = await api.post('/api/auth/resend-code', { username: user.username });
            showToast(r.data.message, 'info');
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to send verification code.', 'error');
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        try {
            const r = await api.post('/api/auth/verify-email', { username: user.username, code: otp });
            showToast(r.data.message, 'success');
            setVerified(true);
            setOtp('');
        } catch (err) {
            showToast(err.response?.data?.message || 'Invalid OTP code.', 'error');
        }
    };

    const handleTestEmail = async (e) => {
        e.preventDefault();
        setEmailTesting(true);
        try {
            const r = await api.post('/api/email/test', { toEmail: testRecipient });
            showToast(r.data.message, r.data.sent ? 'success' : 'warning');
            loadEmailStatus();
        } catch (err) {
            showToast(err.response?.data?.message || 'Email diagnostic test failed.', 'error');
        } finally {
            setEmailTesting(false);
        }
    };

    const handleDownloadBackup = async () => {
        try {
            const r = await api.get('/api/backup/export');
            const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `SmartScheduler_Backup_${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            showToast('Full database backup snapshot downloaded!', 'success');
        } catch {
            showToast('Failed to export backup snapshot.', 'error');
        }
    };

    const handleRestoreFile = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setRestoring(true);
        try {
            const text = await file.text();
            const json = JSON.parse(text);
            const r = await api.post(`/api/backup/restore?replaceExisting=${replaceExisting}`, json);
            showToast(`Restored ${r.data.restoredRooms} room(s) and ${r.data.restoredSchedules} schedule(s)!`, 'success');
        } catch (err) {
            showToast(err.response?.data?.message || 'Invalid backup file or restore error.', 'error');
        } finally {
            setRestoring(false);
            e.target.value = '';
        }
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>👤 My Academic Profile &amp; Security</h2>
                    <p className="page-subtitle">
                        View and update your personal details (name, phone, email, department) and password for Student, Faculty &amp; HOD accounts.
                    </p>
                </div>
                <span className="badge badge-blue" style={{ padding: '6px 12px', fontSize: '12px' }}>
                    {user.role === 'HOD' ? '🏛️ HOD / Admin' : user.role === 'STUDENT' ? '🎒 Student' : '👨‍🏫 Faculty'}
                </span>
            </div>

            <div className="chart-grid" style={{ alignItems: 'start' }}>
                {/* Editable Profile Form (All Roles: Student, Teacher, HOD) */}
                <form onSubmit={handleSaveProfile} className="card-surface">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '18px' }}>
                        <div className="navbar-avatar" style={{ width: '54px', height: '54px', fontSize: '20px' }}>
                            {(profile.fullName || user.fullName || 'U').charAt(0)}
                        </div>
                        <div style={{ minWidth: 0 }}>
                            <h3 style={{ fontSize: '17px' }}>{profile.fullName || user.fullName}</h3>
                            <div style={{ fontSize: '12.5px', color: '#64748b', wordBreak: 'break-word' }}>
                                ID: <code>{user.username}</code>
                            </div>
                            <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                                <span className="badge badge-blue">{user.role}</span>
                                <span className={`badge ${verified ? 'badge-green' : 'badge-amber'}`}>
                                    {verified ? '✓ Email Verified' : 'Pending Verification'}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'grid', gap: '12px' }}>
                        <div>
                            <label className="input-label" htmlFor="prof-fullname">Full Name</label>
                            <input
                                id="prof-fullname"
                                className="input-base"
                                value={profile.fullName}
                                onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                                required
                            />
                        </div>

                        <div className="modal-grid-2">
                            <div>
                                <label className="input-label" htmlFor="prof-email">Contact Email</label>
                                <input
                                    id="prof-email"
                                    type="email"
                                    className="input-base"
                                    placeholder="yourname@gmail.com"
                                    value={profile.email}
                                    onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="input-label" htmlFor="prof-mobile">Phone Number</label>
                                <input
                                    id="prof-mobile"
                                    type="tel"
                                    className="input-base"
                                    placeholder="+91 98765 43210"
                                    value={profile.mobile}
                                    onChange={(e) => setProfile({ ...profile, mobile: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="modal-grid-2">
                            <div>
                                <label className="input-label" htmlFor="prof-dept">Department</label>
                                <select
                                    id="prof-dept"
                                    className="input-base"
                                    value={profile.department}
                                    onChange={(e) => setProfile({ ...profile, department: e.target.value })}
                                >
                                    <option value="Computer Science">Computer Science</option>
                                    <option value="Artificial Intelligence">Artificial Intelligence</option>
                                    <option value="Information Technology">Information Technology</option>
                                    <option value="Data Science">Data Science</option>
                                </select>
                            </div>
                            {user.role === 'STUDENT' ? (
                                <div>
                                    <label className="input-label" htmlFor="prof-section">Section / Batch (Group)</label>
                                    <select
                                        id="prof-section"
                                        className="input-base"
                                        value={profile.section || 'Group A'}
                                        onChange={(e) => setProfile({ ...profile, section: e.target.value })}
                                    >
                                        <option value="Group A">Group A</option>
                                        <option value="Group B">Group B</option>
                                        <option value="Group C">Group C</option>
                                    </select>
                                </div>
                            ) : (
                                <div>
                                    <label className="input-label">Governance Scope</label>
                                    <div
                                        className="input-base"
                                        style={{
                                            background: user.role === 'HOD' ? '#fffbeb' : '#eff6ff',
                                            color: user.role === 'HOD' ? '#92400e' : '#1e40af',
                                            fontWeight: 600,
                                            fontSize: '12.5px',
                                        }}
                                    >
                                        {user.role === 'HOD'
                                            ? (user.username?.toLowerCase() === 'admin'
                                                ? '👑 Primary Super Admin (All Powers • No Group)'
                                                : '🏛️ HOD / Admin Governance (No Student Group)')
                                            : '👨‍🏫 Faculty Teaching Access (No Student Group)'}
                                    </div>
                                </div>
                            )}
                        </div>

                        <button type="submit" disabled={savingProfile} className="btn btn-emerald" style={{ width: '100%' }}>
                            {savingProfile ? 'Saving Profile…' : '💾 Save Profile Changes'}
                        </button>
                    </div>

                    {!verified && (
                        <div style={{ marginTop: '14px', padding: '14px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', display: 'grid', gap: '10px' }}>
                            <strong style={{ fontSize: '13px', color: '#92400e' }}>Verify Academic Email</strong>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <input className="input-base" style={{ flex: 1, minWidth: '140px' }} placeholder="6-digit OTP" value={otp} onChange={(e) => setOtp(e.target.value)} />
                                <button type="button" onClick={handleVerifyOtp} className="btn btn-emerald">Verify</button>
                                <button type="button" className="btn btn-outline" onClick={handleSendOtp}>Send OTP</button>
                            </div>
                        </div>
                    )}
                </form>

                {/* Password Update (All Roles) */}
                <form onSubmit={handleChange} className="card-surface">
                    <h3 style={{ fontSize: '16px', marginBottom: '14px' }}>🔑 Update Account Password (BCrypt)</h3>
                    <div style={{ marginBottom: '14px' }}>
                        <label className="input-label" htmlFor="sec-old-pwd">Current Password</label>
                        <PasswordInput id="sec-old-pwd" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} required className="input-base" />
                    </div>
                    <div style={{ marginBottom: '10px' }}>
                        <label className="input-label" htmlFor="sec-new-pwd">New Password</label>
                        <PasswordInput id="sec-new-pwd" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required className="input-base" />
                    </div>
                    <div style={{ marginBottom: '18px' }}>
                        <div className="progress-track" style={{ marginBottom: '5px' }}>
                            <div className="progress-fill" style={{ width: `${strengthScore * 25}%`, background: strengthColor }} />
                        </div>
                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: strengthColor }}>Strength: {strengthLabel}</span>
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                        Update Password
                    </button>
                </form>
            </div>

            {/* HOD Operations: Email Integration Diagnostics & Disaster Recovery Backup/Restore */}
            {user.role === 'HOD' && (
                <div className="chart-grid" style={{ alignItems: 'start' }}>
                    <div className="card-surface">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                            <h3 style={{ fontSize: '16px' }}>📧 Email Integration &amp; Brevo Diagnostics</h3>
                            <span className={`badge ${emailStatus?.configured ? 'badge-green' : 'badge-amber'}`}>
                                {emailStatus?.brevoActive ? 'Brevo HTTPS Active' : emailStatus?.configured ? 'SMTP Configured' : 'Fallback Mode'}
                            </span>
                        </div>
                        {emailStatus && (
                            <div style={{ fontSize: '12.5px', color: '#475569', background: '#f8fafc', padding: '12px', borderRadius: '10px', marginBottom: '14px', lineHeight: 1.6 }}>
                                <div><strong>Provider:</strong> <code>{emailStatus.brevoActive ? 'Brevo HTTPS (Port 443)' : `${emailStatus.host}:${emailStatus.port}`}</code></div>
                                <div><strong>Sender Account:</strong> <code>{emailStatus.senderEmail || 'Not set'}</code></div>
                                <div><strong>Last Dispatch Status:</strong> <strong>{emailStatus.lastStatus}</strong> ({emailStatus.totalSentCount} sent)</div>
                                {emailStatus.lastError && (
                                    <div style={{ color: '#b91c1c', marginTop: '4px' }}><strong>Last Error:</strong> {emailStatus.lastError}</div>
                                )}
                            </div>
                        )}
                        <form onSubmit={handleTestEmail} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <input
                                type="email"
                                className="input-base"
                                style={{ flex: 1, minWidth: '180px' }}
                                placeholder="Recipient email for test"
                                value={testRecipient}
                                onChange={(e) => setTestRecipient(e.target.value)}
                                required
                            />
                            <button type="submit" disabled={emailTesting} className="btn btn-primary">
                                {emailTesting ? 'Sending…' : 'Send Test Email'}
                            </button>
                        </form>
                    </div>

                    <div className="card-surface">
                        <h3 style={{ fontSize: '16px', marginBottom: '8px' }}>💾 Disaster Recovery — Backup &amp; Restore</h3>
                        <p style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '14px' }}>
                            Export a full JSON snapshot of campus classrooms and timetables, or restore atomically from a backup file.
                        </p>
                        <div style={{ display: 'grid', gap: '12px' }}>
                            <button type="button" onClick={handleDownloadBackup} className="btn btn-emerald">
                                ⬇️ Download Full JSON Backup
                            </button>
                            <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 600, marginBottom: '10px', cursor: 'pointer' }}>
                                    <input type="checkbox" checked={replaceExisting} onChange={(e) => setReplaceExisting(e.target.checked)} />
                                    <span>Replace existing timetables on restore</span>
                                </label>
                                <label className="input-label" htmlFor="backup-file-input">Restore from Snapshot (.json)</label>
                                <input
                                    id="backup-file-input"
                                    type="file"
                                    accept=".json,application/json"
                                    disabled={restoring}
                                    onChange={handleRestoreFile}
                                    className="input-base"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
