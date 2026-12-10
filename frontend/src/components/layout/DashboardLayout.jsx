import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import Sidebar from './Sidebar';
import ThemeToggle from '../ui/ThemeToggle';

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  return (
    <div className="layout">
      <Sidebar open={sidebarOpen} onNavigate={() => setSidebarOpen(false)} />
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <main className="main-content">
        <header className="mobile-dashboard-header">
          <button className="btn-icon" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}>
            <Menu size={20} />
          </button>
          <span className="sidebar-logo-text">IQAS</span>
          <div className="dashboard-header-tools">
            <ThemeToggle embedded />
          </div>
        </header>
        <div className="desktop-dashboard-tools">
          <ThemeToggle embedded />
        </div>
        <div className="dashboard-body">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
