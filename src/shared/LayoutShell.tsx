import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  CalendarDays,
  ChevronDown,
  Coffee,
  GraduationCap,
  Layers,
  ExternalLink,
  Moon,
  Sun,
  Ticket,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { type AppRole, ROLES, type StudentProfile, type SubAppId } from './types';
import { useColorScheme } from './theme';

interface NavItem {
  id: SubAppId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}

const ALL_APPS: NavItem[] = [
  { id: 'queues', label: 'Smart Queues', shortLabel: 'Queues', icon: Ticket },
  { id: 'canteen', label: 'Canteen Live', shortLabel: 'Canteen', icon: Coffee },
  { id: 'library', label: 'Library & PYQs', shortLabel: 'Library', icon: BookOpen },
  { id: 'accounts', label: 'Accounts & Aid', shortLabel: 'Accounts', icon: GraduationCap },
  { id: 'maintenance', label: 'Faults & Heatmap', shortLabel: 'Faults', icon: Wrench },
  { id: 'faculty', label: 'Faculty Cabins', shortLabel: 'Faculty', icon: Users },
  { id: 'events', label: 'Events & Alerts', shortLabel: 'Events', icon: CalendarDays },
];

function getAllowedApps(role: AppRole): NavItem[] {
  switch (role) {
    case 'auth_canteen':
      return ALL_APPS.filter((a) => a.id === 'canteen');
    case 'auth_library':
      return ALL_APPS.filter((a) => a.id === 'library');
    case 'auth_accounts':
      return ALL_APPS.filter((a) => a.id === 'accounts' || a.id === 'queues');
    case 'auth_campus':
      return ALL_APPS.filter((a) => ['maintenance', 'faculty', 'events', 'queues'].includes(a.id));
    default:
      return ALL_APPS;
  }
}

interface LayoutShellProps {
  role: AppRole;
  onRoleChange: (role: AppRole) => void;
  activeApp: SubAppId;
  onAppChange: (app: SubAppId) => void;
  profile: StudentProfile;
  onProfileChange: (p: StudentProfile) => void;
  children: React.ReactNode;
}

