import { useEffect, useState } from 'react';
import { LayoutShell } from './shared/LayoutShell';
import { ToastProvider } from './shared/ToastChime';
import { type AppRole, ROLES, type StudentProfile, type SubAppId } from './shared/types';
import { QueuesApp } from './apps/queues/QueuesApp';
import { KioskDisplay } from './apps/queues/KioskDisplay';
import { CanteenApp } from './apps/canteen/CanteenApp';
import { LibraryApp } from './apps/library/LibraryApp';
import { AccountsApp } from './apps/accounts/AccountsApp';
import { MaintenanceApp } from './apps/maintenance/MaintenanceApp';
import { FacultyApp } from './apps/faculty/FacultyApp';
import { EventsApp } from './apps/events/EventsApp';

function AppInner() {
  const [role, setRole] = useState<AppRole>('student');
  const [activeApp, setActiveApp] = useState<SubAppId>('queues');
  const [kioskMode, setKioskMode] = useState(() => window.location.pathname === '/display');
  const [profile, setProfile] = useState<StudentProfile>({
    roll: 'CSE-2026-042',
    name: 'Aarav Sharma',
  });

  useEffect(() => {
    const onPopState = () => {
      setKioskMode(window.location.pathname === '/display');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openKiosk = () => {
    window.history.pushState({}, '', '/display');
    setKioskMode(true);
  };

  const exitKiosk = () => {
    window.history.pushState({}, '', '/');
    setKioskMode(false);
  };

  const handleRoleChange = (nextRole: AppRole) => {
    setRole(nextRole);
    const meta = ROLES.find((r) => r.id === nextRole);
    if (meta) setActiveApp(meta.defaultApp);
  };

  if (kioskMode) {
    return <KioskDisplay onExit={exitKiosk} />;
  }

  return (
    <LayoutShell
      role={role}
      onRoleChange={handleRoleChange}
      activeApp={activeApp}
      onAppChange={setActiveApp}
      profile={profile}
      onProfileChange={setProfile}
      onOpenKiosk={openKiosk}
    >
      {activeApp === 'queues' && (
        <QueuesApp
          role={role}
          onRoleChange={handleRoleChange}
          onNavigate={setActiveApp}
          onOpenKiosk={openKiosk}
          profile={profile}
        />
      )}
      {activeApp === 'canteen' && <CanteenApp role={role} profile={profile} />}
      {activeApp === 'library' && <LibraryApp role={role} profile={profile} />}
      {activeApp === 'accounts' && <AccountsApp role={role} profile={profile} />}
      {activeApp === 'maintenance' && <MaintenanceApp role={role} profile={profile} />}
      {activeApp === 'faculty' && <FacultyApp role={role} profile={profile} />}
      {activeApp === 'events' && <EventsApp role={role} profile={profile} />}
    </LayoutShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
