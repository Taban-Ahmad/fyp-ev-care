import React, { useCallback, useEffect, useState } from 'react';
import './Dashboard.css';
import { apiFetch } from '../api';

function statusColor(status) {
  switch (status) {
    case 'Accepted': return '#15803d';
    case 'En route': return '#0ea5e9';
    case 'Arrived': return '#7c3aed';
    case 'Declined': return '#dc2626';
    case 'In progress': return '#b45309';
    case 'Completed': return '#1e4fc0';
    case 'Cancelled': return '#64748b';
    default: return '#5b6b85';
  }
}

export default function MechanicDashboard({ user, onLogout }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/mechanic/bookings');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load bookings');
      setBookings(data.bookings || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    loadBookings();
  }, [loadBookings]);

  const updateStatus = async (booking, status, completionNotes) => {
    setErrorMsg('');
    setNotice('');
    try {
      const res = await apiFetch(`/api/bookings/${booking.id}/status`, {
        method: 'PATCH',
        body: { status, completionNotes }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setNotice(`${booking.id} → ${status}`);
      await loadBookings();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const completeJob = (booking) => {
    const notes = window.prompt('Enter service report / completion note:');
    if (!notes) return;
    updateStatus(booking, 'Completed', notes);
  };

  const renderControls = (booking) => {
    const terminal = ['Completed', 'Cancelled', 'Declined'].includes(booking.status);
    if (terminal) return null;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '14px' }}>
        {booking.status === 'Requested' && (
          <>
            <button className="btn-chip is-active" onClick={() => updateStatus(booking, 'Accepted')}>Accept</button>
            <button className="btn-chip" onClick={() => updateStatus(booking, 'Declined')}>Decline</button>
          </>
        )}
        {(booking.status === 'Accepted' || booking.status === 'Arrived') && (
          <button className="btn-chip is-active" onClick={() => updateStatus(booking, 'In progress')}>Start Job</button>
        )}
        {booking.status === 'In progress' && (
          <button className="btn-chip is-active" onClick={() => completeJob(booking)}>Complete (add report)</button>
        )}
      </div>
    );
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-name">⚡ EV-Care</div>
          <div className="logo-tag">SMART MOBILITY PLATFORM</div>
        </div>

        <nav className="nav">
          <a href="#jobs" className="active" onClick={(e) => e.preventDefault()}>
            <span className="icon">🛠️</span> Service Jobs
          </a>
        </nav>

        <div className="sidebar-note">
          👤 <strong>Logged in as:</strong><br />
          {user?.name || 'Mechanic'} ({user?.email})
          {user?.profile?.orgName && <div style={{ marginTop: '4px' }}>{user.profile.orgName}</div>}
          <div style={{ marginTop: '12px' }}>
            <button
              onClick={onLogout}
              className="btn-primary"
              style={{ padding: '6px 10px', fontSize: '12px', background: '#dc2626' }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <h1>Mechanic Dashboard · Service Jobs</h1>
            <div className="crumb">Sprint 1 MVP · Role: Mechanic · PostgreSQL-backed</div>
          </div>
          <div className="topbar-right">
            <span className="badge">Mechanic</span>
            <div className="avatar">{(user?.name || 'MC').slice(0, 2).toUpperCase()}</div>
          </div>
        </header>

        <section className="content">
          {notice && <p className="notice" style={{ background: '#dcfce7', color: '#166534' }}>{notice}</p>}
          {errorMsg && <p className="notice" style={{ background: '#fee2e2', color: '#991b1b' }}>{errorMsg}</p>}

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0 }}>Incoming & Active Bookings</h3>
              <button className="btn-chip" onClick={loadBookings} disabled={loading}>
                {loading ? 'Loading...' : '↻ Refresh'}
              </button>
            </div>

            {bookings.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>
                No booking requests yet. Owner bookings will appear here for you to accept.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '16px' }}>
                {bookings.map((b) => (
                  <div
                    key={b.id}
                    style={{ padding: '20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <strong>{b.id} · {b.owner?.name || 'Owner'}</strong>
                      <span className="badge" style={{ background: statusColor(b.status) }}>{b.status}</span>
                    </div>
                    <p style={{ fontSize: '13px' }}><strong>Owner:</strong> {b.owner?.name || '—'} ({b.owner?.email || '—'})</p>
                    <p style={{ fontSize: '13px' }}><strong>Vehicle:</strong> {b.vehicle || '—'}</p>
                    <p style={{ fontSize: '13px' }}><strong>Category:</strong> {b.category || '—'}</p>
                    <p style={{ fontSize: '13px' }}><strong>Issue:</strong> {b.description}</p>
                    {b.scheduledAt && <p style={{ fontSize: '13px' }}><strong>Scheduled:</strong> {b.scheduledAt}</p>}
                    {b.address && <p style={{ fontSize: '13px' }}><strong>Address:</strong> {b.address}</p>}
                    {b.completionNotes && (
                      <p style={{ fontSize: '13px', color: 'var(--success)' }}>
                        <strong>Service report:</strong> {b.completionNotes}
                      </p>
                    )}
                    {b.report?.invoice && (
                      <div style={{ marginTop: '8px', fontSize: '12px', color: '#1e4fc0', background: '#e8f0fe', padding: '10px', borderRadius: '8px' }}>
                        <strong>Invoice ({b.report.invoice.currency}):</strong> service {b.report.invoice.serviceCharge} + travel {b.report.invoice.travelCharge} = <strong>{b.report.invoice.total}</strong>
                      </div>
                    )}

                    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px dashed var(--border)' }}>
                      <p style={{ fontSize: '12px', color: 'var(--text-faint)', marginBottom: '8px' }}>Status timeline:</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {b.history.map((h, i) => (
                          <span key={i} className="btn-chip" style={{ fontSize: '11px', background: '#e8f0fe', color: '#1e4fc0' }}>
                            {h.status}
                          </span>
                        ))}
                      </div>
                    </div>

                    {renderControls(b)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
