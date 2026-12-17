import React, { useState } from 'react';
import './Dashboard.css';

export default function Dashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [mechanicModalOpen, setMechanicModalOpen] = useState(false);
  const [emergencyType, setEmergencyType] = useState('Towing');
  const [issueDescription, setIssueDescription] = useState('');
  const [bookingStatus, setBookingStatus] = useState(null);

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

  return (
    <div className="dashboard-container">
      {/* Sidebar / Navigation */}
      <aside className="dashboard-sidebar">
        <div className="sidebar-brand">
          <h2>⚡ EV Care</h2>
          <span>Smart Mobility Platform</span>
        </div>
        <nav className="sidebar-nav">
          <button 
            className={activeTab === 'overview' ? 'nav-item active' : 'nav-item'} 
            onClick={() => setActiveTab('overview')}
          >
            📊 Executive Dashboard
          </button>
          <button 
            className={activeTab === 'garage' ? 'nav-item active' : 'nav-item'} 
            onClick={() => setActiveTab('garage')}
          >
            🚗 My EV Garage
          </button>
          <button 
            className={activeTab === 'bookings' ? 'nav-item active' : 'nav-item'} 
            onClick={() => setActiveTab('bookings')}
          >
            🛠️ Active Bookings & Tracking
          </button>
          <button 
            className={activeTab === 'history' ? 'nav-item active' : 'nav-item'} 
            onClick={() => setActiveTab('history')}
          >
            📄 Service Reports & Invoices
          </button>
        </nav>
        <div className="sidebar-footer">
          <div className="user-info">
            <p className="user-name">{user?.name || 'EV Owner'}</p>
            <p className="user-email">{user?.email || 'owner@evcare.com'}</p>
          </div>
          <button onClick={onLogout} className="logout-btn">Sign Out</button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="dashboard-main">
        <header className="main-header">
          <div>
            <h1>{activeTab === 'overview' && 'Dashboard Overview'}
                {activeTab === 'garage' && 'My EV Garage & Vehicle Management'}
                {activeTab === 'bookings' && 'Active Bookings & Live Tracking'}
                {activeTab === 'history' && 'Service History & Invoices'}
            </h1>
            <p>Welcome back! Connected to EV Care Mobility Network.</p>
          </div>
          <div className="header-actions">
            <button className="sos-btn" onClick={() => setEmergencyModalOpen(true)}>
              🚨 Emergency SOS
            </button>
          </div>
        </header>

        {activeTab === 'overview' && (
          <div className="overview-content">
            {/* Stats / Quick Summary Cards */}
            <div className="stats-grid">
              <div className="stat-card">
                <span className="stat-icon">🔋</span>
                <div>
                  <h3>Vehicle Battery SOH</h3>
                  <p className="stat-value">94.5%</p>
                  <span className="stat-sub">Optimal Condition</span>
                </div>
              </div>
              <div className="stat-card">
                <span className="stat-icon">🛠️</span>
                <div>
                  <h3>Active Service Requests</h3>
                  <p className="stat-value">{bookingStatus ? '1' : '0'}</p>
                  <span className="stat-sub">{bookingStatus ? bookingStatus.status : 'No active dispatches'}</span>
                </div>
              </div>
              <div className="stat-card">
                <span className="stat-icon">⚡</span>
                <div>
                  <h3>Nearby Chargers</h3>
                  <p className="stat-value">14 Stations</p>
                  <span className="stat-sub">Within 5 km radius</span>
                </div>
              </div>
            </div>

            {/* Quick Action Panels matching Figma */}
            <div className="action-panels">
              <div className="panel-card">
                <h3>Request Doorstep Mechanic</h3>
                <p>Book certified local EV mechanics for scheduled maintenance, diagnostics, or repairs at your location.</p>
                <button className="action-btn" onClick={() => setMechanicModalOpen(true)}>
                  Book Mechanic Service
                </button>
              </div>
              <div className="panel-card emergency-panel">
                <h3>Emergency Roadside Assistance</h3>
                <p>Request urgent tow truck dispatch or mobile battery rescue with live GPS tracking and ETA countdown.</p>
                <button className="action-btn emergency" onClick={() => setEmergencyModalOpen(true)}>
                  Request Emergency Help
                </button>
              </div>
            </div>

            {/* Active Service Status Banner if any */}
            {bookingStatus && (
              <div className="active-dispatch-banner">
                <div className="banner-info">
                  <span className="pulse-dot"></span>
                  <div>
                    <h4>Active Dispatch: {bookingStatus.id} ({bookingStatus.type})</h4>
                    <p>Partner: <strong>{bookingStatus.partner}</strong> | Status: <strong>{bookingStatus.status}</strong> | ETA: <strong>{bookingStatus.eta}</strong></p>
                  </div>
                </div>
                <button className="track-btn" onClick={() => setActiveTab('bookings')}>View Live Map</button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'garage' && (
          <div className="garage-content">
            <div className="vehicle-card">
              <div className="vehicle-header">
                <h3>Tesla Model Y (Long Range)</h3>
                <span className="badge">Primary EV</span>
              </div>
              <div className="vehicle-details">
                <p><strong>License Plate:</strong> ABC-2026</p>
                <p><strong>Battery Capacity:</strong> 75 kWh</p>
                <p><strong>Current Mileage:</strong> 18,420 km</p>
                <p><strong>Last Service Date:</strong> Nov 15, 2026</p>
              </div>
              <button className="action-btn secondary" onClick={() => alert('Vehicle issue form & diagnostic logs opened')}>
                Log Maintenance Issue
              </button>
            </div>
          </div>
        )}

        {activeTab === 'bookings' && (
          <div className="bookings-content">
            <h3>Active Bookings & Live GPS Tracking</h3>
            {bookingStatus ? (
              <div className="booking-item-card">
                <div className="booking-item-header">
                  <span><strong>ID:</strong> {bookingStatus.id}</span>
                  <span className="status-badge active">{bookingStatus.status}</span>
                </div>
                <p><strong>Service Type:</strong> {bookingStatus.type}</p>
                <p><strong>Assigned Unit:</strong> {bookingStatus.partner}</p>
                <p><strong>Estimated Arrival:</strong> {bookingStatus.eta}</p>
                <div className="mock-map">
                  <div className="map-marker mechanic-marker" title="Mechanic Location">📍 Mechanic En Route (Lat: 31.47, Long: 74.27)</div>
                  <div className="map-marker user-marker" title="Your Location">🏠 Your Breakdown Location</div>
                </div>
              </div>
            ) : (
              <p className="empty-text">No active bookings right now. Use the Executive Dashboard to request assistance.</p>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="history-content">
            <h3>Service History & PDF Invoices</h3>
            <div className="history-list">
              <div className="history-item">
                <div>
                  <h4>Routine Battery Inspection & Terminal Cleanup</h4>
                  <p>Date: Nov 20, 2026 • Workshop: Johar Town EV Garage</p>
                </div>
                <button className="download-btn" onClick={() => alert('Downloading official PDF Service Report & Invoice...')}>
                  📥 Download Invoice (PDF)
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Emergency SOS Modal */}
      {emergencyModalOpen && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h2>🚨 Emergency Roadside Assistance</h2>
            <p>Select your required emergency service and share your GPS location instantly.</p>
            <form onSubmit={handleEmergencySubmit}>
              <div className="form-group">
                <label>Emergency Type</label>
                <select value={emergencyType} onChange={(e) => setEmergencyType(e.target.value)}>
                  <option value="Towing">Flatbed Towing Service</option>
                  <option value="Mobile Mechanic">Mobile Battery / Mechanic Rescue</option>
                </select>
              </div>
              <div className="form-group">
                <label>Issue Description</label>
                <textarea 
                  placeholder="Describe your breakdown situation (e.g. flat tire, battery failure...)" 
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  rows="3"
                  required
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setEmergencyModalOpen(false)}>Cancel</button>
                <button type="submit" className="submit-emergency-btn">Confirm & Dispatch</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mechanic Booking Modal */}
      {mechanicModalOpen && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h2>🛠️ Book Doorstep Mechanic</h2>
            <p>Select issue details and schedule a certified technician to your location.</p>
            <form onSubmit={handleMechanicSubmit}>
              <div className="form-group">
                <label>Service Category</label>
                <select>
                  <option>Periodic Maintenance & Diagnostics</option>
                  <option>Brake & Suspension Inspection</option>
                  <option>Charging Port Repair</option>
                </select>
              </div>
              <div className="form-group">
                <label>Preferred Date & Time</label>
                <input type="datetime-local" required />
              </div>
              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setMechanicModalOpen(false)}>Cancel</button>
                <button type="submit" className="submit-emergency-btn">Submit Booking Request</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
