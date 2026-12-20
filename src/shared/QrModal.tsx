import { useEffect, useId, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, QrCode, X } from 'lucide-react';

interface QrDisplayModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  value: string;
  badge?: string;
}

export function QrDisplayModal({ open, onClose, title, subtitle, value, badge }: QrDisplayModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="cp-card p-0 m-auto max-w-sm w-[92vw] text-left"
      style={{ color: 'var(--cp-text)' }}
    >
      <div className="p-5 flex flex-col items-center text-center gap-3">
        <div className="w-full flex items-start justify-between gap-2">
          <div className="text-left">
            <h3 className="text-base font-semibold">{title}</h3>
            {subtitle && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
            style={{ backgroundColor: 'var(--cp-surface-2)' }}
            aria-label="Close modal"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="p-4 rounded-xl bg-white border" style={{ borderColor: '#E6E4DD' }}>
          <QRCodeSVG value={value} size={184} level="M" bgColor="#FFFFFF" fgColor="#1C1E21" />
        </div>

        {badge && (
          <span
            className="font-mono-num text-xs font-semibold px-3 py-1 rounded-full"
            style={{ backgroundColor: 'var(--cp-sage-tint)', color: 'var(--cp-sage)' }}
          >
            {badge}
          </span>
        )}

        <code
          className="font-mono-num text-[11px] px-2.5 py-1 rounded border w-full truncate"
          style={{ borderColor: 'var(--cp-border)', color: 'var(--cp-muted)' }}
        >
          {value}
        </code>
      </div>
    </dialog>
  );
}

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  hint?: string;
  presets?: Array<{ label: string; value: string }>;
  onScan: (decodedText: string) => void;
}

export function QrScannerModal({ open, onClose, title, hint, presets, onScan }: QrScannerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scannerId = useId().replace(/:/g, '_');
  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState<string | null>(null);
  const [camActive, setCamActive] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    if (!open) {
      setCamActive(false);
      setCamError(null);
      return;
    }

    let html5Qr: Html5Qrcode | null = null;
    let cancelled = false;

    const startCam = async () => {
      try {
        html5Qr = new Html5Qrcode(scannerId);
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (decoded) => {
            if (!cancelled) {
              onScan(decoded);
              onClose();
            }
          },
          () => {}
        );
        if (!cancelled) setCamActive(true);
      } catch {
        if (!cancelled) {
          setCamError('Camera unavailable or permission denied. Use manual code or quick preset below.');
        }
      }
    };

    const timer = setTimeout(startCam, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (html5Qr && html5Qr.isScanning) {
        html5Qr.stop().catch(() => {});
      }
    };
  }, [open, scannerId, onClose, onScan]);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="cp-card p-0 m-auto max-w-md w-[94vw] text-left"
      style={{ color: 'var(--cp-text)' }}
    >
      <div className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera size={18} strokeWidth={1.5} style={{ color: 'var(--cp-sage)' }} />
            <div>
              <h3 className="text-base font-semibold">{title}</h3>
              {hint && (
                <p className="text-xs mt-0.5" style={{ color: 'var(--cp-muted)' }}>
                  {hint}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ backgroundColor: 'var(--cp-surface-2)' }}
            aria-label="Close scanner"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div
          className="rounded-xl overflow-hidden border min-h-[180px] flex items-center justify-center relative"
          style={{ borderColor: 'var(--cp-border)', backgroundColor: 'var(--cp-surface-2)' }}
        >
          <div id={scannerId} className="w-full" />
          {!camActive && camError && (
            <div className="p-4 text-center text-xs space-y-1" style={{ color: 'var(--cp-muted)' }}>
              <QrCode size={28} strokeWidth={1.5} className="mx-auto opacity-60" />
              <p>{camError}</p>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualCode.trim()) return;
            onScan(manualCode.trim());
            setManualCode('');
            onClose();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Paste or type QR payload..."
            className="cp-input flex-1 px-3 py-2 text-xs font-mono-num"
          />
          <button type="submit" className="cp-btn cp-btn-primary px-3.5 py-2 text-xs">
            Verify
          </button>
        </form>

        {presets && presets.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium" style={{ color: 'var(--cp-muted)' }}>
              Quick Demo Scan Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => {
                    onScan(p.value);
                    onClose();
                  }}
                  className="cp-btn cp-btn-secondary px-2.5 py-1 text-[11px] font-mono-num"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
