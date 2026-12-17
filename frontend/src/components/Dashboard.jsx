import React, { useState, useEffect, useCallback } from 'react';
import './Dashboard.css';

const API_BASE = 'http://localhost:5000';
const DEFAULT_LOCATION = { lat: 31.4697, lng: 74.2728 };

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
  const [emergencyType, setEmergencyType] = useState('Towing');

  // BK-03/BK-04: Mechanic search
  const [mechanics, setMechanics] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [selectedMechanic, setSelectedMechanic] = useState(null);

  // BK-05..BK-08: Bookings
  const [bookings, setBookings] = useState([]);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const token = localStorage.getItem('ev_care_token');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  const loadBookings = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/bookings`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setBookings(data.bookings || []);
      }
    } catch (err) {
      /* backend offline - ignore for MVP */
    }
  }, [token]);

  useEffect(() => {
    if (activeTab === 'Bookings & Tracking') {
      loadBookings();
    }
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
  }, [activeTab, loadBookings]);

  // BK-03: Search mechanics by location (browser GPS with fallback)
  const searchMechanics = () => {
    setSearching(true);
    setSearchError('');
    setNotice('');

    const runSearch = async (lat, lng) => {
      try {
        const res = await fetch(`${API_BASE}/api/mechanics?lat=${lat}&lng=${lng}`);
        const data = await res.json();
        if (!res.ok) {
          setMechanics([]);
          setSearchError(data.error || 'No mechanics found');
        } else {
          setMechanics(data.mechanics || []);
        }
      } catch (err) {
        setSearchError('Could not reach the server. Is the backend running?');
      } finally {
        setSearching(false);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => runSearch(pos.coords.latitude, pos.coords.longitude),
        () => runSearch(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng),
        { timeout: 8000 }
      );
    } else {
      runSearch(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng);
    }
  };

  // BK-04: Open booking modal for a chosen mechanic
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
          address: address || null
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
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // BK-05/BK-07: Simulate mechanic status transitions (demo control)
  const updateStatus = async (bookingId, status) => {
    let completionNotes = null;
    if (status === 'Completed') {
      completionNotes = window.prompt('Enter service completion note:');
      if (!completionNotes) return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/bookings/${bookingId}/status`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status, completionNotes })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setNotice(`Booking ${bookingId} → ${status}`);
      loadBookings();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // BK-08: Reschedule
  const rescheduleBooking = async (bookingId) => {
    const newTime = window.prompt('Enter new date & time (e.g. 2026-12-20T14:00):');
    if (!newTime) return;
    try {
      const res = await fetch(`${API_BASE}/api/bookings/${bookingId}/reschedule`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ scheduledAt: newTime })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reschedule failed');
      setNotice(`Booking ${bookingId} rescheduled`);
      loadBookings();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // BK-08: Cancel
  const cancelBooking = async (bookingId) => {
    if (!window.confirm('Cancel this booking before the mechanic is dispatched?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/bookings/${bookingId}/cancel`, {
        method: 'PATCH',
        headers: authHeaders
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cancel failed');
      setNotice(`Booking ${bookingId} cancelled`);
      loadBookings();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleEmergencySubmit = (e) => {
    e.preventDefault();
    setEmergencyModalOpen(false);
    setNotice(`Emergency ${emergencyType} request dispatched. Provider en route.`);
    setActiveTab('Bookings & Tracking');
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
      case 'Declined': return '#dc2626';
      case 'In progress': return '#b45309';
      case 'Completed': return '#1e4fc0';
      case 'Cancelled': return '#64748b';
      default: return '#5b6b85';
    }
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
            <div className="crumb">Sprint 1 MVP · Connected to Mobility Network</div>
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
                  <div className="stat-label">Active Bookings</div>
                  <div className="stat-value">{bookings.filter(b => !['Completed', 'Cancelled'].includes(b.status)).length}</div>
                  <div className="stat-sub">In progress or pending</div>
                </div>
                <div className="card">
                  <div className="stat-label">Completed Jobs</div>
                  <div className="stat-value">{bookings.filter(b => b.status === 'Completed').length}</div>
                  <div className="stat-sub">With service notes</div>
                </div>
                <div className="card">
                  <div className="stat-label">Platform Status</div>
                  <div className="stat-value">Online</div>
                  <div className="stat-sub">API & Map service active</div>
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
                      <button className="btn-chip is-active" onClick={() => openBooking(m)}>
                        Book
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'Bookings & Tracking' && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0 }}>My Bookings & Live Status (BK-05 to BK-08)</h3>
                <button className="btn-chip" onClick={loadBookings}>↻ Refresh</button>
              </div>

              {bookings.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No bookings yet. Use “Find a Mechanic” to create one.</p>
              ) : (
                <div style={{ display: 'grid', gap: '16px' }}>
                  {bookings.map((b) => (
                    <div key={b.id} style={{ padding: '20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                        <strong>{b.id} · {b.mechanicName}</strong>
                        <span className="badge" style={{ background: statusColor(b.status) }}>{b.status}</span>
                      </div>
                      <p style={{ fontSize: '13px' }}><strong>Vehicle:</strong> {b.vehicle}</p>
                      <p style={{ fontSize: '13px' }}><strong>Category:</strong> {b.category}</p>
                      <p style={{ fontSize: '13px' }}><strong>Issue:</strong> {b.description}</p>
                      {b.scheduledAt && <p style={{ fontSize: '13px' }}><strong>Scheduled:</strong> {b.scheduledAt}</p>}
                      {b.completionNotes && (
                        <p style={{ fontSize: '13px', color: 'var(--success)' }}><strong>Completion notes:</strong> {b.completionNotes}</p>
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

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '14px' }}>
                        {b.status === 'Requested' && (
                          <>
                            <button className="btn-chip is-active" onClick={() => updateStatus(b.id, 'Accepted')}>Simulate Accept</button>
                            <button className="btn-chip" onClick={() => updateStatus(b.id, 'Declined')}>Simulate Decline</button>
                          </>
                        )}
                        {b.status === 'Accepted' && (
                          <button className="btn-chip is-active" onClick={() => updateStatus(b.id, 'In progress')}>Simulate Start Job</button>
                        )}
                        {b.status === 'In progress' && (
                          <button className="btn-chip is-active" onClick={() => updateStatus(b.id, 'Completed')}>Simulate Complete (add notes)</button>
                        )}
                        {!['In progress', 'Completed', 'Cancelled', 'Declined'].includes(b.status) && (
                          <>
                            <button className="btn-chip" onClick={() => rescheduleBooking(b.id)}>Reschedule</button>
                            <button className="btn-chip" style={{ color: '#dc2626' }} onClick={() => cancelBooking(b.id)}>Cancel</button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Emergency SOS Modal */}
      {emergencyModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
          <div className="card" style={{ width: '100%', maxWidth: '440px' }}>
            <h2>🚨 Emergency Roadside Assistance</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>Select emergency type and share GPS location.</p>
            <form onSubmit={handleEmergencySubmit} style={{ display: 'grid', gap: '14px' }}>
              <div className="field">
                <label>Emergency Type</label>
                <select value={emergencyType} onChange={(e) => setEmergencyType(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <option value="Towing">Flatbed Towing Service</option>
                  <option value="Mobile Mechanic">Mobile Battery / Mechanic Rescue</option>
                </select>
              </div>
              <div className="field">
                <label>Issue Description</label>
                <textarea
                  rows="3"
                  placeholder="Describe your emergency breakdown..."
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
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
                <select
                  value={selectedVehicle}
                  onChange={(e) => setSelectedVehicle(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.make} {v.model} ({v.plate})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Service Category</label>
                <select
                  value={issueCategory}
                  onChange={(e) => setIssueCategory(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                >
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
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                />
              </div>
              <div className="field">
                <label>Service Address</label>
                <input
                  type="text"
                  placeholder="Where should the mechanic meet you?"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                />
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
