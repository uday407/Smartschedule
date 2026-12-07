import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useToast } from './ToastContext';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SLOTS = ['09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '02:00 PM', '03:00 PM'];

export default function TimetableManagerView({ user, refreshKey, campusConfig }) {
    const { showToast } = useToast();
    const groupsList = campusConfig?.groups?.length ? campusConfig.groups : ['Group A', 'Group B', 'Group C'];
    const [schedules, setSchedules] = useState([]);
    const [rooms, setRooms] = useState([]);
    const [viewMode, setViewMode] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= 768 ? 'cards' : 'grid')); // 'grid' | 'cards'
    const [search, setSearch] = useState('');
    const [selectedGroup, setSelectedGroup] = useState(user.role === 'STUDENT' ? (user.section || groupsList[0] || 'Group A') : 'ALL');
    const [selectedStatus, setSelectedStatus] = useState(user.role === 'STUDENT' ? 'PUBLISHED' : 'ALL');
    const [showOnlyMine, setShowOnlyMine] = useState(false);
    const [conflictMsg, setConflictMsg] = useState({ ok: null, text: '' });
    const [aiSlots, setAiSlots] = useState([]);
    const [aiLoading, setAiLoading] = useState(false);
    const [substitutes, setSubstitutes] = useState([]);
    const [subLoading, setSubLoading] = useState(false);

    const [form, setForm] = useState({
        courseCode: '',
        sessionType: 'LECTURE',
        professorName: user.role !== 'HOD' ? (user.fullName || '') : '',
        professorEmail: user.email || (user.username?.includes('@') ? user.username : ''),
        subject: '',
        day: 'Monday',
        time: '10:00 AM',
        groupName: 'Group A',
        roomNumber: 'Room 101',
    });

    const [editModal, setEditModal] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);

    const load = useCallback(async () => {
        try {
            const [sRes, rRes] = await Promise.all([api.get('/api/schedules'), api.get('/api/rooms')]);
            setSchedules(Array.isArray(sRes.data) ? sRes.data : []);
            setRooms(Array.isArray(rRes.data) ? rRes.data : []);
        } catch {
            showToast('Failed to load timetable data', 'error');
        }
    }, [showToast]);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const checkConflict = async (target = form) => {
        try {
            const r = await api.post('/api/schedules/check-conflicts', target);
            setConflictMsg({ ok: r.data.success, text: r.data.message });
        } catch {
            setConflictMsg({ ok: false, text: '❌ Error checking conflict' });
        }
    };

    const suggestBestSlots = async () => {
        setAiLoading(true);
        try {
            const r = await api.post('/api/ai/suggest-slots', {
                subject: form.subject || 'Academic Session',
                professorName: form.professorName,
                groupName: form.groupName,
                sessionType: form.sessionType,
            });
            setAiSlots(r.data.recommendations || []);
            if ((r.data.recommendations || []).length === 0) {
                showToast('No free slots found matching those constraints.', 'warning');
            } else {
                showToast(`AI found ${r.data.recommendations.length} optimal clash-free slots!`, 'info');
            }
        } catch {
            showToast('AI slot suggestion failed', 'error');
        } finally {
            setAiLoading(false);
        }
    };

    const applySuggestedSlot = (slot) => {
        setForm((f) => ({
            ...f,
            day: slot.day,
            time: slot.time,
            roomNumber: slot.roomNumber,
        }));
        setConflictMsg({ ok: true, text: `✅ Applied AI slot: ${slot.day} @ ${slot.time} in ${slot.roomNumber} (${slot.score}% optimal)` });
        setAiSlots([]);
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        try {
            const r = await api.post(`/api/schedules?username=${encodeURIComponent(user.username)}&role=${encodeURIComponent(user.role)}`, form);
            showToast(r.data.message || 'Class scheduled!', 'success');
            load();
            setForm((f) => ({ ...f, subject: '', courseCode: '' }));
            setConflictMsg({ ok: null, text: '' });
            setAiSlots([]);
        } catch (err) {
            showToast(err.response?.data?.message || 'Failed to schedule slot.', 'error');
        }
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (!editModal) return;
        try {
            const r = await api.put(`/api/schedules/${editModal.id}`, editModal);
            showToast(r.data.message || 'Schedule updated!', 'success');
            setEditModal(null);
            setSubstitutes([]);
            load();
        } catch (err) {
            showToast(err.response?.data?.message || 'Rescheduling conflict detected!', 'error');
        }
    };

    const findSubstitutes = async () => {
        if (!editModal) return;
        setSubLoading(true);
        try {
            const r = await api.get(
                `/api/ai/suggest-substitute?day=${encodeURIComponent(editModal.day)}&time=${encodeURIComponent(editModal.time)}&absentProfessor=${encodeURIComponent(editModal.professorName || '')}`
            );
            const list = r.data?.availableSubstitutes || [];
            setSubstitutes(list);
            if (list.length === 0) {
                showToast('No free substitute faculty found for that slot.', 'warning');
            } else {
                showToast(`Found ${list.length} clash-free substitute faculty!`, 'info');
            }
        } catch {
            showToast('Failed to fetch substitute faculty.', 'error');
        } finally {
            setSubLoading(false);
        }
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        try {
            await api.delete(`/api/schedules/${deleteTarget.id}`);
            showToast(`Removed "${deleteTarget.subject}"`, 'success');
            setDeleteTarget(null);
            load();
        } catch {
            showToast('Failed to delete schedule.', 'error');
        }
    };

    const exportCSV = () => {
        const hdr = 'ID,CourseCode,Type,Subject,Professor,Email,Group,Day,Time,Room,Status\n';
        const rows = filtered.map(
            (s) =>
                `${s.id},"${s.courseCode || ''}","${s.sessionType || 'LECTURE'}","${s.subject}","${s.professorName}","${s.professorEmail || ''}","${s.groupName}","${s.day}","${s.time}","${s.roomNumber}","${s.status}"\n`
        );
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([hdr, ...rows], { type: 'text/csv' }));
        a.download = `Academic_Timetable_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        showToast('Timetable exported to CSV!', 'success');
    };

    const filtered = schedules.filter((s) => {
        const q = search.toLowerCase();
        const matchesQuery =
            (s.subject || '').toLowerCase().includes(q) ||
            (s.courseCode || '').toLowerCase().includes(q) ||
            (s.professorName || '').toLowerCase().includes(q) ||
            (s.roomNumber || '').toLowerCase().includes(q);
        const matchesGroup = selectedGroup === 'ALL' || s.groupName === selectedGroup;
        const matchesStatus = selectedStatus === 'ALL' || s.status === selectedStatus;
        const matchesMine =
            !showOnlyMine ||
            (s.professorName || '').toLowerCase().includes((user.fullName || user.username || '').toLowerCase());
        return matchesQuery && matchesGroup && matchesStatus && matchesMine;
    });

    const roomOptions = rooms.length > 0 ? rooms.map((r) => r.roomNumber) : ['Room 101', 'Room 102', 'Room 201', 'Lab A', 'Lab B'];
    const canAssign = user.role === 'HOD' || user.role === 'PROFESSOR';

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>📅 {user.role === 'STUDENT' ? 'My Academic Timetable' : 'Master Academic Timetable'}</h2>
                    <p className="page-subtitle">
                        {filtered.length} session(s) displayed • Real-time triple-clash protection active
                    </p>
                </div>
                <div className="header-actions">
                    <div className="tab-bar" style={{ marginBottom: 0 }}>
                        <button className={`tab-btn ${viewMode === 'grid' ? 'active' : ''}`} onClick={() => setViewMode('grid')}>
                            🗓️ Weekly Grid
                        </button>
                        <button className={`tab-btn ${viewMode === 'cards' ? 'active' : ''}`} onClick={() => setViewMode('cards')}>
                            🗂️ Course Cards
                        </button>
                    </div>
                    <button onClick={exportCSV} className="btn btn-emerald">📥 Export CSV</button>
                    <button onClick={() => window.print()} className="btn btn-slate">🖨️ Print / Save PDF</button>
                </div>
            </div>

            {/* Assign Class Studio (HOD & Professor only) */}
            {canAssign && (
                <div className="card-surface no-print" style={{ marginBottom: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                        <h3 style={{ fontSize: '15px' }}>➕ Assign / Request Academic Session</h3>
                        <button type="button" onClick={suggestBestSlots} disabled={aiLoading} className="btn btn-ai btn-sm">
                            {aiLoading ? '🤖 Scanning Slots…' : '✨ AI Suggest Best Slot'}
                        </button>
                    </div>

                    <form onSubmit={handleCreate} className="form-grid">
                        <div>
                            <label className="input-label">Course Code</label>
                            <input
                                className="input-base font-mono"
                                placeholder="e.g. CS301"
                                value={form.courseCode}
                                onChange={(e) => setForm({ ...form, courseCode: e.target.value.toUpperCase() })}
                            />
                        </div>
                        <div>
                            <label className="input-label">Subject / Course Title</label>
                            <input
                                className="input-base"
                                placeholder="e.g. Compiler Design"
                                value={form.subject}
                                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                                required
                            />
                        </div>
                        <div>
                            <label className="input-label">Session Type</label>
                            <select className="input-base" value={form.sessionType} onChange={(e) => setForm({ ...form, sessionType: e.target.value })}>
                                <option value="LECTURE">Lecture</option>
                                <option value="LAB">Laboratory</option>
                                <option value="SEMINAR">Seminar / Capstone</option>
                            </select>
                        </div>
                        <div>
                            <label className="input-label">Professor</label>
                            <input
                                className="input-base"
                                placeholder="Professor Name"
                                value={form.professorName}
                                onChange={(e) => setForm({ ...form, professorName: e.target.value })}
                                required
                            />
                        </div>
                        <div>
                            <label className="input-label">Faculty Email</label>
                            <input
                                type="email"
                                className="input-base"
                                placeholder="prof@university.edu"
                                value={form.professorEmail}
                                onChange={(e) => setForm({ ...form, professorEmail: e.target.value })}
                                required
                            />
                        </div>
                        <div>
                            <label className="input-label">Section / Batch</label>
                            <select className="input-base" value={form.groupName} onChange={(e) => setForm({ ...form, groupName: e.target.value })}>
                                {groupsList.map((g) => <option key={g} value={g}>{g}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="input-label">Classroom / Lab</label>
                            <select className="input-base" value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}>
                                {roomOptions.map((rn) => (
                                    <option key={rn}>{rn}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="input-label">Day</label>
                            <select className="input-base" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
                                {DAYS.map((d) => <option key={d}>{d}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="input-label">Period</label>
                            <select className="input-base" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })}>
                                {SLOTS.map((t) => <option key={t}>{t}</option>)}
                            </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', gridColumn: 'span 1' }}>
                            <button type="button" onClick={() => checkConflict(form)} className="btn btn-amber" style={{ flex: 1 }}>
                                🔍 Clash
                            </button>
                            <button type="submit" className="btn btn-primary" style={{ flex: 1.4 }}>
                                {user.role === 'HOD' ? 'Publish' : 'Submit'}
                            </button>
                        </div>
                    </form>

                    {conflictMsg.text && (
                        <div
                            style={{
                                marginTop: '12px',
                                padding: '10px 14px',
                                background: conflictMsg.ok ? '#ecfdf5' : '#fef2f2',
                                color: conflictMsg.ok ? '#065f46' : '#991b1b',
                                border: `1px solid ${conflictMsg.ok ? '#a7f3d0' : '#fca5a5'}`,
                                borderRadius: '9px',
                                fontSize: '13px',
                                fontWeight: 600,
                            }}
                        >
                            {conflictMsg.text}
                        </div>
                    )}

                    {/* AI Slot Suggestions Drawer */}
                    {aiSlots.length > 0 && (
                        <div style={{ marginTop: '14px', padding: '14px', background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                                <strong style={{ fontSize: '13px', color: '#5b21b6' }}>✨ AI Top Recommended Clash-Free Slots</strong>
                                <button type="button" onClick={() => setAiSlots([])} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280' }}>✕</button>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '10px' }}>
                                {aiSlots.map((slot, idx) => (
                                    <div key={idx} style={{ background: 'white', padding: '11px', borderRadius: '10px', border: '1px solid #e9d5ff' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                            <strong style={{ fontSize: '12.5px', color: '#1e293b' }}>{slot.day} • {slot.time}</strong>
                                            <span className="badge badge-violet">{slot.score}% fit</span>
                                        </div>
                                        <div style={{ fontSize: '12px', color: '#475569', marginBottom: '6px' }}>
                                            📍 {slot.roomNumber} ({slot.roomType})
                                        </div>
                                        <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '8px', lineHeight: 1.35 }}>
                                            {slot.reason}
                                        </div>
                                        <button type="button" onClick={() => applySuggestedSlot(slot)} className="btn btn-ai btn-sm" style={{ width: '100%' }}>
                                            Apply This Slot
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Filter Bar */}
            <div className="filter-bar no-print">
                <input
                    className="input-base"
                    placeholder="🔍 Search course code, subject, faculty, or room…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <select className="input-base filter-select" value={selectedGroup} onChange={(e) => setSelectedGroup(e.target.value)}>
                    <option value="ALL">All Sections</option>
                    {groupsList.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <select className="input-base filter-select" value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
                    <option value="ALL">All Statuses</option>
                    <option value="PUBLISHED">Published Only</option>
                    <option value="PENDING_APPROVAL">Pending Approval</option>
                    <option value="REJECTED">Rejected</option>
                </select>
                {user.role !== 'STUDENT' && (
                    <button
                        onClick={() => setShowOnlyMine((o) => !o)}
                        className={`btn ${showOnlyMine ? 'btn-primary' : 'btn-outline'}`}
                    >
                        {showOnlyMine ? '👤 My Classes' : '🌐 All Faculty'}
                    </button>
                )}
            </div>

            {/* Weekly Matrix Grid View */}
            {viewMode === 'grid' && (() => {
                const nowDate = new Date();
                const todayName = nowDate.toLocaleDateString('en-US', { weekday: 'long' });
                const hr = nowDate.getHours();
                const currentSlotLabel =
                    hr === 9 ? '09:00 AM' : hr === 10 ? '10:00 AM' : hr === 11 ? '11:00 AM'
                    : hr === 12 ? '12:00 PM' : hr === 14 ? '02:00 PM' : hr === 15 ? '03:00 PM' : '';
                return (
                <div className="matrix-wrap">
                    <table className="timetable-matrix">
                        <thead>
                            <tr>
                                <th>Period</th>
                                {DAYS.map((d) => (
                                    <th key={d} className={d === todayName ? 'today-th' : ''}>
                                        {d}{d === todayName ? ' • Today' : ''}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {SLOTS.map((slot) => (
                                <tr key={slot}>
                                    <td className="time-col">{slot}</td>
                                    {DAYS.map((day) => {
                                        const cellItems = filtered.filter((s) => s.day === day && s.time === slot);
                                        const isLiveNow = day === todayName && slot === currentSlotLabel;
                                        return (
                                            <td key={day} className={`${day === todayName ? 'today-col' : ''} ${isLiveNow ? 'live-slot-now' : ''}`}>
                                                {cellItems.length === 0 ? (
                                                    <div style={{ color: '#cbd5e1', fontSize: '11px', textAlign: 'center', paddingTop: '22px' }}>—</div>
                                                ) : (
                                                    cellItems.map((s) => {
                                                        const typeCls =
                                                            s.status === 'PENDING_APPROVAL'
                                                                ? 'pending'
                                                                : s.status === 'REJECTED'
                                                                ? 'rejected'
                                                                : (s.sessionType || '').toLowerCase();
                                                        return (
                                                            <div key={s.id} className={`slot-tile ${typeCls}`}>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', marginBottom: '3px' }}>
                                                                    <span className="font-mono" style={{ fontSize: '10px', fontWeight: 700, color: '#1e3a8a' }}>
                                                                        {s.courseCode || s.sessionType || 'COURSE'}
                                                                    </span>
                                                                    <span className="badge badge-slate" style={{ fontSize: '9.5px', padding: '1px 6px' }}>
                                                                        {s.groupName}
                                                                    </span>
                                                                </div>
                                                                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '2px', lineHeight: 1.25 }}>
                                                                    {s.subject}
                                                                </div>
                                                                <div style={{ color: '#475569', fontSize: '10.5px' }}>👨‍🏫 {s.professorName}</div>
                                                                <div style={{ color: '#64748b', fontSize: '10.5px', marginTop: '2px' }}>📍 {s.roomNumber}</div>
                                                                {s.status !== 'PUBLISHED' && (
                                                                    <div style={{ marginTop: '4px' }}>
                                                                        <span className={`badge ${s.status === 'PENDING_APPROVAL' ? 'badge-amber' : 'badge-red'}`} style={{ fontSize: '9px' }}>
                                                                            {s.status}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                                {user.role === 'HOD' && (
                                                                    <div className="no-print" style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                                                                        <button
                                                                            onClick={() => setEditModal({ ...s })}
                                                                            style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '10.5px', fontWeight: 700, cursor: 'pointer' }}
                                                                        >
                                                                            ✏️ Edit
                                                                        </button>
                                                                        <button
                                                                            onClick={() => setDeleteTarget(s)}
                                                                            style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '10.5px', fontWeight: 700, cursor: 'pointer' }}
                                                                        >
                                                                            🗑️ Delete
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                );
            })()}

            {/* Cards Grid View */}
            {viewMode === 'cards' && (
                <div className="schedule-grid">
                    {filtered.length === 0 && (
                        <div className="card-surface" style={{ gridColumn: '1/-1', textAlign: 'center', padding: '44px', color: '#94a3b8' }}>
                            No schedules match your current filter criteria.
                        </div>
                    )}
                    {filtered.map((s) => {
                        const color = s.status === 'PUBLISHED' ? '#2563eb' : s.status === 'PENDING_APPROVAL' ? '#d97706' : '#dc2626';
                        return (
                            <div key={s.id} className="card-surface" style={{ borderLeft: `5px solid ${color}`, padding: '17px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '6px' }}>
                                    <div>
                                        {s.courseCode && (
                                            <span className="font-mono badge badge-slate" style={{ marginBottom: '5px' }}>{s.courseCode} • {s.sessionType || 'LECTURE'}</span>
                                        )}
                                        <h4 style={{ fontSize: '15.5px', color: '#0f172a' }}>{s.subject}</h4>
                                    </div>
                                    <span className={`badge ${s.status === 'PUBLISHED' ? 'badge-blue' : s.status === 'PENDING_APPROVAL' ? 'badge-amber' : 'badge-red'}`}>
                                        {s.status}
                                    </span>
                                </div>
                                <div style={{ fontSize: '13px', color: '#334155', margin: '6px 0 3px' }}>👨‍🏫 {s.professorName}</div>
                                <div style={{ fontSize: '12.5px', color: '#64748b' }}>📍 {s.roomNumber} &nbsp;|&nbsp; 🏷️ {s.groupName}</div>
                                <div style={{ fontSize: '12.5px', color: '#2563eb', fontWeight: 700, marginTop: '10px' }}>⏰ {s.day} @ {s.time}</div>
                                {s.rejectionReason && (
                                    <div style={{ fontSize: '11.5px', color: '#991b1b', background: '#fef2f2', padding: '6px 9px', borderRadius: '6px', marginTop: '8px' }}>
                                        Note: {s.rejectionReason}
                                    </div>
                                )}
                                {user.role === 'HOD' && (
                                    <div className="no-print" style={{ display: 'flex', gap: '12px', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                                        <button onClick={() => setEditModal({ ...s })} className="btn btn-outline btn-sm">✏️ Reschedule</button>
                                        <button onClick={() => setDeleteTarget(s)} className="btn btn-danger btn-sm">🗑️ Delete</button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Reschedule / Edit Modal */}
            {editModal && (
                <div className="modal-backdrop" onClick={() => setEditModal(null)}>
                    <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '14px' }}>✏️ Edit / Reschedule Session</h3>
                        <form onSubmit={handleSaveEdit} style={{ display: 'grid', gap: '12px' }}>
                            <div>
                                <label className="input-label">Subject</label>
                                <input className="input-base" value={editModal.subject} onChange={(e) => setEditModal({ ...editModal, subject: e.target.value })} required />
                            </div>
                            <div className="modal-grid-2">
                                <div>
                                    <label className="input-label">Course Code</label>
                                    <input className="input-base font-mono" value={editModal.courseCode || ''} onChange={(e) => setEditModal({ ...editModal, courseCode: e.target.value })} />
                                </div>
                                <div>
                                    <label className="input-label">Session Type</label>
                                    <select className="input-base" value={editModal.sessionType || 'LECTURE'} onChange={(e) => setEditModal({ ...editModal, sessionType: e.target.value })}>
                                        <option value="LECTURE">LECTURE</option>
                                        <option value="LAB">LAB</option>
                                        <option value="SEMINAR">SEMINAR</option>
                                    </select>
                                </div>
                            </div>
                            <div className="modal-grid-2">
                                <div>
                                    <label className="input-label">Professor</label>
                                    <input className="input-base" value={editModal.professorName} onChange={(e) => setEditModal({ ...editModal, professorName: e.target.value })} required />
                                </div>
                                <div>
                                    <label className="input-label">Section</label>
                                    <select className="input-base" value={editModal.groupName} onChange={(e) => setEditModal({ ...editModal, groupName: e.target.value })}>
                                        {groupsList.map((g) => <option key={g} value={g}>{g}</option>)}
                                    </select>
                                </div>
                            </div>
                            <div className="modal-grid-3">
                                <div>
                                    <label className="input-label">Day</label>
                                    <select className="input-base" value={editModal.day} onChange={(e) => setEditModal({ ...editModal, day: e.target.value })}>
                                        {DAYS.map((d) => <option key={d}>{d}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="input-label">Period</label>
                                    <select className="input-base" value={editModal.time} onChange={(e) => setEditModal({ ...editModal, time: e.target.value })}>
                                        {SLOTS.map((t) => <option key={t}>{t}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="input-label">Room</label>
                                    <select className="input-base" value={editModal.roomNumber} onChange={(e) => setEditModal({ ...editModal, roomNumber: e.target.value })}>
                                        {roomOptions.map((rn) => <option key={rn}>{rn}</option>)}
                                    </select>
                                </div>
                            </div>

                            {/* Faculty Leave / Substitute Picker */}
                            <div style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #ddd6fe', background: 'rgba(124, 58, 237, 0.06)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#5b21b6' }}>🔄 Faculty Leave / Substitute Assistant</span>
                                    <button type="button" className="btn btn-ai btn-sm" onClick={findSubstitutes} disabled={subLoading}>
                                        {subLoading ? 'Scanning…' : 'Find Free Substitute'}
                                    </button>
                                </div>
                                {substitutes.length > 0 && (
                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                                        {substitutes.map((sub) => (
                                            <button
                                                key={sub.id}
                                                type="button"
                                                className="btn btn-outline btn-sm"
                                                onClick={() => setEditModal({
                                                    ...editModal,
                                                    professorName: sub.fullName,
                                                    professorEmail: sub.email || editModal.professorEmail,
                                                })}
                                            >
                                                👨‍🏫 {sub.fullName} ({sub.dayLoad} classes)
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => { setEditModal(null); setSubstitutes([]); }}>Cancel</button>
                                <button type="submit" className="btn btn-primary">Save &amp; Sync</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteTarget && (
                <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
                    <div className="modal-card" style={{ maxWidth: '400px' }} onClick={(e) => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '8px' }}>🗑️ Remove Scheduled Class?</h3>
                        <p style={{ fontSize: '13.5px', color: '#475569', marginBottom: '18px' }}>
                            Are you sure you want to delete <strong>{deleteTarget.subject}</strong> ({deleteTarget.day} @ {deleteTarget.time})? This will sync immediately across all connected users.
                        </p>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            <button className="btn btn-outline" onClick={() => setDeleteTarget(null)}>Cancel</button>
                            <button className="btn btn-danger" onClick={confirmDelete}>Delete Session</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
