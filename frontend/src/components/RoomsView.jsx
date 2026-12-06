import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useToast } from './ToastContext';

export default function RoomsView({ user, refreshKey }) {
    const { showToast } = useToast();
    const [rooms, setRooms] = useState([]);
    const [filterType, setFilterType] = useState('ALL');
    const [search, setSearch] = useState('');
    const [showAdd, setShowAdd] = useState(false);
    const [selectedRoom, setSelectedRoom] = useState(null);
    const [newRoom, setNewRoom] = useState({ roomNumber: '', building: 'CS Building', capacity: 60, roomType: 'LECTURE' });

    const load = useCallback(async () => {
        try {
            const r = await api.get('/api/rooms/utilization');
            setRooms(Array.isArray(r.data) ? r.data : []);
        } catch {
            showToast('Failed to load campus rooms', 'error');
        }
    }, [showToast]);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const handleAddRoom = async (e) => {
        e.preventDefault();
        try {
            const r = await api.post('/api/rooms', { ...newRoom, capacity: Number(newRoom.capacity) });
            showToast(r.data.message || 'Room added!', 'success');
            setShowAdd(false);
            setNewRoom({ roomNumber: '', building: 'CS Building', capacity: 60, roomType: 'LECTURE' });
            load();
        } catch (err) {
            showToast(err.response?.data?.message || 'Could not add room', 'error');
        }
    };

    const toggleAvailability = async (room) => {
        try {
            const r = await api.patch(`/api/rooms/${room.id}/availability`);
            showToast(r.data.message, 'info');
            load();
        } catch {
            showToast('Failed to update room status', 'error');
        }
    };

    const filtered = rooms.filter((r) => {
        const q = search.toLowerCase();
        const matchesQ = (r.roomNumber || '').toLowerCase().includes(q) || (r.building || '').toLowerCase().includes(q);
        const matchesType = filterType === 'ALL' || r.roomType === filterType;
        return matchesQ && matchesType;
    });

    const typeIcon = { LECTURE: '🏫', LAB: '💻', SEMINAR: '🎤' };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h2>🏛️ Smart Campus Facilities &amp; Rooms</h2>
                    <p className="page-subtitle">Real-time classroom, laboratory, and auditorium capacity &amp; occupancy tracking.</p>
                </div>
                {user.role === 'HOD' && (
                    <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
                        ➕ Add Campus Room
                    </button>
                )}
            </div>

            <div className="filter-bar">
                <input
                    className="input-base"
                    placeholder="🔍 Search room or academic block…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <select className="input-base filter-select" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                    <option value="ALL">All Facility Types</option>
                    <option value="LECTURE">Lecture Halls</option>
                    <option value="LAB">Computer Labs</option>
                    <option value="SEMINAR">Auditoriums / Seminar</option>
                </select>
            </div>

            <div className="rooms-grid">
                {filtered.map((r) => {
                    const accent = r.roomType === 'LAB' ? '#059669' : r.roomType === 'SEMINAR' ? '#7c3aed' : '#2563eb';
                    return (
                    <div key={r.id} className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: '10px', opacity: r.isAvailable ? 1 : 0.78, borderTop: `4px solid ${accent}` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '20px' }}>{typeIcon[r.roomType] || '🏫'}</span>
                                <h3 style={{ fontSize: '16px', color: '#0f172a' }}>{r.roomNumber}</h3>
                            </div>
                            <span className={`badge ${r.isAvailable ? 'badge-green' : 'badge-red'}`}>
                                {r.isAvailable ? '● Active' : '🔧 Maintenance'}
                            </span>
                        </div>

                        <div style={{ fontSize: '12.5px', color: '#475569' }}>
                            🏢 {r.building} &nbsp;•&nbsp; 👥 <strong>{r.capacity}</strong> Seats
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px' }}>
                            <span className="badge badge-violet">{r.roomType}</span>
                            <span style={{ color: '#64748b', fontWeight: 700 }}>{r.bookedSlots || 0} / {r.weeklyCapacity || 30} slots ({r.utilizationPercent || 0}%)</span>
                        </div>

                        <div className="progress-track">
                            <div
                                className="progress-fill"
                                style={{
                                    width: `${Math.max(r.utilizationPercent || 0, 5)}%`,
                                    background: (r.utilizationPercent || 0) > 75 ? '#d97706' : '#2563eb',
                                }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                            <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => setSelectedRoom(r)}>
                                📅 Bookings ({r.bookedSlots || 0})
                            </button>
                            {user.role === 'HOD' && (
                                <button
                                    className={`btn btn-sm ${r.isAvailable ? 'btn-amber' : 'btn-emerald'}`}
                                    onClick={() => toggleAvailability(r)}
                                >
                                    {r.isAvailable ? 'Maintenance' : 'Activate'}
                                </button>
                            )}
                        </div>
                    </div>
                    );
                })}
            </div>

            {/* Add Room Modal */}
            {showAdd && (
                <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
                    <div className="modal-card" style={{ maxWidth: '430px' }} onClick={(e) => e.stopPropagation()}>
                        <h3 style={{ marginBottom: '14px' }}>🏛️ Add Campus Room / Lab</h3>
                        <form onSubmit={handleAddRoom} style={{ display: 'grid', gap: '12px' }}>
                            <div>
                                <label className="input-label">Room Number / Name</label>
                                <input className="input-base" placeholder="e.g. Room 304 or AI Lab" value={newRoom.roomNumber} onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })} required />
                            </div>
                            <div>
                                <label className="input-label">Academic Building</label>
                                <input className="input-base" value={newRoom.building} onChange={(e) => setNewRoom({ ...newRoom, building: e.target.value })} required />
                            </div>
                            <div className="modal-grid-2">
                                <div>
                                    <label className="input-label">Capacity</label>
                                    <input type="number" min={10} max={500} className="input-base" value={newRoom.capacity} onChange={(e) => setNewRoom({ ...newRoom, capacity: e.target.value })} required />
                                </div>
                                <div>
                                    <label className="input-label">Facility Type</label>
                                    <select className="input-base" value={newRoom.roomType} onChange={(e) => setNewRoom({ ...newRoom, roomType: e.target.value })}>
                                        <option value="LECTURE">LECTURE</option>
                                        <option value="LAB">LAB</option>
                                        <option value="SEMINAR">SEMINAR</option>
                                    </select>
                                </div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowAdd(false)}>Cancel</button>
                                <button type="submit" className="btn btn-primary">Save Facility</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Room Schedule Modal */}
            {selectedRoom && (
                <div className="modal-backdrop" onClick={() => setSelectedRoom(null)}>
                    <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                            <h3>📅 {selectedRoom.roomNumber} Schedule</h3>
                            <button className="btn btn-outline btn-sm" onClick={() => setSelectedRoom(null)}>✕</button>
                        </div>
                        {(selectedRoom.schedules || []).length === 0 ? (
                            <p style={{ color: '#64748b', fontSize: '13.5px', padding: '18px 0' }}>This facility currently has no booked sessions.</p>
                        ) : (
                            <div style={{ display: 'grid', gap: '8px' }}>
                                {selectedRoom.schedules.map((s) => (
                                    <div key={s.id} style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: '9px', borderLeft: '4px solid #2563eb', fontSize: '12.5px' }}>
                                        <strong>{s.subject}</strong> ({s.groupName})
                                        <div style={{ color: '#475569', marginTop: '2px' }}>⏰ {s.day} @ {s.time} • 👨‍🏫 {s.professorName}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
