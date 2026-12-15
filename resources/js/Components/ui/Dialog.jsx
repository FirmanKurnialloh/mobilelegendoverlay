import { useEffect } from 'react';
import { Button } from './Button';

export function Dialog({ open, onClose, title, subtitle, large = false, wide = false, footer = null, children }) {
    useEffect(() => {
        if (!open) {
            return undefined;
        }
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [open, onClose]);

    if (!open) {
        return null;
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    onClose();
                }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
            <div
                className={`max-h-[90vh] w-full overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-2xl ${
                    wide ? 'max-w-[1140px]' : large ? 'max-w-[780px]' : 'max-w-[600px]'
                }`}
            >
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                    <div>
                        <h2 className="m-0 text-[15px] font-semibold tracking-tight text-[var(--text)]">{title}</h2>
                        {subtitle && <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p>}
                    </div>
                    <Button size="sm" variant="ghost" onClick={onClose} aria-label="Tutup dialog">
                        Tutup
                    </Button>
                </div>

                <div className="flex flex-col gap-4 px-5 py-4">{children}</div>

                {footer && (
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3.5">
                        {footer}
                    </div>
                )}
            </div>
        </div>
    );
}
