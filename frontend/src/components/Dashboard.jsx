import React, { useState, useEffect } from 'react';
import './Dashboard.css';

export default function Dashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('Overview');
  const [role, setRole] = useState('Owner');
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [mechanicModalOpen, setMechanicModalOpen] = useState(false);
  const [emergencyType, setEmergencyType] = useState('Towing');
  const [issueDescription, setIssueDescription] = useState('');
  const [bookingStatus, setBookingStatus] = useState(null);

  useEffect(() => {
    // Render chart bars when Overview tab is active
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

  const handleEmergencySubmit = (e) => {
    e.preventDefault();
    setBookingStatus({
      id: 'RSA-' + Math.floor(1000 + Math.random() * 9000),
      type: emergencyType,
      status: 'Dispatched (Live Tracking Active)',
      eta: '12 mins',
      partner: 'EcoRescue Mobile Unit #4'
    });
    setEmergencyModalOpen(false);
  };

  const handleMechanicSubmit = (e) => {
    e.preventDefault();
    setBookingStatus({
      id: 'BK-' + Math.floor(1000 + Math.random() * 9000),
      type: 'Doorstep Mechanic Service',
      status: 'Pending Partner Acceptance',
      eta: 'Scheduled',
      partner: 'Searching nearby certified garage...'
    });
    setMechanicModalOpen(false);
  };

  const navItems = [
    { name: 'Executive Overview', icon: '▦' },
    { name: 'Branches', icon: '◻' },
    { name: 'Live Tracking', icon: '◎' },
    { name: 'Tracking History', icon: '◷' },
    { name: 'Location Policies', icon: '◆' },
    { name: 'Managers & Staff', icon: '◻' },
    { name: 'Revenue', icon: '◻' },
    { name: 'Service Performance', icon: '◻' },
    { name: 'Customers', icon: '◻' },
    { name: 'Access Control', icon: '🔒' },
    { name: 'Audit Logs', icon: '◻' },
    { name: 'Settings', icon: '◻' },
    { name: 'EV Garage & Bookings', icon: '🚗' }
  ];

  return (
    <div className="app">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-name">⚡ EV-Care</div>
          <div className="logo-tag">SYSTEM · V5 TRACKING</div>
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
          🔒 <strong>Role-based navigation</strong><br />
          Each role sees only its permitted modules.
          <div style={{ marginTop: '10px' }}>
            <button onClick={onLogout} className="btn-primary" style={{ padding: '6px 10px', fontSize: '12px' }}>
              Sign Out ({user?.name || 'User'})
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="main">
        <header className="topbar">
          <div>
            <h1>Portal · {activeTab}</h1>
            <div className="crumb">EV-Care System · Pakistan (LoggedIn: {user?.email})</div>
          </div>
          <div className="topbar-right">
            <button className="btn-chip" style={{ background: '#ef4444', color: '#fff' }} onClick={() => setEmergencyModalOpen(true)}>
              🚨 Emergency SOS
            </button>
            <label htmlFor="roleSelect">Preview role</label>
            <select id="roleSelect" value={role} onChange={(e) => setRole(e.target.value)}>
              <option>Owner</option>
              <option>Manager</option>
              <option>Staff</option>
              <option>Mechanic</option>
              <option>Customer</option>
            </select>
            <div className="avatar">{(user?.name || 'OW').slice(0, 2).toUpperCase()}</div>
          </div>
        </header>

        <section className="content">
          <p className="notice">
            PROTOTYPE MODE · Locations are sample-only until an active job participant explicitly enables device GPS or demo updates. Role: <strong>{role}</strong>.
          </p>

          {activeTab === 'Executive Overview' && (
            <>
              <div className="hero">
                <div>
                  <span className="badge">Owner Portal</span>
                  <h2>Owner executive overview</h2>
                  <p>High-level view of EV-Care System business performance and governance.</p>
                </div>
                <div className="bolt">⚡</div>
              </div>

              {/* Stats */}
              <div className="stats">
                <div className="card">
                  <div className="stat-label">Gross service value</div>
                  <div className="stat-value">PKR 10,700</div>
                  <div className="stat-sub">Sample transactions</div>
                </div>
                <div className="card">
                  <div className="stat-label">Bookings</div>
                  <div className="stat-value">{bookingStatus ? '4' : '3'}</div>
                  <div className="stat-sub">Active & sample bookings</div>
                </div>
                <div className="card">
                  <div className="stat-label">Branches</div>
                  <div className="stat-value">1 active</div>
                  <div className="stat-sub">2 planned</div>
                </div>
                <div className="card">
                  <div className="stat-label">Team members</div>
                  <div className="stat-value">4</div>
                  <div className="stat-sub">Sample roster</div>
                </div>
              </div>

              {/* Lower grid */}
              <div className="lower">
                <div className="card">
                  <h3>Revenue trend</h3>
                  <div className="chart" id="chart"></div>
                  <p className="chart-note">Illustrative sample trend — not live financial data.</p>
                </div>

                <div className="card">
                  <h3>Owner shortcuts & Quick Actions</h3>
                  <div className="shortcut-row" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <button className="btn-primary" onClick={() => setMechanicModalOpen(true)}>Book Doorstep Mechanic</button>
                    <button className="btn-chip is-active" onClick={() => setActiveTab('Live Tracking')}>Live tracking map</button>
                    <button className="btn-chip" onClick={() => setActiveTab('Revenue')}>Revenue reports</button>
                    <button className="btn-chip" onClick={() => setActiveTab('Audit Logs')}>Audit logs</button>
                  </div>
                </div>
              </div>

              {bookingStatus && (
                <div className="card" style={{ background: '#e8f0fe', border: '1px solid #2b8fe8' }}>
                  <h3>Active Dispatch Notice: {bookingStatus.id}</h3>
                  <p>Type: {bookingStatus.type} | Status: {bookingStatus.status} | Assigned: {bookingStatus.partner} | ETA: {bookingStatus.eta}</p>
                </div>
              )}
            </>
          )}

          {activeTab === 'Live Tracking' && (
            <div className="card">
              <h3>Live GPS Tracking & Route Navigation</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>Real-time location stream for dispatched technicians and tow vehicles.</p>
              <div style={{ background: '#e2e8f0', height: '350px', borderRadius: '10px', position: 'relative', display: 'grid', placeItems: 'center' }}>
                <div style={{ background: '#fff', padding: '12px 20px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
                  📍 Active Provider: <strong>EcoRescue Unit #4</strong> (ETA: 12 mins) <br />
                  <span style={{ fontSize: '12px', color: '#15803d' }}>● GPS Signal Stable (Lat: 31.4700, Long: 74.2700)</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'EV Garage & Bookings' && (
            <div className="card">
              <h3>My EV Garage & Active Bookings</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>Manage your electric vehicles, battery health, and service appointments.</p>
              <div style={{ display: 'grid', gap: '16px' }}>
                <div style={{ padding: '16px', background: '#f8fafc', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <h4>Tesla Model Y (Primary)</h4>
                  <p>Battery SOH: 94.5% • Mileage: 18,420 km</p>
                  <button className="btn-chip is-active" style={{ marginTop: '10px' }} onClick={() => setMechanicModalOpen(true)}>Book Service</button>
                </div>
              </div>
            </div>
          )}

          {activeTab !== 'Executive Overview' && activeTab !== 'Live Tracking' && activeTab !== 'EV Garage & Bookings' && (
            <div className="card">
              <h3>{activeTab} Module</h3>
              <p style={{ color: 'var(--text-muted)' }}>This is the designated module view for <strong>{activeTab}</strong> corresponding to the EV-Care V5 design specs.</p>
            </div>
          )}

          <p className="chart-note">EV-Care-System V5 · 5 roles · GPS opt-in + demo updates · Secure backend required for production</p>
        </section>
      </div>

      {/* Emergency SOS Modal */}
      {emergencyModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
          <div className="card" style={{ width: '100%', maxWidth: '440px' }}>
            <h2>🚨 Emergency Roadside Assistance</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>Select emergency service and share GPS coordinates.</p>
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

      {/* Mechanic Booking Modal */}
      {mechanicModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
          <div className="card" style={{ width: '100%', maxWidth: '440px' }}>
            <h2>🛠️ Book Doorstep Mechanic</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>Schedule certified EV technicians to your location.</p>
            <form onSubmit={handleMechanicSubmit} style={{ display: 'grid', gap: '14px' }}>
              <div className="field">
                <label>Service Category</label>
                <select style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <option>Periodic Maintenance & Diagnostics</option>
                  <option>Brake & Suspension Inspection</option>
                  <option>Charging Port Repair</option>
                </select>
              </div>
              <div className="field">
                <label>Preferred Date & Time</label>
                <input type="datetime-local" required style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }} />
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button type="button" className="btn-chip" style={{ flex: 1 }} onClick={() => setMechanicModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Submit Booking</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