export function LayoutShell({
  role,
  onRoleChange,
  activeApp,
  onAppChange,
  profile,
  onProfileChange,
  children,
}: LayoutShellProps) {
  const { rendered, toggle } = useColorScheme();
  const [roleDrawerOpen, setRoleDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftRoll, setDraftRoll] = useState(profile.roll);
  const [draftName, setDraftName] = useState(profile.name);

  const currentRoleMeta = ROLES.find((r) => r.id === role) || ROLES[0];
  const isAuthority = role !== 'student';
  const navItems = getAllowedApps(role);

  const primaryStudentTabs = ALL_APPS.slice(0, 4);
  const moreStudentTabs = ALL_APPS.slice(4);
  const isMoreActive = moreStudentTabs.some((t) => t.id === activeApp);

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--cp-bg)', color: 'var(--cp-text)' }}>
      {/* Top Bar */}
      <header
        className="sticky top-0 z-30 border-b px-4 h-14 flex items-center justify-between gap-3 cp-header-wash"
        style={{
          borderColor: 'var(--cp-border)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onAppChange(currentRoleMeta.defaultApp)}
            className="flex items-center gap-2 cursor-pointer text-left"
          >
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--cp-burgundy)', color: '#FFFFFF' }}
            >
              <Activity size={16} strokeWidth={1.8} />
            </span>
            <span className="font-semibold text-sm tracking-tight" style={{ color: 'var(--cp-burgundy)' }}>
              CampusPulse
            </span>
          </button>

          {!isAuthority && (
            <button
              type="button"
              onClick={() => {
                setDraftRoll(profile.roll);
                setDraftName(profile.name);
                setEditingProfile((v) => !v);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border cursor-pointer"
              style={{ borderColor: 'var(--cp-border)', backgroundColor: 'var(--cp-bg)' }}
              title="Click to switch demo student roll"
            >
              <span className="font-mono-num font-medium" style={{ color: 'var(--cp-burgundy)' }}>
                {profile.roll}
              </span>
              <span style={{ color: 'var(--cp-muted)' }}>· {profile.name}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isAuthority && (
            <a
              href="/display"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border no-underline"
              style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}
              title="Open fullscreen corridor display in a new tab"
            >
              <span>Open TV Display (/display)</span>
              <ExternalLink size={12} strokeWidth={1.5} />
            </a>
          )}

          <button
            type="button"
            onClick={toggle}
            className="p-2 rounded-lg border cursor-pointer"
            style={{ borderColor: 'var(--cp-border)', backgroundColor: 'var(--cp-bg)' }}
            aria-label={rendered === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={rendered === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {rendered === 'dark' ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
          </button>

          {/* Zero-Friction Switch View Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setRoleDrawerOpen((v) => !v)}
              className="cp-btn px-3 py-1.5 text-xs flex items-center gap-1.5 border"
              style={{
                backgroundColor: isAuthority ? 'var(--cp-clay-tint)' : 'var(--cp-burgundy-tint)',
                color: isAuthority ? 'var(--cp-wine)' : 'var(--cp-burgundy)',
                borderColor: 'var(--cp-border)',
              }}
            >
              <UserCheck size={14} strokeWidth={1.6} />
              <span className="font-medium truncate max-w-[130px] sm:max-w-none">
                Switch View: {currentRoleMeta.shortLabel}
              </span>
              <ChevronDown size={13} strokeWidth={1.6} />
            </button>

            {roleDrawerOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setRoleDrawerOpen(false)} />
                <div
                  className="absolute right-0 mt-2 w-80 cp-card p-2 z-50 shadow-lg space-y-1"
                  role="menu"
                >
                  <div className="px-2.5 py-1.5 border-b" style={{ borderColor: 'var(--cp-border)' }}>
                    <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
                      1-Click Demo Role Switcher
                    </p>
                  </div>
                  {ROLES.map((r) => {
                    const active = r.id === role;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          onRoleChange(r.id);
                          setRoleDrawerOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer flex items-start justify-between gap-2"
                        style={{
                          backgroundColor: active ? 'var(--cp-burgundy-tint)' : 'transparent',
                        }}
                      >
                        <div>
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <span>{r.label}</span>
                          </div>
                          <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--cp-muted)' }}>
                            {r.description}
                          </p>
                        </div>
                        {active && (
                          <span
                            className="text-[10px] font-mono-num px-1.5 py-0.5 rounded"
                            style={{ backgroundColor: 'var(--cp-burgundy)', color: '#FFF' }}
                          >
                            ACTIVE
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Inline Demo Student Roll Editor */}
      {editingProfile && !isAuthority && (
        <div className="border-b px-4 py-2.5" style={{ backgroundColor: 'var(--cp-surface-2)', borderColor: 'var(--cp-border)' }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draftRoll.trim()) {
                onProfileChange({ roll: draftRoll.trim().toUpperCase(), name: draftName.trim() || 'Student' });
                setEditingProfile(false);
              }
            }}
            className="max-w-3xl mx-auto flex flex-wrap items-center gap-2 text-xs"
          >
            <span style={{ color: 'var(--cp-muted)' }}>Demo Roll:</span>
            <input
              value={draftRoll}
              onChange={(e) => setDraftRoll(e.target.value)}
              className="cp-input px-2.5 py-1 font-mono-num w-36"
              placeholder="CSE-2026-042"
            />
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              className="cp-input px-2.5 py-1 w-40"
              placeholder="Student Name"
            />
            <button type="submit" className="cp-btn cp-btn-primary px-3 py-1">
              Apply
            </button>
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="cp-btn cp-btn-secondary px-2.5 py-1"
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      {/* Body Layout: Fixed Left Sidebar for Authorities, Top Sub-Nav + Bottom Bar for Students */}
      <div className="flex-1 flex">
        {isAuthority && (
          <aside
            className="hidden md:flex w-60 shrink-0 border-r flex-col justify-between p-3"
            style={{ backgroundColor: 'var(--cp-surface)', borderColor: 'var(--cp-border)' }}
          >
            <div className="space-y-1">
              <div className="px-2.5 pt-1 pb-2 space-y-1">
                <span
                  className="inline-block font-mono-num text-[9px] font-semibold tracking-wider px-1.5 py-0.5 rounded border"
                  style={{
                    backgroundColor: 'var(--cp-wash)',
                    color: 'var(--cp-slate)',
                    borderColor: 'var(--cp-border)',
                  }}
                >
                  DEMO PREVIEW • SEPARATED IN PROD
                </span>
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--cp-muted)' }}>
                  {currentRoleMeta.label}
                </p>
              </div>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeApp;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onAppChange(item.id)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--cp-burgundy-tint)' : 'transparent',
                      color: active ? 'var(--cp-burgundy)' : 'var(--cp-text)',
                    }}
                  >
                    <Icon size={16} strokeWidth={1.5} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-2.5 rounded-lg border text-[11px] space-y-1" style={{ borderColor: 'var(--cp-border)', backgroundColor: 'var(--cp-surface-2)', color: 'var(--cp-muted)' }}>
              <div className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--cp-sage)' }}>
                <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ backgroundColor: 'var(--cp-sage)' }} />
                <span>Cloudflare D1 Live</span>
              </div>
              <p>All updates persist immediately to D1 and reflect in Student views.</p>
            </div>
          </aside>
        )}

        <div className="flex-1 flex flex-col min-w-0">
          {/* Student Desktop Nav + Authority Mobile Nav */}
          <nav
            className={`${isAuthority ? 'md:hidden' : 'hidden md:block'} border-b px-4 py-2 overflow-x-auto`}
            style={{ backgroundColor: 'var(--cp-surface-2)', borderColor: 'var(--cp-border)' }}
          >
            <div className="max-w-6xl mx-auto flex items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeApp;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onAppChange(item.id)}
                    className="cp-btn px-3 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--cp-burgundy-tint)' : 'transparent',
                      color: active ? 'var(--cp-burgundy)' : 'var(--cp-muted)',
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <Icon size={14} strokeWidth={1.5} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Main Content */}
          <main className="flex-1 px-4 py-5 pb-6 md:pb-8 max-w-6xl w-full mx-auto">
            {children}
          </main>

          {/* Minimal Single-Line Footer Note */}
          <footer
            className="border-t px-4 py-3 pb-20 md:pb-3 text-center text-[11px]"
            style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)', backgroundColor: 'var(--cp-surface-2)' }}
          >
            CampusPulse Demo — Authority dashboards are isolated behind college SSO &amp; RBAC in live campus rollouts.
          </footer>
        </div>
      </div>

      {/* Slim Mobile Bottom Tab Bar for Students */}
      {!isAuthority && (
        <>
          {moreOpen && (
            <div
              className="md:hidden fixed inset-0 z-40"
              onClick={() => setMoreOpen(false)}
            >
              <div
                className="absolute bottom-16 right-3 left-3 cp-card p-2 shadow-lg grid grid-cols-3 gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                {moreStudentTabs.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === activeApp;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onAppChange(item.id);
                        setMoreOpen(false);
                      }}
                      className="flex flex-col items-center gap-1 py-2.5 px-2 rounded-lg text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--cp-burgundy-tint)' : 'var(--cp-surface-2)',
                        color: active ? 'var(--cp-burgundy)' : 'var(--cp-text)',
                      }}
                    >
                      <Icon size={16} strokeWidth={1.5} />
                      <span>{item.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <nav
            className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t h-16 px-2 grid grid-cols-5 items-center"
            style={{ backgroundColor: 'var(--cp-surface)', borderColor: 'var(--cp-border)' }}
          >
            {primaryStudentTabs.map((item) => {
              const Icon = item.icon;
              const active = item.id === activeApp;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onAppChange(item.id);
                    setMoreOpen(false);
                  }}
                  className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium cursor-pointer"
                  style={{ color: active ? 'var(--cp-burgundy)' : 'var(--cp-muted)' }}
                >
                  <Icon size={18} strokeWidth={active ? 1.8 : 1.5} />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium cursor-pointer"
              style={{ color: isMoreActive || moreOpen ? 'var(--cp-burgundy)' : 'var(--cp-muted)' }}
            >
              <Layers size={18} strokeWidth={isMoreActive ? 1.8 : 1.5} />
              <span>Campus</span>
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
