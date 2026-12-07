import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SLOTS = ['09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '02:00 PM', '03:00 PM'];

export default function AnalyticsView({ user, onNavigate, refreshKey }) {
    const [stats, setStats] = useState({
        totalSchedules: 0,
        publishedCount: 0,
        pendingCount: 0,
        totalProfessors: 0,
        totalRooms: 0,
        availableRooms: 0,
        roomUtilizationPercent: 0,
        clashFreeScore: 100,
        dayStats: {},
        subjectStats: {},
        facultyWorkload: {},
        dayTimeMatrix: {},
    });
    const [todayClasses, setTodayClasses] = useState([]);
    const [allSchedules, setAllSchedules] = useState([]);
    const [now, setNow] = useState(new Date());

    const loadData = useCallback(async () => {
        try {
            const [analyticsRes, schedRes] = await Promise.all([
                api.get('/api/analytics'),
                api.get('/api/schedules'),
            ]);
            setStats(analyticsRes.data || {});
            const weekday = new Date().toLocaleDateString('en-US', { weekday: 'long' });
            const targetDay = DAYS.includes(weekday) ? weekday : 'Monday';
            const list = Array.isArray(schedRes.data) ? schedRes.data : [];
            setAllSchedules(list);
            setTodayClasses(
                list.filter((s) => s.day === targetDay && s.status !== 'REJECTED').slice(0, 6)
            );
        } catch {
            // handled gracefully
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData, refreshKey]);

    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);

    const weekdayLabel = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const hour = now.getHours();
    const currentPeriod =
        hour >= 9 && hour < 10 ? 'Period 1 (09:00 AM)'
        : hour >= 10 && hour < 11 ? 'Period 2 (10:00 AM)'
        : hour >= 11 && hour < 12 ? 'Period 3 (11:00 AM)'
        : hour >= 12 && hour < 13 ? 'Period 4 (12:00 PM)'
        : hour >= 14 && hour < 15 ? 'Period 5 (02:00 PM)'
        : hour >= 15 && hour < 16 ? 'Period 6 (03:00 PM)'
        : 'Campus After-Hours • Open Study';
    const maxDayVal = Math.max(1, ...DAYS.map((d) => stats.dayStats?.[d] || 0));
    const subjectEntries = Object.entries(stats.subjectStats || {}).slice(0, 5);
    const maxSubjVal = Math.max(1, ...subjectEntries.map(([, v]) => v));
    const facultyEntries = Object.entries(stats.facultyWorkload || {}).slice(0, 6);
    const maxFacultyVal = Math.max(1, ...facultyEntries.map(([, v]) => v));

    const slotToMins = (t = '') => {
        const m = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
        if (!m) return 0;
        let h = Number(m[1]) % 12;
        if (m[3].toUpperCase() === 'PM') h += 12;
        return h * 60 + Number(m[2]);
    };

    const nextClassInfo = (() => {
        const nowDay = now.toLocaleDateString('en-US', { weekday: 'long' });
        const nowMins = now.getHours() * 60 + now.getMinutes();
        const relevant = allSchedules
            .filter((s) => s.status === 'PUBLISHED')
            .filter((s) => {
                if (user.role === 'STUDENT' && user.section) return s.groupName === user.section;
                if (user.role === 'PROFESSOR' && user.fullName) {
                    return (s.professorName || '').toLowerCase().includes(user.fullName.toLowerCase());
                }
                return true;
            });
        if (relevant.length === 0) return null;

        const todays = relevant
            .filter((s) => s.day === nowDay)
            .sort((a, b) => slotToMins(a.time) - slotToMins(b.time));

        const ongoing = todays.find((s) => {
            const st = slotToMins(s.time);
            return nowMins >= st && nowMins < st + 60;
        });
        if (ongoing) {
            return { session: ongoing, badge: '🟢 LIVE NOW', eta: `${slotToMins(ongoing.time) + 60 - nowMins}m remaining` };
        }
        const upcomingToday = todays.find((s) => slotToMins(s.time) > nowMins);
        if (upcomingToday) {
            const diff = slotToMins(upcomingToday.time) - nowMins;
            const hrs = Math.floor(diff / 60);
            const mins = diff % 60;
            return {
                session: upcomingToday,
                badge: '⏰ UP NEXT TODAY',
                eta: hrs > 0 ? `Starts in ${hrs}h ${mins}m` : `Starts in ${mins} min${mins === 1 ? '' : 's'}`,
            };
        }
        const sortedWeek = [...relevant].sort(
            (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || slotToMins(a.time) - slotToMins(b.time)
        );
        return sortedWeek[0] ? { session: sortedWeek[0], badge: '📅 NEXT SCHEDULED', eta: `${sortedWeek[0].day} @ ${sortedWeek[0].time}` } : null;
    })();

    return (
        <div>
            {/* Academic Hero Banner */}
            <div className="hero-banner">
                <div style={{ maxWidth: '640px', position: 'relative', zIndex: 1 }}>
                    <div className="hero-chip">
                        🎓 {user.department || 'Computer Science'} • {weekdayLabel} ({timeLabel}) • 🔔 {currentPeriod}
                    </div>
                    <h2 style={{ fontSize: 'clamp(20px, 3vw, 28px)', marginBottom: '6px' }}>
                        Welcome back, {user.fullName}
                    </h2>
                    <p style={{ color: '#dbeafe', fontSize: '13.5px', lineHeight: 1.5 }}>
                        {user.role === 'HOD'
                            ? `Department command view: ${stats.publishedCount || 0} published classes, ${stats.pendingCount || 0} pending approvals, and ${stats.clashFreeScore ?? 100}% clash-free integrity.`
                            : user.role === 'STUDENT'
                            ? `Stay on top of your weekly lectures, lab sessions, and real-time classroom updates.`
                            : `Your faculty workspace: review teaching schedules, request new slots, or query the AI Campus Copilot.`}
                    </p>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
                    <button className="btn btn-outline" style={{ background: 'rgba(255,255,255,0.14)', color: 'white', borderColor: 'rgba(255,255,255,0.32)' }} onClick={() => onNavigate('timetable')}>
                        📅 Open Timetable Grid
                    </button>
                    <button className="btn btn-amber" onClick={() => onNavigate('ai')}>
                        🤖 Launch AI Studio
                    </button>
                </div>
            </div>

            {/* My Next Class Live Countdown Widget */}
            {nextClassInfo && (
                <div className="next-class-banner">
                    <div>
                        <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em', color: '#a7f3d0', marginBottom: '4px' }}>
                            {nextClassInfo.badge} • {nextClassInfo.eta}
                        </div>
                        <div style={{ fontSize: '16px', fontWeight: 800 }}>
                            {nextClassInfo.session.courseCode ? `${nextClassInfo.session.courseCode} • ` : ''}
                            {nextClassInfo.session.subject}
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#d1fae5', marginTop: '3px' }}>
                            📍 {nextClassInfo.session.roomNumber} • 👨‍🏫 {nextClassInfo.session.professorName} • 🏷️ {nextClassInfo.session.groupName}
                        </div>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm" style={{ background: 'rgba(255,255,255,0.16)', color: '#ffffff', borderColor: 'rgba(255,255,255,0.35)' }} onClick={() => onNavigate('timetable')}>
                        View Full Schedule →
                    </button>
                </div>
            )}

            {/* Academic Quick-Launch Strip */}
            <div className="quick-strip">
                <button className="quick-tile" onClick={() => onNavigate('timetable')}>
                    <span className="stat-icon-box" style={{ background: '#dbeafe' }}>📅</span>
                    <div>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>Weekly Timetable</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>View &amp; manage periods</div>
                    </div>
                </button>
                <button className="quick-tile" onClick={() => onNavigate('ai')}>
                    <span className="stat-icon-box" style={{ background: '#ede9fe' }}>🤖</span>
                    <div>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>AI Campus Copilot</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>Ask free rooms &amp; slots</div>
                    </div>
                </button>
                <button className="quick-tile" onClick={() => onNavigate('rooms')}>
                    <span className="stat-icon-box" style={{ background: '#d1fae5' }}>🏛️</span>
                    <div>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>Smart Classrooms</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{stats.availableRooms || 0} active halls &amp; labs</div>
                    </div>
                </button>
                <button className="quick-tile" onClick={() => onNavigate(user.role === 'HOD' ? 'approval' : 'password')}>
                    <span className="stat-icon-box" style={{ background: '#fef3c7' }}>{user.role === 'HOD' ? '⏳' : '🔒'}</span>
                    <div>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>{user.role === 'HOD' ? 'Approval Queue' : 'Profile & Security'}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{user.role === 'HOD' ? `${stats.pendingCount || 0} awaiting review` : 'OTP & password tools'}</div>
                    </div>
                </button>
            </div>

            {/* Real-time KPI Row */}
            <div className="stats-grid">
                <StatCard
                    title="WEEKLY SESSIONS"
                    value={stats.totalSchedules || 0}
                    subtitle={`${stats.publishedCount || 0} published • ${stats.pendingCount || 0} pending`}
                    color="#2563eb"
                    bg="#eff6ff"
                    icon="📚"
                />
                <StatCard
                    title="ACTIVE FACULTY"
                    value={stats.totalProfessors || 0}
                    subtitle="Verified teaching staff"
                    color="#059669"
                    bg="#ecfdf5"
                    icon="👨‍🏫"
                />
                <StatCard
                    title="ROOM UTILIZATION"
                    value={`${stats.roomUtilizationPercent ?? 0}%`}
                    subtitle={`${stats.availableRooms || 0}/${stats.totalRooms || 0} rooms active`}
                    color="#d97706"
                    bg="#fffbeb"
                    icon="🏛️"
                />
                <StatCard
                    title="CLASH-FREE SCORE"
                    value={`${stats.clashFreeScore ?? 100}%`}
                    subtitle={`${stats.conflictCount || 0} conflicts detected`}
                    color="#7c3aed"
                    bg="#f5f3ff"
                    icon="🛡️"
                />
            </div>

            {/* Charts Row 1 */}
            <div className="chart-grid">
                <div className="card-surface">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                        <h3 style={{ fontSize: '15px' }}>📅 Day-Wise Academic Load</h3>
                        <span className="badge badge-blue">Mon – Fri</span>
                    </div>
                    <div style={{ height: '175px', display: 'flex', alignItems: 'flex-end', gap: '12px', paddingTop: '14px' }}>
                        {DAYS.map((day) => {
                            const count = stats.dayStats?.[day] || 0;
                            const pct = Math.max((count / maxDayVal) * 100, 10);
                            return (
                                <div key={day} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                                    <span style={{ fontSize: '12px', fontWeight: 800, color: '#2563eb', marginBottom: '5px' }}>{count}</span>
                                    <div
                                        style={{
                                            width: '100%',
                                            maxWidth: '46px',
                                            height: `${pct * 0.72}%`,
                                            background: 'linear-gradient(180deg, #3b82f6 0%, #4f46e5 100%)',
                                            borderRadius: '8px 8px 3px 3px',
                                            minHeight: '12px',
                                            transition: 'height 0.4s ease',
                                        }}
                                    />
                                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', marginTop: '8px' }}>{day.slice(0, 3)}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div className="card-surface">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                        <h3 style={{ fontSize: '15px' }}>📖 Top Scheduled Courses</h3>
                        <span className="badge badge-green">Active Curriculum</span>
                    </div>
                    {subjectEntries.length === 0 ? (
                        <p style={{ color: '#94a3b8', fontSize: '13px', padding: '40px 0', textAlign: 'center' }}>No courses scheduled yet.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}>
                            {subjectEntries.map(([subj, count]) => (
                                <div key={subj}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                                        <span style={{ color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80%' }}>{subj}</span>
                                        <span style={{ color: '#059669', fontWeight: 800 }}>{count} slot{count > 1 ? 's' : ''}</span>
                                    </div>
                                    <div className="progress-track">
                                        <div
                                            className="progress-fill"
                                            style={{
                                                width: `${Math.max((count / maxSubjVal) * 100, 12)}%`,
                                                background: 'linear-gradient(90deg, #10b981, #059669)',
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Charts Row 2: Campus Heatmap + Today's Pulse / Faculty Workload */}
            <div className="chart-grid">
                <div className="card-surface">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                        <h3 style={{ fontSize: '15px' }}>🔥 Campus Period Density Heatmap</h3>
                        <span className="badge badge-violet">Live Occupancy</span>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '5px', fontSize: '11px' }}>
                            <thead>
                                <tr>
                                    <th style={{ textAlign: 'left', color: '#64748b', padding: '4px' }}>Period</th>
                                    {DAYS.map((d) => (
                                        <th key={d} style={{ textAlign: 'center', color: '#475569', padding: '4px' }}>{d.slice(0, 3)}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {SLOTS.map((slot) => (
                                    <tr key={slot}>
                                        <td className="font-mono" style={{ fontWeight: 600, color: '#334155', padding: '4px', whiteSpace: 'nowrap' }}>{slot}</td>
                                        {DAYS.map((d) => {
                                            const val = stats.dayTimeMatrix?.[d]?.[slot] || 0;
                                            const bg = val === 0 ? '#f1f5f9' : val === 1 ? '#dbeafe' : val === 2 ? '#93c5fd' : '#3b82f6';
                                            const fg = val >= 3 ? '#ffffff' : '#1e3a8a';
                                            return (
                                                <td
                                                    key={d}
                                                    title={`${d} ${slot}: ${val} class(es)`}
                                                    style={{
                                                        background: bg,
                                                        color: val === 0 ? '#94a3b8' : fg,
                                                        textAlign: 'center',
                                                        padding: '7px 4px',
                                                        borderRadius: '6px',
                                                        fontWeight: 700,
                                                    }}
                                                >
                                                    {val}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="card-surface">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                        <h3 style={{ fontSize: '15px' }}>👨‍🏫 Faculty Load &amp; Campus Pulse</h3>
                        <span className="badge badge-amber">Weekly Hours</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
                        {facultyEntries.length === 0 ? (
                            <p style={{ color: '#94a3b8', fontSize: '12.5px' }}>No faculty load recorded.</p>
                        ) : (
                            facultyEntries.map(([prof, count]) => (
                                <div key={prof}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, marginBottom: '3px' }}>
                                        <span>{prof}</span>
                                        <span style={{ color: '#4f46e5', fontWeight: 800 }}>{count} hrs/wk</span>
                                    </div>
                                    <div className="progress-track">
                                        <div
                                            className="progress-fill"
                                            style={{
                                                width: `${Math.max((count / maxFacultyVal) * 100, 14)}%`,
                                                background: 'linear-gradient(90deg, #6366f1, #8b5cf6)',
                                            }}
                                        />
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                        <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '8px' }}>
                            📌 Upcoming Campus Sessions
                        </div>
                        {todayClasses.length === 0 ? (
                            <div style={{ fontSize: '12px', color: '#94a3b8' }}>No sessions scheduled for today.</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                {todayClasses.slice(0, 3).map((c) => (
                                    <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', background: '#f8fafc', padding: '7px 10px', borderRadius: '8px' }}>
                                        <span>
                                            <strong>{c.subject}</strong> <span style={{ color: '#64748b' }}>({c.groupName})</span>
                                        </span>
                                        <span className="badge badge-blue">{c.time} • {c.roomNumber}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

function StatCard({ title, value, subtitle, color, bg, icon }) {
    return (
        <div className="stat-card" style={{ borderTop: `4px solid ${color}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#64748b', fontWeight: 800, fontSize: '10.5px', letterSpacing: '0.06em' }}>{title}</span>
                <div className="stat-icon-box" style={{ background: bg }}>{icon}</div>
            </div>
            <div style={{ fontSize: 'clamp(24px, 3vw, 32px)', fontWeight: 800, color: 'var(--ink-primary)', margin: '8px 0 3px' }}>{value}</div>
            <div style={{ color: '#64748b', fontSize: '11.5px', fontWeight: 500 }}>{subtitle}</div>
        </div>
    );
}
