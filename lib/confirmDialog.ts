export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary' | 'amber';
}

type ConfirmListener = (request: {
  options: ConfirmDialogOptions;
  resolve: (confirmed: boolean) => void;
}) => void;

let activeListener: ConfirmListener | null = null;

export function registerConfirmDialogListener(listener: ConfirmListener | null) {
  activeListener = listener;
}

export function confirmAction(
  message: string,
  options?: Omit<ConfirmDialogOptions, 'message'>
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (!activeListener) {
      resolve(false);
      return;
    }
    const isDanger =
      options?.variant === 'danger' ||
      /sil|iptal|reddet|kalıcı|geri yükle/i.test(message);
    activeListener({
      options: {
        title: options?.title || (isDanger ? 'İşlemi Onayla' : 'Onay Gerekiyor'),
        message,
        confirmLabel: options?.confirmLabel || (isDanger ? 'Evet, Onayla' : 'Onayla'),
        cancelLabel: options?.cancelLabel || 'Vazgeç',
        variant: options?.variant || (isDanger ? 'danger' : 'primary'),
      },
      resolve,
    });
  });
}
