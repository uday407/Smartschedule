import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';

export default function AuditLogView({ refreshKey }) {
    const [logs, setLogs] = useState([]);
    const [search, setSearch] = useState('');
    const [actionFilter, setActionFilter] = useState('ALL');

    const load = useCallback(() => {
        api.get('/api/audit-logs').then((r) => setLogs(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const actions = Array.from(new Set(logs.map((l) => l.action).filter(Boolean)));
    const filtered = logs.filter((log) => {
        const q = search.toLowerCase();
        const matchesQ =
            (log.actorUsername || '').toLowerCase().includes(q) ||
            (log.action || '').toLowerCase().includes(q) ||
            (log.details || '').toLowerCase().includes(q);
        const matchesAction = actionFilter === 'ALL' || log.action === actionFilter;
        return matchesQ && matchesAction;
    });

    const badgeType = (action = '') => {
        if (action.includes('AI')) return 'badge-violet';
        if (action.includes('DELETE') || action.includes('REJECT')) return 'badge-red';
        if (action.includes('APPROVE') || action.includes('PUBLISHED') || action.includes('CREATE')) return 'badge-green';
        return 'badge-blue';
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>📜 System Governance &amp; Audit Trail</h2>
                    <p className="page-subtitle">Immutable activity log across timetable edits, AI generation, room changes, and auth events.</p>
                </div>
                <span className="badge badge-slate" style={{ padding: '6px 12px', fontSize: '12px' }}>
                    {filtered.length} Event{filtered.length === 1 ? '' : 's'}
                </span>
            </div>

            <div className="filter-bar">
                <input
                    className="input-base"
                    placeholder="🔍 Filter by actor, action, or event details…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <select className="input-base filter-select" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
                    <option value="ALL">All Action Types</option>
                    {actions.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
            </div>

            <div className="card-surface" style={{ padding: '10px 18px' }}>
                {filtered.length === 0 ? (
                    <p style={{ color: '#94a3b8', textAlign: 'center', padding: '28px' }}>No audit logs found.</p>
                ) : (
                    filtered.map((log) => (
                        <div key={log.id} className="audit-row">
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: '13px', color: '#0f172a' }}>{log.actorUsername}</strong>
                                    <span className={`font-mono badge ${badgeType(log.action)}`}>{log.action}</span>
                                </div>
                                <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '4px' }}>{log.details}</div>
                            </div>
                            <div className="font-mono" style={{ fontSize: '11px', color: '#64748b', flexShrink: 0, whiteSpace: 'nowrap' }}>
                                {new Date(log.timestamp).toLocaleString()}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
