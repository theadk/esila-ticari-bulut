import { User, UserPermissions } from '../types';

function getCachedCurrentUser(): User | undefined {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return undefined;
    const raw = localStorage.getItem('esila_current_user');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as User) : undefined;
  } catch {
    return undefined;
  }
}

export const hasPermission = (
  user: User | undefined,
  module: keyof UserPermissions,
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean => {
  const effectiveUser = user || getCachedCurrentUser();

  if (!effectiveUser) {
    // While an authenticated session is still loading users from /api/bootstrap,
    // never flash a false "Yetkisiz Erişim" screen on view checks.
    try {
      if (typeof window !== 'undefined' && localStorage.getItem('esila_user_id')) {
        return action === 'view';
      }
    } catch {
      // ignore storage errors
    }
    return false;
  }

  const normalizedRole = String(effectiveUser.role || '').trim().toLowerCase();
  if (
    normalizedRole === 'admin' ||
    normalizedRole === 'superadmin' ||
    normalizedRole === 'yönetici' ||
    normalizedRole === 'yonetici'
  ) {
    return true;
  }

  let perms: any = effectiveUser.permissions;
  if (typeof perms === 'string') {
    try {
      perms = JSON.parse(perms);
    } catch {
      perms = null;
    }
  }

  // If a user record has no explicit permissions map configured yet,
  // allow standard viewing (except leave approvals) instead of locking them out.
  if (!perms || typeof perms !== 'object' || Object.keys(perms).length === 0) {
    if (module === 'izin_yonetimi') return false;
    return action === 'view';
  }

  let modulePerms = perms[module];
  if ((!modulePerms || typeof modulePerms !== 'object') && (module === 'eirsaliye' || module === 'emustahsil')) {
    modulePerms = perms.efatura;
  }
  if (!modulePerms || typeof modulePerms !== 'object') {
    if (module === 'izin_yonetimi') return false;
    return action === 'view';
  }

  return Boolean(modulePerms[action]);
};
