import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useToast } from './ToastContext';

export default function AIGeneratorView({ user, refreshKey }) {
    const { showToast } = useToast();
    const [tab, setTab] = useState(user.role === 'HOD' ? 'optimizer' : 'copilot');

    // Tab 1: Optimizer state
    const [subjectsText, setSubjectsText] = useState(
        'Compiler Design, Cloud Architecture, Artificial Intelligence Lab, Software Engineering, Cybersecurity Workshop'
    );
    const [profsText, setProfsText] = useState('Dr. Uday Kumar, Prof. Srikanth, Dr. Anitha Sharma, Dr. Rajesh Verma');
    const [groupsText, setGroupsText] = useState('Group A, Group B, Group C');
    const [respectRoomTypes, setRespectRoomTypes] = useState(true);
    const [balanceDailyLoad, setBalanceDailyLoad] = useState(true);
    const [avoidSameSubject, setAvoidSameSubject] = useState(true);
    const [genLoading, setGenLoading] = useState(false);
    const [genResult, setGenResult] = useState(null);

    // Tab 2: Health Insights state
    const [health, setHealth] = useState(null);

    // Tab 3: Copilot Chat state
    const [chatInput, setChatInput] = useState('');
    const [chatLoading, setChatLoading] = useState(false);
    const [messages, setMessages] = useState([
        {
            sender: 'ai',
            reply: 'Hello! I am your SmartScheduler AI Campus Copilot. Ask me about free classrooms/labs, faculty teaching loads, pending approvals, makeup slot suggestions, or timetable health!',
            highlights: [],
            suggestedPrompts: [
                'Which rooms are free on Monday at 10:00 AM?',
                "Show Dr. Uday Kumar's weekly schedule",
                'Recommend a makeup class for Group A',
                'Summarize department timetable health',
            ],
        },
    ]);

    const loadHealth = useCallback(async () => {
        try {
            const r = await api.get('/api/ai/health-insights');
            setHealth(r.data);
        } catch {
            // handled gracefully
        }
    }, []);

    useEffect(() => {
        loadHealth();
    }, [loadHealth, refreshKey]);

    const parseCsvList = (txt) =>
        txt
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

    const runOptimizer = async () => {
        setGenLoading(true);
        try {
            const payload = {
                subjects: parseCsvList(subjectsText),
                professors: parseCsvList(profsText),
                groups: parseCsvList(groupsText),
                respectRoomTypes,
                balanceDailyLoad,
                avoidSameSubjectSameDay: avoidSameSubject,
            };
            const r = await api.post('/api/ai/generate-timetable', payload);
            setGenResult(r.data);
            showToast(r.data.message || 'AI Timetable generated!', 'success');
            loadHealth();
        } catch {
            showToast('AI Timetable optimization failed.', 'error');
        } finally {
            setGenLoading(false);
        }
    };

    const sendCopilotQuery = async (promptText) => {
        const q = (promptText ?? chatInput).trim();
        if (!q) return;
        setChatInput('');
        setMessages((prev) => [...prev, { sender: 'user', reply: q }]);
        setChatLoading(true);
        try {
            const r = await api.post('/api/ai/assistant', {
                query: q,
                username: user.username,
                role: user.role,
            });
            setMessages((prev) => [
                ...prev,
                {
                    sender: 'ai',
                    reply: r.data.reply,
                    highlights: r.data.highlights || [],
                    suggestedPrompts: r.data.suggestedPrompts || [],
                },
            ]);
        } catch {
            setMessages((prev) => [
                ...prev,
                { sender: 'ai', reply: 'Unable to reach AI Copilot right now. Please try again.', highlights: [] },
            ]);
        } finally {
            setChatLoading(false);
        }
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>🤖 AI Academic Studio</h2>
                    <p className="page-subtitle">
                        Constraint-satisfaction timetable generation, schedule health diagnostics, and live campus copilot.
                    </p>
                </div>
                <div className="tab-bar" style={{ marginBottom: 0 }}>
                    {user.role === 'HOD' && (
                        <button className={`tab-btn ${tab === 'optimizer' ? 'active' : ''}`} onClick={() => setTab('optimizer')}>
                            ⚡ AI Generator
                        </button>
                    )}
                    <button className={`tab-btn ${tab === 'health' ? 'active' : ''}`} onClick={() => setTab('health')}>
                        🩺 Health Audit
                    </button>
                    <button className={`tab-btn ${tab === 'copilot' ? 'active' : ''}`} onClick={() => setTab('copilot')}>
                        💬 AI Campus Copilot
                    </button>
                </div>
            </div>

            {/* TAB 1: AI TIMETABLE OPTIMIZER */}
            {tab === 'optimizer' && user.role === 'HOD' && (
                <div className="chart-grid" style={{ alignItems: 'start' }}>
                    <div className="card-surface ai-glow-card">
                        <h3 style={{ fontSize: '16px', marginBottom: '6px' }}>⚙️ Configure Academic Constraints</h3>
                        <p style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '16px' }}>
                            Subjects containing "Lab" or "Workshop" are automatically matched with available Campus Labs.
                        </p>

                        <div style={{ display: 'grid', gap: '14px' }}>
                            <div>
                                <label className="input-label">Subjects / Courses (comma-separated)</label>
                                <textarea rows={2} className="input-base" value={subjectsText} onChange={(e) => setSubjectsText(e.target.value)} />
                            </div>
                            <div>
                                <label className="input-label">Faculty Members (comma-separated)</label>
                                <input className="input-base" value={profsText} onChange={(e) => setProfsText(e.target.value)} />
                            </div>
                            <div>
                                <label className="input-label">Student Sections / Batches</label>
                                <input className="input-base" value={groupsText} onChange={(e) => setGroupsText(e.target.value)} />
                            </div>

                            <div style={{ display: 'grid', gap: '8px', background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                <label style={checkRow}>
                                    <input type="checkbox" checked={respectRoomTypes} onChange={(e) => setRespectRoomTypes(e.target.checked)} />
                                    <span>Match Lab courses strictly to available Lab rooms</span>
                                </label>
                                <label style={checkRow}>
                                    <input type="checkbox" checked={balanceDailyLoad} onChange={(e) => setBalanceDailyLoad(e.target.checked)} />
                                    <span>Balance teaching &amp; student load evenly across Mon–Fri</span>
                                </label>
                                <label style={checkRow}>
                                    <input type="checkbox" checked={avoidSameSubject} onChange={(e) => setAvoidSameSubject(e.target.checked)} />
                                    <span>Prevent duplicate subject on the same day per section</span>
                                </label>
                            </div>

                            <button onClick={runOptimizer} disabled={genLoading} className="btn btn-ai" style={{ padding: '12px', fontSize: '14px' }}>
                                {genLoading ? '🤖 Running Constraint Optimizer…' : '⚡ Generate Conflict-Free Timetable'}
                            </button>
                        </div>
                    </div>

                    <div className="card-surface">
                        <h3 style={{ fontSize: '16px', marginBottom: '12px' }}>📊 Optimization Telemetry</h3>
                        {!genResult ? (
                            <div style={{ textAlign: 'center', padding: '44px 16px', color: '#94a3b8' }}>
                                <div style={{ fontSize: '36px', marginBottom: '8px' }}>🧠</div>
                                <p style={{ fontSize: '13.5px' }}>
                                    Configure your courses and run the AI Optimizer to view placement rate, load balance score, and newly generated slots.
                                </p>
                            </div>
                        ) : (
                            <div>
                                <div style={{ padding: '12px 14px', background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '10px', color: '#5b21b6', fontWeight: 700, fontSize: '13.5px', marginBottom: '14px' }}>
                                    {genResult.message}
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', marginBottom: '14px' }}>
                                    <MetricPill label="Placement" value={`${genResult.placementRate}%`} color="#2563eb" />
                                    <MetricPill label="Load Balance" value={`${genResult.loadBalanceScore}%`} color="#059669" />
                                    <MetricPill label="Clashes Avoided" value={genResult.conflictsAvoided} color="#7c3aed" />
                                </div>
                                <ul style={{ paddingLeft: '18px', fontSize: '12.5px', color: '#475569', marginBottom: '14px', lineHeight: 1.6 }}>
                                    {(genResult.insights || []).map((ins, i) => <li key={i}>{ins}</li>)}
                                </ul>
                                <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'grid', gap: '8px' }}>
                                    {(genResult.schedules || []).map((s) => (
                                        <div key={s.id} style={{ padding: '9px 11px', background: '#f8fafc', borderRadius: '8px', borderLeft: '4px solid #7c3aed', fontSize: '12px' }}>
                                            <strong>{s.subject}</strong> ({s.groupName}) • <span style={{ color: '#4f46e5', fontWeight: 700 }}>{s.day} {s.time}</span> • {s.roomNumber} • {s.professorName}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 2: HEALTH AUDIT */}
            {tab === 'health' && (
                <div className="chart-grid" style={{ alignItems: 'start' }}>
                    <div className="card-surface">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ fontSize: '16px' }}>🩺 AI Timetable Health Diagnostic</h3>
                            <button className="btn btn-outline btn-sm" onClick={loadHealth}>↻ Re-scan</button>
                        </div>
                        {health ? (
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '18px', padding: '16px', background: '#f8fafc', borderRadius: '12px', marginBottom: '16px' }}>
                                    <div style={{ width: '74px', height: '74px', borderRadius: '50%', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: 'white', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>
                                        <span style={{ fontSize: '22px', lineHeight: 1 }}>{health.healthScore}</span>
                                        <span style={{ fontSize: '10px', opacity: 0.85 }}>/100</span>
                                    </div>
                                    <div>
                                        <div style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>
                                            {health.healthScore >= 85 ? 'Optimal Academic Schedule' : 'Needs Load Rebalancing'}
                                        </div>
                                        <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>
                                            Busiest: <strong>{health.busiestDay}</strong> • Quietest: <strong>{health.quietestDay}</strong>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ fontSize: '12px', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '8px' }}>
                                    AI Recommendations
                                </div>
                                <div style={{ display: 'grid', gap: '8px' }}>
                                    {(health.recommendations || []).map((rec, i) => (
                                        <div key={i} style={{ padding: '10px 12px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '9px', fontSize: '12.5px', color: '#1e3a8a' }}>
                                            💡 {rec}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <p style={{ color: '#94a3b8' }}>Analyzing timetable…</p>
                        )}
                    </div>

                    <div className="card-surface">
                        <h3 style={{ fontSize: '16px', marginBottom: '12px' }}>⚖️ Faculty Teaching Balance &amp; Room Capacity</h3>
                        {health && (
                            <div style={{ display: 'grid', gap: '12px' }}>
                                {Object.entries(health.facultyWorkload || {}).map(([prof, cnt]) => (
                                    <div key={prof}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                                            <span>{prof}</span>
                                            <span className={`badge ${cnt >= 5 ? 'badge-amber' : 'badge-green'}`}>{cnt} sessions</span>
                                        </div>
                                        <div className="progress-track">
                                            <div className="progress-fill" style={{ width: `${Math.min(100, cnt * 16)}%`, background: cnt >= 5 ? '#f59e0b' : '#10b981' }} />
                                        </div>
                                    </div>
                                ))}
                                {(health.underutilizedRooms || []).length > 0 && (
                                    <div style={{ marginTop: '8px', padding: '12px', background: '#fffbeb', borderRadius: '10px', border: '1px solid #fde68a', fontSize: '12.5px', color: '#92400e' }}>
                                        <strong>Open Facility Capacity:</strong> {(health.underutilizedRooms || []).join(', ')}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 3: AI CAMPUS COPILOT */}
            {tab === 'copilot' && (
                <div className="card-surface ai-glow-card" style={{ maxWidth: '880px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '420px', overflowY: 'auto', paddingRight: '4px', marginBottom: '14px' }}>
                        {messages.map((m, idx) => (
                            <div
                                key={idx}
                                style={{
                                    alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                                    maxWidth: '88%',
                                    background: m.sender === 'user' ? 'linear-gradient(135deg, #2563eb, #4f46e5)' : '#f8fafc',
                                    color: m.sender === 'user' ? 'white' : '#0f172a',
                                    border: m.sender === 'user' ? 'none' : '1px solid #e2e8f0',
                                    padding: '12px 15px',
                                    borderRadius: '14px',
                                    fontSize: '13.5px',
                                }}
                            >
                                <div style={{ fontWeight: 600, lineHeight: 1.5 }}>{m.reply}</div>
                                {m.highlights && m.highlights.length > 0 && (
                                    <ul style={{ marginTop: '8px', paddingLeft: '18px', display: 'grid', gap: '4px', fontSize: '12.5px', color: '#334155' }}>
                                        {m.highlights.map((h, i) => <li key={i}>{h}</li>)}
                                    </ul>
                                )}
                                {m.suggestedPrompts && m.suggestedPrompts.length > 0 && idx === messages.length - 1 && (
                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                                        {m.suggestedPrompts.map((sp) => (
                                            <button
                                                key={sp}
                                                type="button"
                                                className="btn btn-outline btn-sm"
                                                style={{ fontSize: '11px' }}
                                                onClick={() => sendCopilotQuery(sp)}
                                            >
                                                {sp}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                        {chatLoading && <div style={{ fontSize: '12.5px', color: '#7c3aed', fontWeight: 700 }}>🤖 Querying live campus schedules…</div>}
                    </div>

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            sendCopilotQuery();
                        }}
                        style={{ display: 'flex', gap: '10px' }}
                    >
                        <input
                            className="input-base"
                            placeholder="Ask AI Copilot (e.g., 'Which rooms are free on Monday at 10:00 AM?')…"
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                        />
                        <button type="submit" disabled={chatLoading} className="btn btn-ai">
                            Send ↗
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}

function MetricPill({ label, value, color }) {
    return (
        <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
            <div style={{ fontSize: '18px', fontWeight: 800, color }}>{value}</div>
            <div style={{ fontSize: '10.5px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
        </div>
    );
}

const checkRow = {
    display: 'flex',
    alignItems: 'center',
    gap: '9px',
    fontSize: '12.5px',
    fontWeight: 600,
    color: '#334155',
    cursor: 'pointer',
};
