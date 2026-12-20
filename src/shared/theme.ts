import { useEffect, useState } from 'react';

export type ColorSchemePref = 'light dark' | 'light' | 'dark';

function getSystemScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredScheme(): ColorSchemePref {
  try {
    const val = localStorage.getItem('color-scheme');
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // ignore storage errors
  }
  return 'light dark';
}

export function useColorScheme() {
  const [pref, setPref] = useState<ColorSchemePref>(readStoredScheme);
  const [system, setSystem] = useState<'light' | 'dark'>(getSystemScheme);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        setPref(readStoredScheme());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const rendered: 'light' | 'dark' = pref === 'light dark' ? system : pref;

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', pref);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', rendered === 'dark' ? '#121314' : '#F7F6F2');
  }, [pref, rendered]);

  const toggle = () => {
    const target: 'light' | 'dark' = rendered === 'dark' ? 'light' : 'dark';
    const nextPref: ColorSchemePref = target === system ? 'light dark' : target;
    try {
      if (nextPref === 'light dark') {
        localStorage.removeItem('color-scheme');
      } else {
        localStorage.setItem('color-scheme', nextPref);
      }
    } catch {
      // ignore storage errors
    }
    setPref(nextPref);
  };

  return { pref, rendered, toggle };
}
