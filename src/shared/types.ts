export type AppRole =
  | 'student'
  | 'auth_canteen'
  | 'auth_library'
  | 'auth_accounts'
  | 'auth_campus';

export type SubAppId =
  | 'queues'
  | 'canteen'
  | 'library'
  | 'accounts'
  | 'maintenance'
  | 'faculty'
  | 'events';

export interface RoleMeta {
  id: AppRole;
  label: string;
  shortLabel: string;
  description: string;
  defaultApp: SubAppId;
}

export const ROLES: RoleMeta[] = [
  {
    id: 'student',
    label: 'Student',
    shortLabel: 'Student',
    description: 'Daily utility: tokens, canteen, library, scholarships & campus',
    defaultApp: 'queues',
  },
  {
    id: 'auth_canteen',
    label: 'Authority: Canteen',
    shortLabel: 'Canteen Auth',
    description: 'Stock toggles, crowd meter & pickup token queue',
    defaultApp: 'canteen',
  },
  {
    id: 'auth_library',
    label: 'Authority: Library',
    shortLabel: 'Library Auth',
    description: 'Issue/return books, trigger waitlist alerts & catalog',
    defaultApp: 'library',
  },
  {
    id: 'auth_accounts',
    label: 'Authority: Accounts & Scholarships',
    shortLabel: 'Accounts Auth',
    description: 'Call window tokens & update scholarship statuses',
    defaultApp: 'accounts',
  },
  {
    id: 'auth_campus',
    label: 'Authority: Problems, Faculty & Events',
    shortLabel: 'Campus Auth',
    description: 'Resolve faults, update cabin status & manage events/alerts',
    defaultApp: 'maintenance',
  },
];

export interface StudentProfile {
  roll: string;
  name: string;
}
