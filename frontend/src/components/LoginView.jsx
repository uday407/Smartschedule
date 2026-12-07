import React, { useState, useEffect } from 'react';
import api from '../services/api';
import PasswordInput from './PasswordInput';

export default function LoginView({ onLogin }) {
    const [mode, setMode] = useState('login'); // 'login' | 'register' | 'verify' | 'forgot' | 'reset'
    const [form, setForm] = useState({ username: 'admin', password: 'admin123' });
    const [regForm, setRegForm] = useState({
        username: '',
        password: '',
        fullName: '',
        department: 'Computer Science',
        mobile: '',
        section: '',
        role: 'PROFESSOR',
    });
    const [verifyForm, setVerifyForm] = useState({ username: '', code: '' });
    const [resetForm, setResetForm] = useState({ username: '', code: '', newPassword: '', confirmPassword: '' });
    const [msg, setMsg] = useState({ type: '', text: '' });
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        api.get('/api/heartbeat', { timeout: 25000 }).catch(() => {});
    }, []);

    const go = (m) => {
        setMsg({ type: '', text: '' });
        setMode(m);
    };

    const fillDemo = (username, password) => {
        setForm({ username, password });
        setMsg({ type: 'success', text: `Loaded demo credentials for "${username}". Click Sign In.` });
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setMsg({ type: '', text: '' });
        setLoading(true);
        try {
            const res = await api.post('/api/auth/login', form, { timeout: 45000 });
            onLogin(res.data);
        } catch (err) {
            if (err.response?.data?.message) setMsg({ type: 'error', text: err.response.data.message });
            else if (err.code === 'ECONNABORTED' || err.code === 'ERR_NETWORK') {
                setMsg({ type: 'error', text: '⏱️ Server is waking up or unreachable. Wait a few seconds and retry.' });
            } else {
                setMsg({ type: 'error', text: 'Invalid credentials. Please check your username and password.' });
            }
        } finally {
            setLoading(false);
        }
    };

    const handleRegister = async (e) => {
        e.preventDefault();
        setMsg({ type: '', text: '' });
        setLoading(true);
        try {
            const cleanUser = regForm.username.trim();
            const payload = {
                ...regForm,
                username: cleanUser,
                section: regForm.role === 'STUDENT' ? regForm.section : '',
            };
            const res = await api.post('/api/auth/register', payload);
            const fallbackOtp = res.data?.data?.fallbackOtp || '';
            setMsg({ type: 'success', text: res.data.message || 'Registration successful!' });
            setVerifyForm({ username: cleanUser, code: fallbackOtp });
            setTimeout(() => setMode('verify'), 1100);
        } catch (err) {
            setMsg({ type: 'error', text: err.response?.data?.message || 'Registration failed.' });
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        setMsg({ type: '', text: '' });
        const cleanUser = verifyForm.username.trim();
        const cleanCode = verifyForm.code.trim();
        if (!cleanUser) {
            setMsg({ type: 'error', text: 'Please enter your registered email / username.' });
            return;
        }
        setLoading(true);
        try {
            const res = await api.post('/api/auth/verify-email', { username: cleanUser, code: cleanCode });
            setMsg({ type: 'success', text: res.data.message || 'Email verified! You can sign in now.' });
            setForm({ username: cleanUser, password: '' });
            setTimeout(() => go('login'), 1500);
        } catch (err) {
            setMsg({ type: 'error', text: err.response?.data?.message || 'Verification failed.' });
        } finally {
            setLoading(false);
        }
    };

    const handleResendOtp = async () => {
        setMsg({ type: '', text: '' });
        const cleanUser = verifyForm.username.trim();
        if (!cleanUser) {
            setMsg({ type: 'error', text: 'Please enter your registered email address first, then click Resend OTP.' });
            return;
        }
        try {
            const res = await api.post('/api/auth/resend-code', { username: cleanUser });
            const fallbackOtp = res.data?.data?.fallbackOtp;
            if (fallbackOtp) {
                setVerifyForm((v) => ({ ...v, code: fallbackOtp }));
            }
            setMsg({ type: 'success', text: res.data.message });
        } catch (err) {
            setMsg({ type: 'error', text: err.response?.data?.message || 'Could not resend code.' });
        }
    };

    const handleForgotRequest = async (e) => {
        e.preventDefault();
        setMsg({ type: '', text: '' });
        const cleanUser = resetForm.username.trim();
        if (!cleanUser) {
            setMsg({ type: 'error', text: 'Please enter your registered email or username.' });
            return;
        }
        setLoading(true);
        try {
            const res = await api.post('/api/auth/forgot-password', { username: cleanUser });
            const fallbackOtp = res.data?.data?.fallbackOtp || '';
            setMsg({ type: 'success', text: res.data.message });
            setResetForm((r) => ({ ...r, username: cleanUser, code: fallbackOtp, newPassword: '', confirmPassword: '' }));
            setTimeout(() => setMode('reset'), 900);
        } catch (err) {
            setMsg({ type: 'error', text: err.response?.data?.message || 'Could not send password reset OTP.' });
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        setMsg({ type: '', text: '' });
        if (resetForm.newPassword !== resetForm.confirmPassword) {
            setMsg({ type: 'error', text: 'New password and confirm password do not match!' });
            return;
        }
        setLoading(true);
        try {
            const res = await api.post('/api/auth/reset-password', {
                username: resetForm.username.trim(),
                code: resetForm.code.trim(),
                newPassword: resetForm.newPassword,
            });
            setMsg({ type: 'success', text: res.data.message });
            setForm({ username: resetForm.username.trim(), password: '' });
            setTimeout(() => go('login'), 1500);
        } catch (err) {
            setMsg({ type: 'error', text: err.response?.data?.message || 'Password reset failed.' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-shell">
            {/* Academic Hero Side */}
            <section className="login-hero">
                <div className="login-hero-content">
                    <div className="hero-chip">🎓 SmartScheduler-Plus • Crafted by NALLA UDAYKUMAR</div>
                    <h1 style={{ fontSize: 'clamp(28px, 4vw, 44px)', lineHeight: 1.12, fontWeight: 700, marginBottom: '16px' }}>
                        SmartScheduler-Plus: Intelligent University Timetable Platform
                    </h1>
                    <p style={{ color: '#cbd5e1', fontSize: '15px', lineHeight: 1.65 }}>
                        Built for Deans, Department HODs, Faculty, and Students. Eliminate scheduling clashes, balance teaching loads with AI, and sync classroom changes in real time.
                    </p>

                    <div className="login-preview-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', fontSize: '11.5px' }}>
                            <span style={{ color: '#93c5fd', fontWeight: 700 }}>📅 LIVE ACADEMIC SCHEDULE PREVIEW</span>
                            <span style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7', padding: '2px 8px', borderRadius: '99px', fontWeight: 700 }}>0 Clashes • AI Balanced</span>
                        </div>
                        <div style={{ display: 'grid', gap: '7px', fontSize: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(37, 99, 235, 0.18)', borderLeft: '3px solid #38bdf8', padding: '7px 10px', borderRadius: '8px' }}>
                                <span><strong>CS301</strong> • Data Structures &amp; Algorithms</span>
                                <span style={{ color: '#bae6fd' }}>Mon 09:00 AM • Room 101</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(16, 185, 129, 0.16)', borderLeft: '3px solid #10b981', padding: '7px 10px', borderRadius: '8px' }}>
                                <span><strong>AI402</strong> • Deep Learning Neural Lab</span>
                                <span style={{ color: '#a7f3d0' }}>Wed 09:00 AM • Lab A</span>
                            </div>
                        </div>
                    </div>

                    <div className="login-feature-grid">
                        <div className="login-feature-item">
                            <div style={{ fontSize: '20px', marginBottom: '6px' }}>🤖</div>
                            <strong>AI Timetable Studio</strong>
                            <div style={{ color: '#94a3b8', marginTop: '3px' }}>Constraint-aware generator, slot recommender &amp; campus copilot.</div>
                        </div>
                        <div className="login-feature-item">
                            <div style={{ fontSize: '20px', marginBottom: '6px' }}>⚡</div>
                            <strong>Real-Time Live Sync</strong>
                            <div style={{ color: '#94a3b8', marginTop: '3px' }}>Instant SSE updates across approvals, rooms, and timetables.</div>
                        </div>
                        <div className="login-feature-item">
                            <div style={{ fontSize: '20px', marginBottom: '6px' }}>🛡️</div>
                            <strong>Zero-Clash Engine</strong>
                            <div style={{ color: '#94a3b8', marginTop: '3px' }}>Triple-check across faculty, labs/halls, and student sections.</div>
                        </div>
                        <div className="login-feature-item">
                            <div style={{ fontSize: '20px', marginBottom: '6px' }}>🏛️</div>
                            <strong>Smart Campus Rooms</strong>
                            <div style={{ color: '#94a3b8', marginTop: '3px' }}>Live classroom &amp; lab occupancy tracking with maintenance controls.</div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Auth Card Side */}
            <section className="login-form-side">
                <div className="login-card">
                    <div style={{ textAlign: 'center', marginBottom: '22px' }}>
                        <div className="navbar-logo" style={{ width: '52px', height: '52px', fontSize: '24px', margin: '0 auto 12px' }}>
                            🎓
                        </div>
                        <h2 style={{ fontSize: '22px', fontWeight: 700 }}>SmartScheduler-Plus</h2>
                        <div style={{ display: 'inline-block', marginTop: '5px', fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', color: '#fde68a', background: 'rgba(217, 119, 6, 0.2)', border: '1px solid rgba(251, 191, 36, 0.35)', padding: '2px 10px', borderRadius: '99px' }}>
                            NALLA UDAYKUMAR
                        </div>
                        <p style={{ color: '#94a3b8', fontSize: '12.5px', marginTop: '6px' }}>
                            {mode === 'login' && 'Sign in to Academic Control Center'}
                            {mode === 'register' && 'Create Faculty, HOD, or Student Account'}
                            {mode === 'verify' && 'Verify Academic Email via 6-Digit OTP'}
                            {mode === 'forgot' && 'Forgot Password — Send 6-Digit OTP to Email'}
                            {mode === 'reset' && 'Enter Email OTP & Set New Password'}
                        </p>
                    </div>

                    <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
                        <button type="button" className={`auth-mode-tab${mode === 'login' ? ' active' : ''}`} onClick={() => go('login')}>
                            Sign In
                        </button>
                        <button type="button" className={`auth-mode-tab${mode === 'register' ? ' active' : ''}`} onClick={() => go('register')}>
                            Create Account
                        </button>
                        <button type="button" className={`auth-mode-tab${mode === 'forgot' || mode === 'reset' ? ' active' : ''}`} onClick={() => go('forgot')}>
                            Forgot OTP
                        </button>
                    </div>

                    {msg.text && (
                        <div
                            style={{
                                background: msg.type === 'error' ? 'rgba(220, 38, 38, 0.16)' : 'rgba(16, 185, 129, 0.16)',
                                color: msg.type === 'error' ? '#fca5a5' : '#6ee7b7',
                                padding: '10px 13px',
                                borderRadius: '10px',
                                fontSize: '12.5px',
                                marginBottom: '16px',
                                border: `1px solid ${msg.type === 'error' ? 'rgba(248, 113, 113, 0.35)' : 'rgba(52, 211, 153, 0.35)'}`,
                            }}
                        >
                            {msg.text}
                        </div>
                    )}

                    {mode === 'login' && (
                        <form onSubmit={handleLogin}>
                            <label style={lblStyle}>ACADEMIC ID / EMAIL</label>
                            <input
                                className="login-input"
                                style={{ marginBottom: '14px' }}
                                value={form.username}
                                onChange={(e) => setForm({ ...form, username: e.target.value })}
                                required
                                autoComplete="username"
                            />
                            <label style={lblStyle}>PASSWORD</label>
                            <PasswordInput
                                className="login-input"
                                style={{ marginBottom: '18px' }}
                                value={form.password}
                                onChange={(e) => setForm({ ...form, password: e.target.value })}
                                required
                                autoComplete="current-password"
                            />
                            <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%', padding: '12px', fontSize: '14px' }}>
                                {loading ? 'Authenticating…' : 'Sign In to Campus Portal'}
                            </button>

                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px', fontSize: '12px', gap: '8px', flexWrap: 'wrap' }}>
                                <button type="button" onClick={() => go('register')} style={linkBtn}>
                                    Create Account
                                </button>
                                <button type="button" onClick={() => { setResetForm({ username: form.username.includes('@') ? form.username : '', code: '', newPassword: '', confirmPassword: '' }); go('forgot'); }} style={{ ...linkBtn, color: '#fcd34d' }}>
                                    Forgot Password?
                                </button>
                                <button type="button" onClick={() => go('verify')} style={{ ...linkBtn, color: '#a5b4fc' }}>
                                    Verify OTP
                                </button>
                            </div>

                            <div style={{ marginTop: '18px', padding: '12px', background: 'rgba(255,255,255,0.04)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)' }}>
                                <div style={{ fontSize: '11px', fontWeight: 700, color: '#94a3b8', marginBottom: '8px', textTransform: 'uppercase' }}>
                                    Quick Academic Role Demo
                                </div>
                                <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
                                    <button type="button" className="demo-chip" onClick={() => fillDemo('admin', 'admin123')}>
                                        🏛️ HOD (admin)
                                    </button>
                                    <button type="button" className="demo-chip" onClick={() => fillDemo('uday', '123')}>
                                        👨‍🏫 Faculty (uday)
                                    </button>
                                    <button type="button" className="demo-chip" onClick={() => fillDemo('student', '123')}>
                                        🎒 Student (student)
                                    </button>
                                </div>
                            </div>
                        </form>
                    )}

                    {mode === 'register' && (
                        <form onSubmit={handleRegister}>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={lblStyle}>EMAIL / USERNAME</label>
                                <input
                                    type="text"
                                    className="login-input"
                                    placeholder="prof@university.edu"
                                    value={regForm.username}
                                    onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={lblStyle}>FULL NAME</label>
                                <input
                                    type="text"
                                    className="login-input"
                                    placeholder="Dr. Kavya Rao"
                                    value={regForm.fullName}
                                    onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="modal-grid-2" style={{ marginBottom: '12px' }}>
                                <div>
                                    <label style={lblStyle}>DEPARTMENT</label>
                                    <select
                                        className="login-input"
                                        value={regForm.department}
                                        onChange={(e) => setRegForm({ ...regForm, department: e.target.value })}
                                    >
                                        <option value="Computer Science">Computer Science</option>
                                        <option value="Artificial Intelligence">Artificial Intelligence</option>
                                        <option value="Information Technology">Information Technology</option>
                                        <option value="Data Science">Data Science</option>
                                    </select>
                                </div>
                                <div>
                                    <label style={lblStyle}>ACADEMIC ROLE</label>
                                    <select
                                        className="login-input"
                                        value={regForm.role}
                                        onChange={(e) => {
                                            const nextRole = e.target.value;
                                            setRegForm({
                                                ...regForm,
                                                role: nextRole,
                                                section: nextRole === 'STUDENT' ? (regForm.section || 'Group A') : '',
                                            });
                                        }}
                                    >
                                        <option value="STUDENT">🎒 Student</option>
                                        <option value="PROFESSOR">👨‍🏫 Professor / Faculty</option>
                                        <option value="HOD">🏛️ HOD / Admin</option>
                                    </select>
                                </div>
                            </div>
                            <div className="modal-grid-2" style={{ marginBottom: '12px' }}>
                                <div>
                                    <label style={lblStyle}>PHONE NUMBER</label>
                                    <input
                                        type="tel"
                                        className="login-input"
                                        placeholder="+91 98765 43210"
                                        value={regForm.mobile}
                                        onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value })}
                                    />
                                </div>
                                {regForm.role === 'STUDENT' ? (
                                    <div>
                                        <label style={lblStyle}>SECTION / BATCH (STUDENT GROUP)</label>
                                        <select
                                            className="login-input"
                                            value={regForm.section || 'Group A'}
                                            onChange={(e) => setRegForm({ ...regForm, section: e.target.value })}
                                        >
                                            <option value="Group A">Group A</option>
                                            <option value="Group B">Group B</option>
                                            <option value="Group C">Group C</option>
                                        </select>
                                    </div>
                                ) : (
                                    <div>
                                        <label style={lblStyle}>ACCESS SCOPE</label>
                                        <div
                                            className="login-input"
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                fontSize: '12px',
                                                color: regForm.role === 'HOD' ? '#fde68a' : '#bae6fd',
                                                background: regForm.role === 'HOD' ? 'rgba(217, 119, 6, 0.16)' : 'rgba(37, 99, 235, 0.16)',
                                            }}
                                        >
                                            {regForm.role === 'HOD'
                                                ? '🏛️ Admin Governance (No Student Group)'
                                                : '👨‍🏫 Faculty Portal (No Student Group)'}
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={lblStyle}>PASSWORD</label>
                                <PasswordInput
                                    className="login-input"
                                    placeholder="Create a strong password"
                                    value={regForm.password}
                                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                                    required
                                />
                            </div>
                            <button type="submit" disabled={loading} className="btn btn-emerald" style={{ width: '100%', padding: '12px' }}>
                                {loading ? 'Creating Account…' : 'Register Academic Account'}
                            </button>
                            <div style={{ textAlign: 'center', marginTop: '14px' }}>
                                <button type="button" onClick={() => go('login')} style={{ ...linkBtn, color: '#94a3b8' }}>
                                    ← Back to Sign In
                                </button>
                            </div>
                        </form>
                    )}

                    {mode === 'verify' && (
                        <form onSubmit={handleVerifyOtp}>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={lblStyle}>EMAIL / USERNAME</label>
                                <input
                                    className="login-input"
                                    placeholder="Enter registered email (e.g. yourname@gmail.com)"
                                    value={verifyForm.username}
                                    onChange={(e) => setVerifyForm({ ...verifyForm, username: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={lblStyle}>6-DIGIT OTP CODE</label>
                                <input
                                    className="login-input"
                                    placeholder="Enter 6-digit OTP from email"
                                    maxLength={6}
                                    value={verifyForm.code}
                                    onChange={(e) => setVerifyForm({ ...verifyForm, code: e.target.value })}
                                    required
                                />
                            </div>
                            <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%', padding: '12px' }}>
                                {loading ? 'Verifying…' : 'Verify Email OTP'}
                            </button>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px' }}>
                                <button type="button" onClick={handleResendOtp} style={linkBtn}>
                                    Resend OTP
                                </button>
                                <button type="button" onClick={() => go('login')} style={{ ...linkBtn, color: '#94a3b8' }}>
                                    ← Back to Sign In
                                </button>
                            </div>
                        </form>
                    )}

                    {mode === 'forgot' && (
                        <form onSubmit={handleForgotRequest}>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={lblStyle}>REGISTERED EMAIL / USERNAME</label>
                                <input
                                    className="login-input"
                                    placeholder="e.g. n.udaykumar2005@gmail.com"
                                    value={resetForm.username}
                                    onChange={(e) => setResetForm({ ...resetForm, username: e.target.value })}
                                    required
                                />
                            </div>
                            <button type="submit" disabled={loading} className="btn btn-amber" style={{ width: '100%', padding: '12px' }}>
                                {loading ? 'Sending Reset OTP…' : 'Send Password Reset OTP to Email'}
                            </button>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px' }}>
                                <button type="button" onClick={() => go('reset')} style={linkBtn}>
                                    Already have OTP?
                                </button>
                                <button type="button" onClick={() => go('login')} style={{ ...linkBtn, color: '#94a3b8' }}>
                                    ← Back to Sign In
                                </button>
                            </div>
                        </form>
                    )}

                    {mode === 'reset' && (
                        <form onSubmit={handleResetPassword}>
                            <div style={{ marginBottom: '11px' }}>
                                <label style={lblStyle}>EMAIL / USERNAME</label>
                                <input
                                    className="login-input"
                                    placeholder="e.g. n.udaykumar2005@gmail.com"
                                    value={resetForm.username}
                                    onChange={(e) => setResetForm({ ...resetForm, username: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '11px' }}>
                                <label style={lblStyle}>6-DIGIT RESET OTP</label>
                                <input
                                    className="login-input"
                                    placeholder="Enter 6-digit OTP from email"
                                    maxLength={6}
                                    value={resetForm.code}
                                    onChange={(e) => setResetForm({ ...resetForm, code: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '11px' }}>
                                <label style={lblStyle}>NEW PASSWORD</label>
                                <PasswordInput
                                    className="login-input"
                                    placeholder="Enter new password"
                                    value={resetForm.newPassword}
                                    onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={lblStyle}>CONFIRM NEW PASSWORD</label>
                                <PasswordInput
                                    className="login-input"
                                    placeholder="Re-enter new password"
                                    value={resetForm.confirmPassword}
                                    onChange={(e) => setResetForm({ ...resetForm, confirmPassword: e.target.value })}
                                    required
                                />
                            </div>
                            <button type="submit" disabled={loading} className="btn btn-emerald" style={{ width: '100%', padding: '12px' }}>
                                {loading ? 'Updating Password…' : 'Reset Password & Sign In'}
                            </button>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px' }}>
                                <button type="button" onClick={() => go('forgot')} style={linkBtn}>
                                    Resend Reset OTP
                                </button>
                                <button type="button" onClick={() => go('login')} style={{ ...linkBtn, color: '#94a3b8' }}>
                                    ← Back to Sign In
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </section>
        </div>
    );
}

const lblStyle = {
    display: 'block',
    fontSize: '10.5px',
    color: '#cbd5e1',
    marginBottom: '6px',
    fontWeight: '700',
    letterSpacing: '0.06em',
};

const linkBtn = {
    background: 'none',
    border: 'none',
    color: '#60a5fa',
    cursor: 'pointer',
    fontSize: '12.5px',
    fontWeight: '600',
    padding: 0,
};
