import React from 'react';

export type PillTone = 'ok' | 'warn' | 'err' | 'info' | 'neutral' | 'clay';

const TONE_STYLES: Record<PillTone, React.CSSProperties> = {
  ok: { backgroundColor: 'var(--cp-ok-bg)', color: 'var(--cp-ok-text)' },
  warn: { backgroundColor: 'var(--cp-warn-bg)', color: 'var(--cp-warn-text)' },
  err: { backgroundColor: 'var(--cp-err-bg)', color: 'var(--cp-err-text)' },
  info: { backgroundColor: 'var(--cp-info-bg)', color: 'var(--cp-info-text)' },
  clay: { backgroundColor: 'var(--cp-clay-tint)', color: 'var(--cp-clay)' },
  neutral: { backgroundColor: 'var(--cp-surface-2)', color: 'var(--cp-muted)' },
};

export function StatusPill({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: PillTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium leading-4 whitespace-nowrap ${className}`}
      style={TONE_STYLES[tone]}
    >
      {children}
    </span>
  );
}
