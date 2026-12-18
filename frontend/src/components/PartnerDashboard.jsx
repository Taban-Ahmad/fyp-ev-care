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

export default function PartnerDashboard({ user, onLogout }) {
  const [emergencies, setEmergencies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadEmergencies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/partner/emergencies');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load emergency requests');
      setEmergencies(data.emergencies || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    loadEmergencies();
  }, [loadEmergencies]);

  const updateStatus = async (request, status, completionNotes) => {
    setErrorMsg('');
    setNotice('');
    try {
      const res = await apiFetch(`/api/emergency/${request.id}/status`, {
        method: 'PATCH',
        body: { status, completionNotes }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setNotice(`${request.id} → ${status}`);
      await loadEmergencies();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const completeJob = (request) => {
    const notes = window.prompt('Enter emergency service report note:');
    if (!notes) return;
    updateStatus(request, 'Completed', notes);
  };

  const tickTracking = async (request) => {
    setBusyId(request.id);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/requests/${request.id}/tick`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tracking update failed');
      setNotice(`${request.id} → ${data.tracking.status} (ETA ${data.tracking.etaMinutes} min)`);
      await loadEmergencies();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const renderControls = (request) => {
    const terminal = ['Completed', 'Cancelled', 'Declined'].includes(request.status);
    if (terminal) return null;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '14px' }}>
        {(request.status === 'Accepted' || request.status === 'Arrived') && (
          <button className="btn-chip is-active" onClick={() => updateStatus(request, 'In progress')}>Start Job</button>
        )}
        {request.status === 'In progress' && (
          <button className="btn-chip is-active" onClick={() => completeJob(request)}>Complete (add report)</button>
        )}
        {request.location && request.providerLocation && (
          <button
            className="btn-chip"
            onClick={() => tickTracking(request)}
            disabled={busyId === request.id}
          >
            {busyId === request.id ? 'Updating...' : '▶ Simulate Movement'}
          </button>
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
          <a href="#requests" className="active" onClick={(e) => e.preventDefault()}>
            <span className="icon">🚨</span> Emergency Requests
          </a>
        </nav>

        <div className="sidebar-note">
          👤 <strong>Logged in as:</strong><br />
          {user?.name || 'Partner'} ({user?.email})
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
            <h1>Partner Dashboard · Roadside Requests</h1>
            <div className="crumb">Sprint 1 MVP · Role: Roadside Partner · PostgreSQL-backed</div>
          </div>
          <div className="topbar-right">
            <span className="badge">Partner</span>
            <div className="avatar">{(user?.name || 'PR').slice(0, 2).toUpperCase()}</div>
          </div>
        </header>

        <section className="content">
          {notice && <p className="notice" style={{ background: '#dcfce7', color: '#166534' }}>{notice}</p>}
          {errorMsg && <p className="notice" style={{ background: '#fee2e2', color: '#991b1b' }}>{errorMsg}</p>}

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0 }}>Assigned & Incoming Emergencies</h3>
              <button className="btn-chip" onClick={loadEmergencies} disabled={loading}>
                {loading ? 'Loading...' : '↻ Refresh'}
              </button>
            </div>

            {emergencies.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>
                No emergency requests yet. Owner SOS requests will appear here for dispatch.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '16px' }}>
                {emergencies.map((r) => (
                  <div
                    key={r.id}
                    style={{ padding: '20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <strong>{r.id} · {r.owner?.name || 'Owner'}</strong>
                      <span className="badge" style={{ background: statusColor(r.status) }}>{r.status}</span>
                    </div>
                    <p style={{ fontSize: '13px' }}><strong>Owner:</strong> {r.owner?.name || '—'} ({r.owner?.email || '—'})</p>
                    <p style={{ fontSize: '13px' }}><strong>Emergency:</strong> {r.emergencyType}</p>
                    <p style={{ fontSize: '13px' }}><strong>Vehicle:</strong> {r.vehicle || '—'}</p>
                    <p style={{ fontSize: '13px' }}><strong>Issue:</strong> {r.description}</p>
                    {r.address && <p style={{ fontSize: '13px' }}><strong>Address:</strong> {r.address}</p>}
                    {r.location && (
                      <p style={{ fontSize: '13px' }}>
                        <strong>Location:</strong> {r.location.lat.toFixed(4)}, {r.location.lng.toFixed(4)}
                      </p>
                    )}
                    {r.etaMinutes != null && (
                      <p style={{ fontSize: '13px' }}><strong>ETA:</strong> {r.etaMinutes} min</p>
                    )}
                    {r.completionNotes && (
                      <p style={{ fontSize: '13px', color: 'var(--success)' }}>
                        <strong>Service report:</strong> {r.completionNotes}
                      </p>
                    )}
                    {r.report?.invoice && (
                      <div style={{ marginTop: '8px', fontSize: '12px', color: '#1e4fc0', background: '#e8f0fe', padding: '10px', borderRadius: '8px' }}>
                        <strong>Invoice ({r.report.invoice.currency}):</strong> service {r.report.invoice.serviceCharge} + travel {r.report.invoice.travelCharge} = <strong>{r.report.invoice.total}</strong>
                      </div>
                    )}

                    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px dashed var(--border)' }}>
                      <p style={{ fontSize: '12px', color: 'var(--text-faint)', marginBottom: '8px' }}>Status timeline:</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {r.history.map((h, i) => (
                          <span key={i} className="btn-chip" style={{ fontSize: '11px', background: '#e8f0fe', color: '#1e4fc0' }}>
                            {h.status}
                          </span>
                        ))}
                      </div>
                    </div>

                    {renderControls(r)}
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
