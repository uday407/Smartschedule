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
    const [darkMode, setDarkMode] = useState(() => localStorage.getItem('ss_theme') === 'dark');
    const [campusConfig, setCampusConfig] = useState({
        departments: ['Computer Science', 'Artificial Intelligence', 'Information Technology', 'Data Science'],
        groups: ['Group A', 'Group B', 'Group C'],
    });
    const [quickSearchOpen, setQuickSearchOpen] = useState(false);
    const [quickQuery, setQuickQuery] = useState('');
    const [quickSchedules, setQuickSchedules] = useState([]);
    const [quickRooms, setQuickRooms] = useState([]);
    const notifRef = useRef(null);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
        localStorage.setItem('ss_theme', darkMode ? 'dark' : 'light');
    }, [darkMode]);

    const fetchCampusConfig = useCallback(async () => {
        try {
            const res = await api.get('/api/campus-config');
            if (res.data?.departments && res.data?.groups) {
                setCampusConfig(res.data);
            }
        } catch {
            // keep defaults
        }
    }, []);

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
        fetchCampusConfig();
    }, [fetchCampusConfig, refreshKey]);

    useEffect(() => {
        if (!user || !token) return;
        fetchNotifications();
        fetchPendingCount();
    }, [user, token, fetchNotifications, fetchPendingCount, refreshKey]);

    const openQuickSearch = useCallback(async () => {
        setQuickSearchOpen(true);
        setQuickQuery('');
        try {
            const [sRes, rRes] = await Promise.all([api.get('/api/schedules'), api.get('/api/rooms')]);
            setQuickSchedules(Array.isArray(sRes.data) ? sRes.data : []);
            setQuickRooms(Array.isArray(rRes.data) ? rRes.data : []);
        } catch {
            // ignore
        }
    }, []);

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
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (user && token) openQuickSearch();
                return;
            }
            if (e.key === 'Escape') {
                setShowNotif(false);
                setSidebarOpen(false);
                setQuickSearchOpen(false);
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
                    <button
                        type="button"
                        className="search-trigger-btn"
                        onClick={openQuickSearch}
                        title="Quick Search (Ctrl+K)"
                        aria-label="Quick Search"
                    >
                        🔍 <span className="live-pill-text">Search</span> <span className="kbd-hint">Ctrl+K</span>
                    </button>

                    <button
                        type="button"
                        className="theme-toggle-btn"
                        onClick={() => setDarkMode((d) => !d)}
                        title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                        aria-label="Toggle Dark Mode"
                    >
                        {darkMode ? '☀️' : '🌙'}
                    </button>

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

                <main id="main-content" className={`main-content page-theme-${view}`} tabIndex={-1}>
                    {view === 'analytics' && <AnalyticsView user={user} onNavigate={navigate} refreshKey={refreshKey} />}
                    {view === 'timetable' && <TimetableManagerView user={user} refreshKey={refreshKey} campusConfig={campusConfig} />}
                    {view === 'approval' && user.role === 'HOD' && <ApprovalWorkflowView refreshKey={refreshKey} />}
                    {view === 'ai' && <AIGeneratorView user={user} refreshKey={refreshKey} />}
                    {view === 'rooms' && <RoomsView user={user} refreshKey={refreshKey} />}
                    {view === 'audit' && user.role === 'HOD' && <AuditLogView refreshKey={refreshKey} />}
                    {view === 'adminUsers' && user.role === 'HOD' && (
                        <AdminUsersView user={user} refreshKey={refreshKey} campusConfig={campusConfig} onCampusConfigUpdated={fetchCampusConfig} />
                    )}
                    {view === 'password' && <SecurityView user={user} onUserUpdate={handleUserUpdate} campusConfig={campusConfig} />}

                    <footer className="app-footer no-print">
                        <span><strong>SmartScheduler-Plus</strong> • Academic Timetable &amp; Campus AI Platform</span>
                        <span>Developed by <strong style={{ color: '#1d4ed8' }}>NALLA UDAYKUMAR</strong></span>
                    </footer>
                </main>
            </div>

            {/* Global Quick Search Modal (Ctrl+K) */}
            {quickSearchOpen && (
                <div className="modal-backdrop" onClick={() => setQuickSearchOpen(false)}>
                    <div className="modal-card" style={{ maxWidth: '580px' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                            <h3 style={{ fontSize: '16px' }}>🔍 Global Campus Quick Search</h3>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setQuickSearchOpen(false)}>Esc</button>
                        </div>
                        <input
                            className="input-base"
                            autoFocus
                            placeholder="Search subjects, faculty, rooms, or pages (e.g. Timetable, Lab A, AI)…"
                            value={quickQuery}
                            onChange={(e) => setQuickQuery(e.target.value)}
                            style={{ marginBottom: '14px' }}
                        />
                        <div style={{ display: 'grid', gap: '8px', maxHeight: '340px', overflowY: 'auto' }}>
                            {[
                                { label: '📊 Campus Dashboard', v: 'analytics', roles: ['HOD', 'PROFESSOR', 'STUDENT'] },
                                { label: '📅 Master Timetable', v: 'timetable', roles: ['HOD', 'PROFESSOR', 'STUDENT'] },
                                { label: '🏛️ Smart Classrooms', v: 'rooms', roles: ['HOD', 'PROFESSOR', 'STUDENT'] },
                                { label: '🤖 AI Academic Studio', v: 'ai', roles: ['HOD', 'PROFESSOR', 'STUDENT'] },
                                { label: '⏳ Approval Queue', v: 'approval', roles: ['HOD'] },
                                { label: '📜 Audit Trail', v: 'audit', roles: ['HOD'] },
                                { label: '👑 Admin & Users Governance', v: 'adminUsers', roles: ['HOD'] },
                                { label: '👤 My Profile & Security', v: 'password', roles: ['HOD', 'PROFESSOR', 'STUDENT'] },
                            ]
                                .filter((p) => p.roles.includes(user.role))
                                .filter((p) => !quickQuery || p.label.toLowerCase().includes(quickQuery.toLowerCase()))
                                .map((p) => (
                                    <button
                                        key={p.v}
                                        type="button"
                                        className="quick-tile"
                                        style={{ justifyContent: 'space-between' }}
                                        onClick={() => { navigate(p.v); setQuickSearchOpen(false); }}
                                    >
                                        <strong style={{ fontSize: '13px' }}>{p.label}</strong>
                                        <span className="badge badge-blue">Jump</span>
                                    </button>
                                ))}

                            {quickQuery.trim() && quickSchedules
                                .filter((s) => {
                                    const q = quickQuery.toLowerCase();
                                    return (
                                        (s.subject || '').toLowerCase().includes(q) ||
                                        (s.courseCode || '').toLowerCase().includes(q) ||
                                        (s.professorName || '').toLowerCase().includes(q) ||
                                        (s.roomNumber || '').toLowerCase().includes(q)
                                    );
                                })
                                .slice(0, 5)
                                .map((s) => (
                                    <button
                                        key={`qs-${s.id}`}
                                        type="button"
                                        className="quick-tile"
                                        style={{ justifyContent: 'space-between' }}
                                        onClick={() => { navigate('timetable'); setQuickSearchOpen(false); }}
                                    >
                                        <div style={{ textAlign: 'left' }}>
                                            <strong style={{ fontSize: '13px' }}>📅 {s.courseCode ? `${s.courseCode} • ` : ''}{s.subject}</strong>
                                            <div style={{ fontSize: '11.5px', color: '#64748b' }}>
                                                {s.day} @ {s.time} • {s.roomNumber} • {s.professorName}
                                            </div>
                                        </div>
                                        <span className="badge badge-violet">{s.groupName}</span>
                                    </button>
                                ))}

                            {quickQuery.trim() && quickRooms
                                .filter((r) => (r.roomNumber || '').toLowerCase().includes(quickQuery.toLowerCase())
                                    || (r.building || '').toLowerCase().includes(quickQuery.toLowerCase()))
                                .slice(0, 4)
                                .map((r) => (
                                    <button
                                        key={`qr-${r.id}`}
                                        type="button"
                                        className="quick-tile"
                                        style={{ justifyContent: 'space-between' }}
                                        onClick={() => { navigate('rooms'); setQuickSearchOpen(false); }}
                                    >
                                        <div style={{ textAlign: 'left' }}>
                                            <strong style={{ fontSize: '13px' }}>🏛️ {r.roomNumber} ({r.building})</strong>
                                            <div style={{ fontSize: '11.5px', color: '#64748b' }}>{r.roomType} • Capacity {r.capacity}</div>
                                        </div>
                                        <span className={`badge ${r.isAvailable ? 'badge-green' : 'badge-red'}`}>
                                            {r.isAvailable ? 'Active' : 'Maintenance'}
                                        </span>
                                    </button>
                                ))}
                        </div>
                    </div>
                </div>
            )}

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
