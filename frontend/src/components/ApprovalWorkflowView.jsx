import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useToast } from './ToastContext';

const REJECTION_PRESETS = [
    'Classroom maintenance / capacity mismatch',
    'Faculty workload limit reached for selected day',
    'Section already has back-to-back lab sessions',
    'Please reschedule to morning academic block',
];

export default function ApprovalWorkflowView({ refreshKey }) {
    const { showToast } = useToast();
    const [pending, setPending] = useState([]);
    const [rejectTarget, setRejectTarget] = useState(null);
    const [reason, setReason] = useState('');
    const [processing, setProcessing] = useState(false);

    const load = useCallback(async () => {
        try {
            const r = await api.get('/api/schedules/pending');
            setPending(Array.isArray(r.data) ? r.data : []);
        } catch {
            showToast('Could not fetch pending approvals', 'error');
        }
    }, [showToast]);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const handleApprove = async (id, subject) => {
        setProcessing(true);
        try {
            await api.put(`/api/schedules/${id}/approval`, { action: 'APPROVE', reason: '' });
            showToast(`Published "${subject}" to Master Timetable!`, 'success');
            load();
        } catch {
            showToast('Approval processing failed.', 'error');
        } finally {
            setProcessing(false);
        }
    };

    const handleRejectSubmit = async (e) => {
        e.preventDefault();
        if (!rejectTarget) return;
        setProcessing(true);
        try {
            await api.put(`/api/schedules/${rejectTarget.id}/approval`, { action: 'REJECT', reason: reason || 'Declined by HOD' });
            showToast(`Rejected "${rejectTarget.subject}" and notified faculty.`, 'warning');
            setRejectTarget(null);
            setReason('');
            load();
        } catch {
            showToast('Rejection processing failed.', 'error');
        } finally {
            setProcessing(false);
        }
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>⏳ HOD Approval Workflow</h2>
                    <p className="page-subtitle">Review and authorize faculty-submitted timetable proposals before publishing.</p>
                </div>
                <span className="badge badge-amber" style={{ fontSize: '12px', padding: '6px 12px' }}>
                    {pending.length} Pending Request{pending.length === 1 ? '' : 's'}
                </span>
            </div>

            {pending.length === 0 ? (
                <div className="card-surface" style={{ textAlign: 'center', padding: '48px', color: '#64748b' }}>
                    <div style={{ fontSize: '34px', marginBottom: '10px' }}>🎓</div>
                    <strong style={{ fontSize: '16px', color: '#0f172a' }}>All Faculty Requests Processed!</strong>
                    <p style={{ fontSize: '13px', marginTop: '4px' }}>New faculty timetable submissions will appear here in real time.</p>
                </div>
            ) : (
                <div style={{ display: 'grid', gap: '14px' }}>
                    {pending.map((s) => (
                        <div key={s.id} className="approval-row">
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '5px' }}>
                                    {s.courseCode && <span className="font-mono badge badge-slate">{s.courseCode}</span>}
                                    <h4 style={{ fontSize: '16px', color: '#0f172a' }}>{s.subject}</h4>
                                    <span className="badge badge-blue">{s.groupName}</span>
                                    <span className="badge badge-violet">{s.sessionType || 'LECTURE'}</span>
                                </div>
                                <div style={{ fontSize: '13px', color: '#334155' }}>
                                    Proposed by <strong>{s.professorName}</strong> ({s.professorEmail || 'faculty@university.edu'})
                                </div>
                                <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>
                                    📅 {s.day} @ {s.time} &nbsp;|&nbsp; 📍 {s.roomNumber}
                                </div>
                            </div>
                            <div className="approval-actions">
                                <button
                                    disabled={processing}
                                    onClick={() => handleApprove(s.id, s.subject)}
                                    className="btn btn-emerald"
                                >
                                    ✓ Approve &amp; Publish
                                </button>
                                <button
                                    disabled={processing}
                                    onClick={() => { setRejectTarget(s); setReason(''); }}
                                    className="btn btn-danger"
                                >
                                    ✕ Reject
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Custom Rejection Modal */}
            {rejectTarget && (
                <div className="modal-backdrop" onClick={() => setRejectTarget(null)}>
                    <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '6px' }}>✕ Reject Schedule Proposal</h3>
                        <p style={{ fontSize: '13px', color: '#64748b', marginBottom: '14px' }}>
                            Provide feedback to <strong>{rejectTarget.professorName}</strong> for <strong>{rejectTarget.subject}</strong>.
                        </p>
                        <form onSubmit={handleRejectSubmit}>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                                {REJECTION_PRESETS.map((p) => (
                                    <button
                                        key={p}
                                        type="button"
                                        className="btn btn-outline btn-sm"
                                        onClick={() => setReason(p)}
                                    >
                                        + {p}
                                    </button>
                                ))}
                            </div>
                            <label className="input-label">Rejection Reason</label>
                            <textarea
                                rows={3}
                                className="input-base"
                                placeholder="Enter detailed academic reason…"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                required
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setRejectTarget(null)}>Cancel</button>
                                <button type="submit" disabled={processing} className="btn btn-danger">Confirm Rejection</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
