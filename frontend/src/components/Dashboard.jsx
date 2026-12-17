import React, { useState, useEffect, useCallback } from 'react';
import './Dashboard.css';

const API_BASE = 'http://localhost:5000';
// Demo location (Lahore) a few km from seeded providers so tracking visibly progresses.
const DEFAULT_LOCATION = { lat: 31.4500, lng: 74.2500 };

function haversineKm(a, b) {
  if (!a || !b) return 0;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function getPosition() {
  return new Promise((resolve) => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve(DEFAULT_LOCATION),
        { timeout: 8000 }
      );
    } else {
      resolve(DEFAULT_LOCATION);
    }
  });
}

export default function Dashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('Overview');
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);

  // BK-01: Garage vehicles
  const [vehicles] = useState([
    { id: 'v1', make: 'Tesla', model: 'Model Y Long Range', plate: 'ABC-2026', battery: '94.5%', mileage: '18,420 km' },
    { id: 'v2', make: 'MG', model: 'ZS EV', plate: 'XYZ-7890', battery: '89.0%', mileage: '24,100 km' }
  ]);
  const [selectedVehicle, setSelectedVehicle] = useState('v1');
  const [issueCategory, setIssueCategory] = useState('Periodic Maintenance & Diagnostics');
  const [issueDescription, setIssueDescription] = useState('');
  const [address, setAddress] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');

  // Emergency form
  const [emergencyType, setEmergencyType] = useState('Towing');
  const [emergencyDescription, setEmergencyDescription] = useState('');
  const [emergencyVehicle, setEmergencyVehicle] = useState('v1');

  // Mechanic search
  const [mechanics, setMechanics] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [selectedMechanic, setSelectedMechanic] = useState(null);
  const [searchLocation, setSearchLocation] = useState(DEFAULT_LOCATION);

  // Unified requests
  const [requests, setRequests] = useState([]);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busyId, setBusyId] = useState(null);

  const token = localStorage.getItem('ev_care_token');
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  const loadRequests = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/requests`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('ev_care_token')}` }
      });
      if (res.ok) {
        const data = await res.json();
        setRequests(data.requests || []);
      }
    } catch {
      /* backend offline - ignore for MVP */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (activeTab === 'Overview') {
      const revenue = [40, 55, 45, 68, 60, 80, 70, 78];
      const chart = document.getElementById('chart');
      if (chart) {
        chart.innerHTML = '';
        revenue.forEach((h) => {
          const wrap = document.createElement('div');
          wrap.className = 'bar-wrap';
          const bar = document.createElement('div');
          bar.className = 'bar';
          bar.style.height = h + '%';
          wrap.appendChild(bar);
          chart.appendChild(wrap);
        });
      }
    }
  }, [activeTab]);

  const activeRequests = requests.filter((r) => !['Completed', 'Cancelled', 'Declined'].includes(r.status));

  // BK-03: Search mechanics
  const searchMechanics = async () => {
    setSearching(true);
    setSearchError('');
    setNotice('');

    const fetchMechanics = async (loc) => {
      const res = await fetch(`${API_BASE}/api/mechanics?lat=${loc.lat}&lng=${loc.lng}`);
      const data = await res.json();
      return { ok: res.ok, data };
    };

    try {
      const real = await getPosition();
      let { ok, data } = await fetchMechanics(real);
      let usedLoc = real;

      // Demo fallback: if no mechanics serve the real GPS location, retry at demo location
      if (!ok) {
        usedLoc = DEFAULT_LOCATION;
        ({ ok, data } = await fetchMechanics(DEFAULT_LOCATION));
        if (ok) setNotice('No mechanics at your real location — showing demo mechanics near Lahore.');
      }

      setSearchLocation(usedLoc);
      if (!ok) {
        setMechanics([]);
        setSearchError(data.error || 'No mechanics found');
      } else {
        setMechanics(data.mechanics || []);
      }
    } catch {
      setSearchError('Could not reach the server. Is the backend running?');
    } finally {
      setSearching(false);
    }
  };

  const openBooking = (mechanic) => {
    setSelectedMechanic(mechanic);
    setBookingModalOpen(true);
    setNotice('');
    setErrorMsg('');
  };

  // BK-04: Create booking
  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const veh = vehicles.find((v) => v.id === selectedVehicle);
    try {
      const res = await fetch(`${API_BASE}/api/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          mechanicId: selectedMechanic.id,
          vehicle: `${veh.make} ${veh.model} (${veh.plate})`,
          category: issueCategory,
          description: issueDescription,
          scheduledAt: scheduledAt || null,
          address: address || null,
          lat: searchLocation.lat,
          lng: searchLocation.lng
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking failed');

      setBookingModalOpen(false);
      setIssueDescription('');
      setAddress('');
      setScheduledAt('');
      setNotice(`Booking ${data.booking.id} sent to ${selectedMechanic.name}`);
      setActiveTab('Bookings & Tracking');
      loadRequests();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // RA-01/02: Create emergency request
  const handleEmergencySubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const veh = vehicles.find((v) => v.id === emergencyVehicle);

    const createEmergency = async (loc) => {
      const res = await fetch(`${API_BASE}/api/emergency`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          emergencyType,
          vehicle: veh ? `${veh.make} ${veh.model} (${veh.plate})` : null,
          description: emergencyDescription,
          lat: loc.lat,
          lng: loc.lng
        })
      });
      return { ok: res.ok, data: await res.json() };
    };

    try {
      const real = await getPosition();
      let { ok, data } = await createEmergency(real);

      // Demo fallback: retry at demo location if no partner serves the real GPS location
      if (!ok && real.lat !== DEFAULT_LOCATION.lat) {
        ({ ok, data } = await createEmergency(DEFAULT_LOCATION));
        if (ok) setNotice('No partner at your real location — dispatched using demo location.');
      }

      if (!ok) throw new Error(data.error || 'Emergency request failed');

      setEmergencyModalOpen(false);
      setEmergencyDescription('');
      setNotice(`Emergency dispatched to ${data.request.providerName} (ETA ${data.request.etaMinutes} min)`);
      setActiveTab('Bookings & Tracking');
      loadRequests();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const patch = async (url, body, successMsg) => {
    try {
      const res = await fetch(`${API_BASE}${url}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      if (successMsg) setNotice(successMsg);
      await loadRequests();
      return true;
    } catch (err) {
      setErrorMsg(err.message);
      return false;
    }
  };

  const requestStatusPath = (r) =>
    r.type === 'booking' ? `/api/bookings/${r.id}/status` : `/api/emergency/${r.id}/status`;

  const updateStatus = async (r, status) => {
    let completionNotes = null;
    if (status === 'Completed') {
      completionNotes = window.prompt('Enter service report / completion note:');
      if (!completionNotes) return;
    }
    await patch(requestStatusPath(r), { status, completionNotes }, `${r.id} → ${status}`);
  };

  const rescheduleBooking = async (r) => {
    const newTime = window.prompt('Enter new date & time (e.g. 2026-12-20T14:00):');
    if (!newTime) return;
    await patch(`/api/bookings/${r.id}/reschedule`, { scheduledAt: newTime }, `${r.id} rescheduled`);
  };

  const cancelRequest = async (r) => {
    if (!window.confirm('Cancel this request before the provider starts the job?')) return;
    const path = r.type === 'booking' ? `/api/bookings/${r.id}/cancel` : `/api/emergency/${r.id}/cancel`;
    await patch(path, null, `${r.id} cancelled`);
  };

  // Live tracking simulation tick
  const tickTracking = async (r) => {
    setBusyId(r.id);
    try {
      const res = await fetch(`${API_BASE}/api/requests/${r.id}/tick`, {
        method: 'POST',
        headers: authHeaders
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tracking update failed');
      await loadRequests();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const navItems = [
    { name: 'Overview', icon: '▦' },
    { name: 'My EV Garage', icon: '🚗' },
    { name: 'Find a Mechanic', icon: '🔎' },
    { name: 'Bookings & Tracking', icon: '◎' }
  ];

  const statusColor = (status) => {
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
  };

  const renderTracking = (r) => {
    if (!r.location || !r.providerLocation) return null;
    const remaining = haversineKm(r.providerLocation, r.location);
    const progress = Math.min(1, Math.max(0, 1 - remaining / 12));
    const ended = ['Completed', 'Cancelled', 'Declined'].includes(r.status);
    return (
      <div style={{ marginTop: '14px', padding: '16px', background: '#eef4ff', borderRadius: '10px', border: '1px solid #c7dbff' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <strong style={{ fontSize: '13px', color: '#1e4fc0' }}>📍 Live Tracking</strong>
          <span style={{ fontSize: '13px', fontWeight: 700, color: '#1e4fc0' }}>
            {ended ? r.status : `ETA ${r.etaMinutes ?? '-'} min`}
          </span>
        </div>
        <div style={{ position: 'relative', height: '10px', background: '#c7dbff', borderRadius: '999px', margin: '14px 0 6px' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, height: '10px', width: `${progress * 100}%`, background: 'linear-gradient(90deg,#1e4fc0,#2b8fe8)', borderRadius: '999px' }} />
          <span style={{ position: 'absolute', left: `calc(${progress * 100}% - 9px)`, top: '-5px', fontSize: '16px' }}>🚚</span>
          <span style={{ position: 'absolute', right: '-4px', top: '-5px', fontSize: '16px' }}>🏠</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#5b6b85' }}>
          <span>{r.providerName}</span>
          <span>{remaining.toFixed(1)} km away</span>
        </div>
        {!ended && (
          <button
            className="btn-chip is-active"
            style={{ marginTop: '12px' }}
            onClick={() => tickTracking(r)}
            disabled={busyId === r.id}
          >
            {busyId === r.id ? 'Updating...' : '▶ Simulate Provider Movement'}
          </button>
        )}
      </div>
    );
  };

  const renderControls = (r) => {
    const buttons = [];
    const isBooking = r.type === 'booking';
    const terminal = ['Completed', 'Cancelled', 'Declined'].includes(r.status);

    if (terminal) return null;

    if (r.status === 'Requested') {
      buttons.push(<button key="acc" className="btn-chip is-active" onClick={() => updateStatus(r, 'Accepted')}>Simulate Accept</button>);
      buttons.push(<button key="dec" className="btn-chip" onClick={() => updateStatus(r, 'Declined')}>Simulate Decline</button>);
    }
    if (r.status === 'Accepted' && !isBooking) {
      buttons.push(<button key="start" className="btn-chip is-active" onClick={() => updateStatus(r, 'In progress')}>Simulate Start Job</button>);
    }
    if (r.status === 'Accepted' && isBooking) {
      buttons.push(<button key="start" className="btn-chip is-active" onClick={() => updateStatus(r, 'In progress')}>Simulate Start Job</button>);
    }
    if (r.status === 'Arrived') {
      buttons.push(<button key="start2" className="btn-chip is-active" onClick={() => updateStatus(r, 'In progress')}>Simulate Start Job</button>);
    }
    if (r.status === 'In progress') {
      buttons.push(<button key="done" className="btn-chip is-active" onClick={() => updateStatus(r, 'Completed')}>Simulate Complete (add report)</button>);
    }
    if (isBooking && !['In progress'].includes(r.status)) {
      buttons.push(<button key="resch" className="btn-chip" onClick={() => rescheduleBooking(r)}>Reschedule</button>);
    }
    if (!['In progress'].includes(r.status)) {
      buttons.push(<button key="cancel" className="btn-chip" style={{ color: '#dc2626' }} onClick={() => cancelRequest(r)}>Cancel</button>);
    }
    return <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '14px' }}>{buttons}</div>;
  };

  return (
    <div className="app">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-name">⚡ EV-Care</div>
          <div className="logo-tag">SMART MOBILITY PLATFORM</div>
        </div>

        <nav className="nav">
          {navItems.map((item) => (
            <a
              key={item.name}
              href={`#${item.name}`}
              className={activeTab === item.name ? 'active' : ''}
              onClick={(e) => { e.preventDefault(); setActiveTab(item.name); }}
            >
              <span className="icon">{item.icon}</span> {item.name}
            </a>
          ))}
        </nav>

        <div className="sidebar-note">
          👤 <strong>Logged in as:</strong><br />
          {user?.name || 'EV Owner'} ({user?.email})
          <div style={{ marginTop: '12px' }}>
            <button onClick={onLogout} className="btn-primary" style={{ padding: '6px 10px', fontSize: '12px', background: '#dc2626' }}>
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="main">
        <header className="topbar">
          <div>
            <h1>EV Care Portal · {activeTab}</h1>
            <div className="crumb">Sprint 1 MVP · SQLite-backed · Live tracking (simulated)</div>
          </div>
          <div className="topbar-right">
            <button className="btn-chip" style={{ background: '#fee2e2', color: '#dc2626', borderColor: '#f87171' }} onClick={() => setEmergencyModalOpen(true)}>
              🚨 Emergency SOS
            </button>
            <div className="avatar">{(user?.name || 'EO').slice(0, 2).toUpperCase()}</div>
          </div>
        </header>

        <section className="content">
          {notice && <p className="notice" style={{ background: '#dcfce7', color: '#166534' }}>{notice}</p>}
          {errorMsg && <p className="notice" style={{ background: '#fee2e2', color: '#991b1b' }}>{errorMsg}</p>}

          {activeTab === 'Overview' && (
            <>
              <div className="hero">
                <div>
                  <span className="badge">EV Owner Dashboard</span>
                  <h2>Care for your electric vehicle</h2>
                  <p>Book local mechanics, request roadside assistance, and manage your vehicle health in real time.</p>
                </div>
                <div className="bolt">⚡</div>
              </div>

              <div className="stats">
                <div className="card">
                  <div className="stat-label">Registered EVs</div>
                  <div className="stat-value">{vehicles.length}</div>
                  <div className="stat-sub">Active garage profiles</div>
                </div>
                <div className="card">
                  <div className="stat-label">Active Requests</div>
                  <div className="stat-value">{activeRequests.length}</div>
                  <div className="stat-sub">Bookings & emergencies</div>
                </div>
                <div className="card">
                  <div className="stat-label">Completed Jobs</div>
                  <div className="stat-value">{requests.filter((r) => r.status === 'Completed').length}</div>
                  <div className="stat-sub">With service reports</div>
                </div>
                <div className="card">
                  <div className="stat-label">Platform Status</div>
                  <div className="stat-value">Online</div>
                  <div className="stat-sub">SQLite + API active</div>
                </div>
              </div>

              <div className="lower">
                <div className="card">
                  <h3>Service Activity Trend</h3>
                  <div className="chart" id="chart"></div>
                  <p className="chart-note">Monthly maintenance & roadside request frequency.</p>
                </div>

                <div className="card">
                  <h3>Quick Actions</h3>
                  <div className="shortcut-row" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <button className="btn-primary" onClick={() => setActiveTab('Find a Mechanic')}>
                      🔎 Find & Book a Mechanic
                    </button>
                    <button className="btn-chip is-active" onClick={() => setEmergencyModalOpen(true)}>
                      🚨 Request Roadside Towing
                    </button>
                    <button className="btn-chip" onClick={() => setActiveTab('My EV Garage')}>
                      🚗 Manage Garage Vehicles
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'My EV Garage' && (
            <div className="card">
              <h3>My EV Garage (Vehicle Selection - BK-01)</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>Select or manage your registered electric vehicles for accurate booking and maintenance tracking.</p>
              <div style={{ display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
                {vehicles.map((v) => (
                  <div key={v.id} style={{ padding: '20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <h4>{v.make} {v.model}</h4>
                    <p style={{ margin: '6px 0', fontSize: '13px', color: 'var(--text-muted)' }}>License Plate: <strong>{v.plate}</strong></p>
                    <p style={{ margin: '6px 0', fontSize: '13px', color: 'var(--text-muted)' }}>Battery SOH: <strong>{v.battery}</strong></p>
                    <p style={{ margin: '6px 0', fontSize: '13px', color: 'var(--text-muted)' }}>Mileage: <strong>{v.mileage}</strong></p>
                    <button
                      className="btn-primary"
                      style={{ marginTop: '12px', fontSize: '13px', padding: '8px' }}
                      onClick={() => { setSelectedVehicle(v.id); setActiveTab('Find a Mechanic'); }}
                    >
                      Book Service for this EV
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'Find a Mechanic' && (
            <div className="card">
              <h3>Find Mechanics Near You (BK-03)</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>
                We use your location to list mechanics whose service area covers you, sorted by distance.
              </p>
              <button className="btn-primary" style={{ maxWidth: '260px' }} onClick={searchMechanics} disabled={searching}>
                {searching ? 'Searching...' : '📍 Search Mechanics Near Me'}
              </button>

              {searchError && <p className="notice" style={{ background: '#fee2e2', color: '#991b1b', marginTop: '16px' }}>{searchError}</p>}

              <div style={{ display: 'grid', gap: '14px', marginTop: '20px' }}>
                {mechanics.map((m) => (
                  <div key={m.id} style={{ padding: '18px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <h4>{m.name}</h4>
                        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          ⭐ {m.rating} · {m.distanceKm} km away · Base fee PKR {m.baseFee}
                        </p>
                        <p style={{ fontSize: '12px', color: 'var(--text-faint)', marginTop: '4px' }}>
                          Skills: {m.skills.join(', ')}
                        </p>
                      </div>
                      <button className="btn-chip is-active" onClick={() => openBooking(m)}>Book</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'Bookings & Tracking' && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0 }}>My Requests & Live Tracking</h3>
                <button className="btn-chip" onClick={loadRequests}>↻ Refresh</button>
              </div>

              {requests.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No requests yet. Book a mechanic or request emergency help to get started.</p>
              ) : (
                <div style={{ display: 'grid', gap: '16px' }}>
                  {requests.map((r) => (
                    <div key={r.id} style={{ padding: '20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span className="btn-chip" style={{ background: r.type === 'emergency' ? '#fee2e2' : '#e8f0fe', color: r.type === 'emergency' ? '#dc2626' : '#1e4fc0', fontSize: '11px' }}>
                            {r.type === 'emergency' ? '🚨 EMERGENCY' : '🛠️ BOOKING'}
                          </span>
                          <strong>{r.id} · {r.providerName}</strong>
                        </div>
                        <span className="badge" style={{ background: statusColor(r.status) }}>{r.status}</span>
                      </div>
                      <p style={{ fontSize: '13px' }}><strong>Vehicle:</strong> {r.vehicle || '—'}</p>
                      {r.type === 'booking' ? (
                        <p style={{ fontSize: '13px' }}><strong>Category:</strong> {r.category}</p>
                      ) : (
                        <p style={{ fontSize: '13px' }}><strong>Emergency:</strong> {r.emergencyType}</p>
                      )}
                      <p style={{ fontSize: '13px' }}><strong>Issue:</strong> {r.description}</p>
                      {r.scheduledAt && <p style={{ fontSize: '13px' }}><strong>Scheduled:</strong> {r.scheduledAt}</p>}
                      {r.completionNotes && (
                        <p style={{ fontSize: '13px', color: 'var(--success)' }}><strong>Service report:</strong> {r.completionNotes}</p>
                      )}
                      {r.report?.invoice && (
                        <div style={{ marginTop: '8px', fontSize: '12px', color: '#1e4fc0', background: '#e8f0fe', padding: '10px', borderRadius: '8px' }}>
                          <strong>Invoice ({r.report.invoice.currency}):</strong> service {r.report.invoice.serviceCharge} + travel {r.report.invoice.travelCharge} = <strong>{r.report.invoice.total}</strong>
                        </div>
                      )}

                      {renderTracking(r)}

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
          )}
        </section>
      </div>

      {/* Emergency SOS Modal (RA-01/02) */}
      {emergencyModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
          <div className="card" style={{ width: '100%', maxWidth: '460px' }}>
            <h2>🚨 Emergency Roadside Assistance</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>Select emergency type; we auto-match the nearest partner and share your GPS location.</p>
            <form onSubmit={handleEmergencySubmit} style={{ display: 'grid', gap: '14px' }}>
              <div className="field">
                <label>Emergency Type (RA-01)</label>
                <select value={emergencyType} onChange={(e) => setEmergencyType(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <option value="Towing">Flatbed Towing Service</option>
                  <option value="Mobile Mechanic">Mobile Battery / Mechanic Rescue</option>
                </select>
              </div>
              <div className="field">
                <label>Vehicle</label>
                <select value={emergencyVehicle} onChange={(e) => setEmergencyVehicle(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.make} {v.model} ({v.plate})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Issue Description (RA-02)</label>
                <textarea
                  rows="3"
                  placeholder="Describe your emergency breakdown..."
                  value={emergencyDescription}
                  onChange={(e) => setEmergencyDescription(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button type="button" className="btn-chip" style={{ flex: 1 }} onClick={() => setEmergencyModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary" style={{ flex: 1, background: '#dc2626' }}>Confirm & Dispatch</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mechanic Booking Modal (BK-01, BK-02, BK-04) */}
      {bookingModalOpen && selectedMechanic && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
          <div className="card" style={{ width: '100%', maxWidth: '480px' }}>
            <h2>🛠️ Book {selectedMechanic.name}</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>
              {selectedMechanic.distanceKm} km away · ⭐ {selectedMechanic.rating} · Base fee PKR {selectedMechanic.baseFee}
            </p>
            <form onSubmit={handleBookingSubmit} style={{ display: 'grid', gap: '14px' }}>
              <div className="field">
                <label>Select Vehicle (BK-01)</label>
                <select value={selectedVehicle} onChange={(e) => setSelectedVehicle(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.make} {v.model} ({v.plate})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Service Category</label>
                <select value={issueCategory} onChange={(e) => setIssueCategory(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <option value="Periodic Maintenance & Diagnostics">Periodic Maintenance & Diagnostics</option>
                  <option value="Brake & Suspension Inspection">Brake & Suspension Inspection</option>
                  <option value="Charging Port Repair">Charging Port Repair</option>
                  <option value="Battery Health Check">Battery Health Check</option>
                </select>
              </div>
              <div className="field">
                <label>Issue Description (BK-02)</label>
                <textarea
                  rows="3"
                  placeholder="Describe symptoms, error codes, or noises..."
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                  required
                />
              </div>
              <div className="field">
                <label>Preferred Date & Time</label>
                <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }} />
              </div>
              <div className="field">
                <label>Service Address</label>
                <input type="text" placeholder="Where should the mechanic meet you?" value={address} onChange={(e) => setAddress(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }} />
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button type="button" className="btn-chip" style={{ flex: 1 }} onClick={() => setBookingModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Confirm Booking</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
