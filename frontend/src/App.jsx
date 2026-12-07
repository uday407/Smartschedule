import React, { useState, useEffect, useRef, useCallback } from 'react';
import api, { API_BASE_URL, getStoredToken, getStoredUser, subscribeRealtimeEvents } from './services/api';
import { ToastProvider, useToast } from './components/ToastContext';
import LoginView from './components/LoginView';
import AnalyticsView from './components/AnalyticsView';
import TimetableManagerView from './components/TimetableManagerView';
import ApprovalWorkflowView from './components/ApprovalWorkflowView';
import AIGeneratorView from './components/AIGeneratorView';
import RoomsView from './components/RoomsView';
import AuditLogView from './components/AuditLogView';
import SecurityView from './components/SecurityView';
import AdminUsersView from './components/AdminUsersView';

function AppContent() {
    const { showToast } = useToast();
    const [token, setToken] = useState(getStoredToken);
    const [user, setUser] = useState(getStoredUser);
    const [view, setView] = useState('analytics');
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [pendingCount, setPendingCount] = useState(0);
    const [showNotif, setShowNotif] = useState(false);
    const [liveStatus, setLiveStatus] = useState('CONNECTING');
    const [refreshKey, setRefreshKey] = useState(0);
    const notifRef = useRef(null);

    const fetchNotifications = useCallback(async () => {
        if (!user) return;
        try {
            const res = await api.get(`/api/notifications?username=${encodeURIComponent(user.username || 'admin')}`);
            setNotifications(Array.isArray(res.data) ? res.data : []);
        } catch {
            // non-blocking
        }
    }, [user]);

    const fetchPendingCount = useCallback(async () => {
        if (!user || user.role !== 'HOD') return;
        try {
            const res = await api.get('/api/schedules/pending');
            setPendingCount(Array.isArray(res.data) ? res.data.length : 0);
        } catch {
            // non-blocking
        }
    }, [user]);

    useEffect(() => {
        if (!user || !token) return;
        fetchNotifications();
        fetchPendingCount();
    }, [user, token, fetchNotifications, fetchPendingCount, refreshKey]);

    // Real-time SSE live synchronization
    useEffect(() => {
        if (!user || !token) return undefined;
        const unsubscribe = subscribeRealtimeEvents(
            (eventType, payload) => {
                setRefreshKey((k) => k + 1);
                if (eventType === 'NOTIFICATION' && payload?.title) {
                    showToast(`${payload.title}: ${payload.message || ''}`, 'info');
                } else if (eventType === 'AI_GENERATED') {
                    showToast(`AI Engine added ${payload?.generatedCount || ''} new class slot(s)!`, 'success');
                } else if (eventType === 'SCHEDULE_STATUS_CHANGED') {
                    showToast(`Timetable "${payload?.subject || ''}" updated to ${payload?.status || ''}`, 'info');
                }
            },
            (status) => setLiveStatus(status)
        );
        return unsubscribe;
    }, [user, token, showToast]);

    // Close notification dropdown / mobile sidebar on outside click or Escape key
    useEffect(() => {
        const handler = (e) => {
            if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotif(false);
        };
        const keyHandler = (e) => {
            if (e.key === 'Escape') {
                setShowNotif(false);
                setSidebarOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        document.addEventListener('keydown', keyHandler);
        return () => {
            document.removeEventListener('mousedown', handler);
            document.removeEventListener('keydown', keyHandler);
        };
    }, []);

    const navigate = (v) => {
        setView(v);
        setSidebarOpen(false);
    };

    const handleLogin = (authData) => {
        localStorage.setItem('token', authData.token);
        if (authData.refreshToken) localStorage.setItem('refreshToken', authData.refreshToken);
        const u = {
            username: authData.username,
            fullName: authData.fullName,
            role: authData.role,
            department: authData.department,
            mobile: authData.mobile,
            email: authData.email,
            section: authData.section,
            emailVerified: authData.emailVerified,
        };
        localStorage.setItem('user', JSON.stringify(u));
        setToken(authData.token);
        setUser(u);
        setView('analytics');
        showToast(`Welcome, ${u.fullName}!`, 'success');
    };

    const handleUserUpdate = useCallback((updatedFields) => {
        setUser((prev) => {
            const next = { ...prev, ...updatedFields };
            localStorage.setItem('user', JSON.stringify(next));
            return next;
        });
    }, []);

    const handleLogout = async () => {
        try {
            if (user?.username) await api.post('/api/auth/logout', { username: user.username });
        } catch {
            // ignore
        }
        localStorage.removeItem('token');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        setToken(null);
        setUser(null);
    };

    const markNotifRead = async (id) => {
        try {
            await api.put(`/api/notifications/${id}/read`);
            setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
        } catch {
            // ignore
        }
    };

    const markAllRead = async () => {
        try {
            await api.put(`/api/notifications/read-all?username=${encodeURIComponent(user.username || 'admin')}`);
            setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        } catch {
            // ignore
        }
    };

    if (!user || !token) return <LoginView onLogin={handleLogin} />;

    const notifList = Array.isArray(notifications) ? notifications : [];
    const unread = notifList.filter((n) => !n.isRead).length;
    const roleColor = user.role === 'HOD' ? '#10b981' : user.role === 'STUDENT' ? '#f59e0b' : '#3b82f6';
    const roleTitle = user.role === 'HOD' ? 'HOD / Dean' : user.role === 'STUDENT' ? 'Student' : 'Faculty';

    return (
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
            <a href="#main-content" className="skip-link">Skip to main content</a>
            {/* NAVBAR */}
            <header className="navbar">
                <div className="navbar-brand">
                    <button className="hamburger" onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle navigation menu">
                        ☰
                    </button>
                    <div className="navbar-logo">🎓</div>
                    <div>
                        <div className="navbar-title">
                            SmartScheduler-Plus <span className="edu-pill">NALLA UDAYKUMAR</span>
                        </div>
                        <div className="navbar-subtitle">{user.department || 'Computer Science'} • Academic Campus Portal</div>
                    </div>
                </div>

                <div className="navbar-actions">
                    <div className={`live-pill ${liveStatus !== 'LIVE' ? 'reconnecting' : ''}`} title="Real-time Server-Sent Events connection">
                        <span className="live-dot" />
                        <span className="live-pill-text">{liveStatus === 'LIVE' ? 'Live Sync' : 'Syncing…'}</span>
                    </div>

                    <a href={`${API_BASE_URL}/swagger-ui/index.html`} target="_blank" rel="noreferrer" className="navbar-api-link">
                        📜 OpenAPI
                    </a>

                    <div style={{ position: 'relative' }} ref={notifRef}>
                        <button className="notif-btn" onClick={() => setShowNotif((o) => !o)} aria-label="Notifications">
                            🔔 {unread > 0 && <span className="notif-badge">{unread}</span>}
                        </button>
                        {showNotif && (
                            <div className="notif-dropdown">
                                <div className="notif-header">
                                    <strong style={{ fontSize: '13px' }}>Campus Alerts ({notifList.length})</strong>
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                        {unread > 0 && (
                                            <button onClick={markAllRead} style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}>
                                                Mark all read
                                            </button>
                                        )}
                                        <button onClick={() => setShowNotif(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '15px' }}>✕</button>
                                    </div>
                                </div>
                                <div className="notif-list">
                                    {notifList.length === 0 ? (
                                        <p style={{ fontSize: '12px', color: '#94a3b8', textAlign: 'center', padding: '14px' }}>No campus notifications yet.</p>
                                    ) : (
                                        notifList.map((n) => (
                                            <div
                                                key={n.id}
                                                className="notif-item"
                                                onClick={() => markNotifRead(n.id)}
                                                style={{ background: n.isRead ? '#ffffff' : '#eff6ff' }}
                                            >
                                                <div className="notif-item-title">{n.title}</div>
                                                <div className="notif-item-msg">{n.message}</div>
                                                <div className="notif-item-time">
                                                    {new Date(n.createdAt).toLocaleTimeString()} {!n.isRead && '• Unread'}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="navbar-user">
                        <div className="navbar-avatar">{(user.fullName || 'U').charAt(0)}</div>
                        <div className="navbar-user-info">
                            <div className="navbar-user-name">{user.fullName}</div>
                            <div className="navbar-user-role">
                                <span className="navbar-user-dot" style={{ background: roleColor }} />
                                {roleTitle}
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            {/* BODY */}
            <div className="app-body">
                <div className={`sidebar-overlay${sidebarOpen ? ' open' : ''}`} onClick={() => setSidebarOpen(false)} />

                <aside className={`sidebar${sidebarOpen ? ' open' : ''}`}>
                    <div className="sidebar-section-label">Academic Workspace</div>
                    <NavBtn icon="📊" label="Campus Dashboard" active={view === 'analytics'} onClick={() => navigate('analytics')} />
                    <NavBtn icon="📅" label="Master Timetable" active={view === 'timetable'} onClick={() => navigate('timetable')} />
                    <NavBtn icon="🏛️" label="Smart Classrooms" active={view === 'rooms'} onClick={() => navigate('rooms')} />

                    <div className="sidebar-section-label">AI &amp; Governance</div>
                    <NavBtn icon="🤖" label="AI Academic Studio" active={view === 'ai'} onClick={() => navigate('ai')} badge="AI" badgeCls="ai" />
                    {user.role === 'HOD' && (
                        <NavBtn
                            icon="⏳"
                            label="Approval Queue"
                            active={view === 'approval'}
                            onClick={() => navigate('approval')}
                            badge={pendingCount > 0 ? String(pendingCount) : 'HOD'}
                            badgeCls={pendingCount > 0 ? 'count' : ''}
                        />
                    )}
                    {user.role === 'HOD' && <NavBtn icon="📜" label="Audit Trail" active={view === 'audit'} onClick={() => navigate('audit')} badge="HOD" />}
                    {user.role === 'HOD' && <NavBtn icon="👑" label="Admin & Users" active={view === 'adminUsers'} onClick={() => navigate('adminUsers')} badge="ALL" badgeCls="ai" />}

                    <div className="sidebar-section-label">Account</div>
                    <NavBtn icon="👤" label="My Profile & Security" active={view === 'password'} onClick={() => navigate('password')} />

                    <div className="sidebar-campus-card">
                        <div style={{ fontWeight: 700, marginBottom: '3px' }}>🎓 SmartScheduler-Plus</div>
                        <div style={{ color: '#fde68a', fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
                            by NALLA UDAYKUMAR
                        </div>
                        <div style={{ color: '#c7d2fe', fontSize: '11px' }}>
                            Zero-clash guard &amp; real-time campus SSE sync enabled.
                        </div>
                    </div>

                    <div className="sidebar-footer">
                        <button className="logout-btn" onClick={handleLogout}>
                            🚪 Sign Out
                        </button>
                    </div>
                </aside>

                <main id="main-content" className="main-content" tabIndex={-1}>
                    {view === 'analytics' && <AnalyticsView user={user} onNavigate={navigate} refreshKey={refreshKey} />}
                    {view === 'timetable' && <TimetableManagerView user={user} refreshKey={refreshKey} />}
                    {view === 'approval' && user.role === 'HOD' && <ApprovalWorkflowView refreshKey={refreshKey} />}
                    {view === 'ai' && <AIGeneratorView user={user} refreshKey={refreshKey} />}
                    {view === 'rooms' && <RoomsView user={user} refreshKey={refreshKey} />}
                    {view === 'audit' && user.role === 'HOD' && <AuditLogView refreshKey={refreshKey} />}
                    {view === 'adminUsers' && user.role === 'HOD' && <AdminUsersView user={user} refreshKey={refreshKey} />}
                    {view === 'password' && <SecurityView user={user} onUserUpdate={handleUserUpdate} />}

                    <footer className="app-footer no-print">
                        <span><strong>SmartScheduler-Plus</strong> • Academic Timetable &amp; Campus AI Platform</span>
                        <span>Developed by <strong style={{ color: '#1d4ed8' }}>NALLA UDAYKUMAR</strong></span>
                    </footer>
                </main>
            </div>

            {/* Mobile App Bottom Navigation */}
            <nav className="mobile-bottom-nav no-print" aria-label="Mobile quick navigation">
                <button className={`mobile-nav-item${view === 'analytics' ? ' active' : ''}`} onClick={() => navigate('analytics')}>
                    <span>📊</span>
                    <span>Dashboard</span>
                </button>
                <button className={`mobile-nav-item${view === 'timetable' ? ' active' : ''}`} onClick={() => navigate('timetable')}>
                    <span>📅</span>
                    <span>Timetable</span>
                </button>
                <button className={`mobile-nav-item${view === 'ai' ? ' active' : ''}`} onClick={() => navigate('ai')}>
                    <span>🤖</span>
                    <span>AI Studio</span>
                </button>
                <button className={`mobile-nav-item${view === 'rooms' ? ' active' : ''}`} onClick={() => navigate('rooms')}>
                    <span>🏛️</span>
                    <span>Rooms</span>
                </button>
            </nav>
        </div>
    );
}

function NavBtn({ icon, label, active, onClick, badge, badgeCls = '' }) {
    return (
        <button
            className={`sidebar-nav-btn${active ? ' active' : ''}`}
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
        >
            <span className="btn-icon">{icon}</span>
            <span className="btn-label">{label}</span>
            {badge && <span className={`btn-badge ${badgeCls}`}>{badge}</span>}
        </button>
    );
}

export default function App() {
    return (
        <ToastProvider>
            <AppContent />
        </ToastProvider>
    );
}
