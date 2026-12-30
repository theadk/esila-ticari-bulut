import React, { useEffect, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { ConfirmDialogOptions, registerConfirmDialogListener } from '../lib/confirmDialog';

interface ActiveRequest {
  options: ConfirmDialogOptions;
  resolve: (confirmed: boolean) => void;
}

export const GlobalConfirmModal: React.FC = () => {
  const [request, setRequest] = useState<ActiveRequest | null>(null);

  useEffect(() => {
    registerConfirmDialogListener((nextRequest) => {
      setRequest(nextRequest);
    });
    return () => {
      registerConfirmDialogListener(null);
    };
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        request.resolve(false);
        setRequest(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request]);

  if (!request) return null;

  const { options, resolve } = request;
  const variant = options.variant || 'primary';

  const handleClose = (confirmed: boolean) => {
    resolve(confirmed);
    setRequest(null);
  };

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : variant === 'amber'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-emerald-600 hover:bg-emerald-700 text-white';

  const iconWrapperClass =
    variant === 'danger'
      ? 'bg-red-100 text-red-600'
      : variant === 'amber'
        ? 'bg-amber-100 text-amber-600'
        : 'bg-emerald-100 text-emerald-600';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-confirm-title"
      onClick={() => handleClose(false)}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 flex items-start gap-4">
          <div className={`p-2.5 rounded-xl shrink-0 ${iconWrapperClass}`}>
            {variant === 'primary' ? <HelpCircle size={22} /> : <AlertTriangle size={22} />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h3 id="global-confirm-title" className="text-base font-bold text-gray-900">
                {options.title || 'İşlemi Onayla'}
              </h3>
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg transition-colors"
                aria-label="Kapat"
              >
                <X size={18} />
              </button>
            </div>
            <p className="mt-2 text-sm text-gray-600 whitespace-pre-line leading-relaxed">
              {options.message}
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => handleClose(false)}
            className="px-4 py-2 text-sm font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-xl transition-colors"
          >
            {options.cancelLabel || 'Vazgeç'}
          </button>
          <button
            type="button"
            onClick={() => handleClose(true)}
            className={`px-4 py-2 text-sm font-semibold rounded-xl shadow-sm transition-colors ${confirmBtnClass}`}
          >
            {options.confirmLabel || 'Onayla'}
          </button>
        </div>
      </div>
    </div>
  );
};
