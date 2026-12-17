import React, { useState, useEffect } from 'react';
import './Dashboard.css';

export default function Dashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('Overview');
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [mechanicModalOpen, setMechanicModalOpen] = useState(false);
  
  // BK-01 & BK-02 State: Garage vehicles & issue form
  const [vehicles, setVehicles] = useState([
    { id: 'v1', make: 'Tesla', model: 'Model Y Long Range', plate: 'ABC-2026', battery: '94.5%', mileage: '18,420 km' },
    { id: 'v2', make: 'MG', model: 'ZS EV', plate: 'XYZ-7890', battery: '89.0%', mileage: '24,100 km' }
  ]);
  const [selectedVehicle, setSelectedVehicle] = useState('v1');
  const [issueCategory, setIssueCategory] = useState('Periodic Maintenance & Diagnostics');
  const [issueDescription, setIssueDescription] = useState('');
  const [emergencyType, setEmergencyType] = useState('Towing');

  const [bookingStatus, setBookingStatus] = useState(null);
  const [serviceHistory, setServiceHistory] = useState([
    { id: 'SH-101', vehicle: 'Tesla Model Y', date: '2026-11-15', notes: 'Replaced damaged battery terminal connector and verified voltage.', status: 'Completed' }
  ]);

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

  const handleMechanicSubmit = (e) => {
    e.preventDefault();
    const veh = vehicles.find(v => v.id === selectedVehicle);
    const newBooking = {
      id: 'BK-' + Math.floor(1000 + Math.random() * 9000),
      vehicle: `${veh.make} ${veh.model} (${veh.plate})`,
      category: issueCategory,
      description: issueDescription,
      status: 'Pending Partner Acceptance',
      eta: 'Scheduled within 24h',
      partner: 'Searching nearby certified garage...'
    };
    setBookingStatus(newBooking);
    setMechanicModalOpen(false);
    setIssueDescription('');
    setActiveTab('Bookings & Tracking');
  };

  const handleEmergencySubmit = (e) => {
    e.preventDefault();
    const newEmergency = {
      id: 'RSA-' + Math.floor(1000 + Math.random() * 9000),
      vehicle: 'Tesla Model Y (ABC-2026)',
      category: emergencyType,
      description: issueDescription,
      status: 'Dispatched (Live Tracking Active)',
      eta: '12 mins',
      partner: 'EcoRescue Mobile Unit #4'
    };
    setBookingStatus(newEmergency);
    setEmergencyModalOpen(false);
    setIssueDescription('');
    setActiveTab('Bookings & Tracking');
  };

  const navItems = [
    { name: 'Overview', icon: '▦' },
    { name: 'My EV Garage', icon: '🚗' },
    { name: 'Bookings & Tracking', icon: '◎' },
    { name: 'Service History & Invoices', icon: '📄' }
  ];

  return (
    <div className="app">
      {/* Streamlined Sidebar (Sprint 1 Focus) */}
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

      {/* Main Content Area */}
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

              {/* Stats */}
              <div className="stats">
                <div className="card">
                  <div className="stat-label">Registered EVs</div>
                  <div className="stat-value">{vehicles.length}</div>
                  <div className="stat-sub">Active garage profiles</div>
                </div>
                <div className="card">
                  <div className="stat-label">Active Bookings</div>
                  <div className="stat-value">{bookingStatus ? '1' : '0'}</div>
                  <div className="stat-sub">{bookingStatus ? bookingStatus.status : 'No pending jobs'}</div>
                </div>
                <div className="card">
                  <div className="stat-label">Service History</div>
                  <div className="stat-value">{serviceHistory.length}</div>
                  <div className="stat-sub">Completed jobs & notes</div>
                </div>
                <div className="card">
                  <div className="stat-label">Platform Status</div>
                  <div className="stat-value">Online</div>
                  <div className="stat-sub">Supabase & Map API active</div>
                </div>
              </div>

              {/* Lower Grid: Quick Actions & Revenue Trend */}
              <div className="lower">
                <div className="card">
                  <h3>Service Activity Trend</h3>
                  <div className="chart" id="chart"></div>
                  <p className="chart-note">Monthly maintenance & roadside request frequency.</p>
                </div>

                <div className="card">
                  <h3>Quick Actions</h3>
                  <div className="shortcut-row" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <button className="btn-primary" onClick={() => setMechanicModalOpen(true)}>
                      🛠️ Book Doorstep Mechanic (BK-01/02)
                    </button>
                    <button className="btn-chip is-active" onClick={() => setEmergencyModalOpen(true)}>
                      🚨 Request Roadside Towing (RA-01)
                    </button>
                    <button className="btn-chip" onClick={() => setActiveTab('My EV Garage')}>
                      🚗 Manage Garage Vehicles
                    </button>
                  </div>
                </div>
              </div>

              {bookingStatus && (
                <div className="card" style={{ background: '#e8f0fe', border: '1px solid #2b8fe8' }}>
                  <h3>Active Request: {bookingStatus.id}</h3>
                  <p>Vehicle: <strong>{bookingStatus.vehicle}</strong> | Status: <strong>{bookingStatus.status}</strong> | ETA: <strong>{bookingStatus.eta}</strong></p>
                  <button className="btn-chip" style={{ marginTop: '10px' }} onClick={() => setActiveTab('Bookings & Tracking')}>View Live Tracking</button>
                </div>
              )}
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
                      onClick={() => { setSelectedVehicle(v.id); setMechanicModalOpen(true); }}
                    >
                      Book Service for this EV
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'Bookings & Tracking' && (
            <div className="card">
              <h3>Active Bookings & Live GPS Tracking (BK-05 / RA-05)</h3>
              {bookingStatus ? (
                <div style={{ display: 'grid', gap: '16px' }}>
                  <div style={{ padding: '20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <strong>Request ID: {bookingStatus.id}</strong>
                      <span className="badge" style={{ background: '#15803d' }}>{bookingStatus.status}</span>
                    </div>
                    <p><strong>Vehicle:</strong> {bookingStatus.vehicle}</p>
                    <p><strong>Service / Issue:</strong> {bookingStatus.category} - {bookingStatus.description || 'Routine service'}</p>
                    <p><strong>Assigned Provider:</strong> {bookingStatus.partner}</p>
                    <p><strong>Estimated Arrival:</strong> {bookingStatus.eta}</p>
                    <div style={{ background: '#cbd5e1', height: '220px', borderRadius: '8px', marginTop: '16px', display: 'grid', placeItems: 'center', position: 'relative' }}>
                      <div style={{ background: '#fff', padding: '8px 14px', borderRadius: '6px', fontSize: '13px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                        📍 Live Tracking Map Active (Provider En Route)
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p style={{ color: 'var(--text-muted)' }}>No active bookings. Use Quick Actions on the Overview tab to request a mechanic or emergency roadside assistance.</p>
              )}
            </div>
          )}

          {activeTab === 'Service History & Invoices' && (
            <div className="card">
              <h3>Completed Service History & Notes (BK-07 / S1-12)</h3>
              <div style={{ display: 'grid', gap: '14px', marginTop: '16px' }}>
                {serviceHistory.map((sh) => (
                  <div key={sh.id} style={{ padding: '16px', background: '#f8fafc', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <h4>{sh.vehicle} ({sh.date})</h4>
                      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>Service Notes: {sh.notes}</p>
                    </div>
                    <button className="btn-chip" onClick={() => alert('Downloading PDF Service Report & Itemized Invoice...')}>
                      📥 Download PDF
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Emergency SOS Modal (RA-01) */}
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

      {/* Mechanic Booking & Issue Form Modal (BK-01 & BK-02) */}
      {mechanicModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 }}>
          <div className="card" style={{ width: '100%', maxWidth: '460px' }}>
            <h2>🛠️ Doorstep Mechanic Booking</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>Select your EV and describe the issue (BK-01 & BK-02).</p>
            <form onSubmit={handleMechanicSubmit} style={{ display: 'grid', gap: '14px' }}>
              <div className="field">
                <label>Select Vehicle from Garage (BK-01)</label>
                <select 
                  value={selectedVehicle} 
                  onChange={(e) => setSelectedVehicle(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                >
                  {vehicles.map(v => (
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
                <label>Issue Description & Notes (BK-02)</label>
                <textarea 
                  rows="3" 
                  placeholder="Describe symptoms, error codes, or noises..." 
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button type="button" className="btn-chip" style={{ flex: 1 }} onClick={() => setMechanicModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Submit Booking Request</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
