import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  Shield,
  ShieldAlert,
  Search,
  Sparkles,
  Building2,
  Warehouse as WarehouseIcon,
  X,
  Check,
  Lock,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User, UserPermissions, PermissionSet, Warehouse } from '../types';
import { useAppStore } from '../lib/store';
import { api } from '../lib/api';
import { confirmAction } from '../lib/confirmDialog';
import {
  DEFAULT_USER_PERMISSIONS,
  PERMISSION_MODULES,
  PERMISSION_GROUP_LABELS,
  ROLE_PRESETS,
  PermissionAction,
  PermissionModuleDefinition,
  PermissionModuleKey,
  countActivePermissionModules,
  createAllPermissions,
  hasPermission,
  isAdminUser,
  mergeUserPermissions,
} from '../lib/permissions';

const GROUP_ORDER: PermissionModuleDefinition['group'][] = [
  'satis',
  'finans',
  'stok',
  'musteri',
  'yonetim',
];

const INITIAL_FORM: Omit<User, 'id'> = {
  name: '',
  username: '',
  email: '',
  passwordHash: '',
  role: 'Kullanıcı',
  status: 'Aktif',
  branch: '',
  assignedWarehouse: '',
  permissions: mergeUserPermissions(DEFAULT_USER_PERMISSIONS),
};

export const UsersSettings: React.FC = () => {
  const store = useAppStore();
  const { users, setUsers } = store;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<User>({ ...INITIAL_FORM, id: '' });
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [moduleSearch, setModuleSearch] = useState('');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const currentUserId =
    typeof window !== 'undefined' ? localStorage.getItem('esila_user_id') || '' : '';

  const currentUser = useMemo(() => {
    const found = users.find((u) => u.id === currentUserId);
    if (found) return found;
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('esila_current_user') : null;
      return raw ? (JSON.parse(raw) as User) : undefined;
    } catch {
      return undefined;
    }
  }, [users, currentUserId]);

  const canManageUsers =
    isAdminUser(currentUser) || hasPermission(currentUser, 'ayarlar', 'edit');

  const activeAdminCount = useMemo(
    () => users.filter((u) => isAdminUser(u) && u.status === 'Aktif').length,
    [users]
  );

  useEffect(() => {
    api.getWarehouses().then(setWarehouses).catch(console.error);
  }, []);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.branch || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const groupedModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    return GROUP_ORDER.map((groupKey) => {
      const items = PERMISSION_MODULES.filter((mod) => {
        if (mod.group !== groupKey) return false;
        if (!q) return true;
        return (
          mod.label.toLowerCase().includes(q) ||
          mod.description.toLowerCase().includes(q) ||
          PERMISSION_GROUP_LABELS[groupKey].toLowerCase().includes(q)
        );
      });
      return {
        groupKey,
        label: PERMISSION_GROUP_LABELS[groupKey],
        items,
      };
    }).filter((g) => g.items.length > 0);
  }, [moduleSearch]);

  const currentPerms = useMemo(
    () => mergeUserPermissions(formData.permissions),
    [formData.permissions]
  );

  const selectedModuleSummary = useMemo(
    () => countActivePermissionModules(currentPerms),
    [currentPerms]
  );

  const handleAddNew = () => {
    if (!canManageUsers) {
      toast.error('Yeni kullanıcı eklemek için yönetici veya Ayarlar düzenleme yetkisi gerekir.');
      return;
    }
    setFormData({
      ...INITIAL_FORM,
      id: Math.random().toString(36).substring(2, 11),
      permissions: mergeUserPermissions(DEFAULT_USER_PERMISSIONS),
    });
    setActivePresetId(null);
    setModuleSearch('');
    setIsEditing(false);
    setIsModalOpen(true);
  };

  const handleEdit = (user: User) => {
    if (!canManageUsers) {
      toast.error('Kullanıcı yetkilerini düzenlemek için yönetici yetkisi gerekir.');
      return;
    }
    setFormData({
      ...user,
      branch: user.branch || '',
      assignedWarehouse: user.assignedWarehouse || '',
      passwordHash: '',
      permissions: mergeUserPermissions(user.permissions),
    });
    setActivePresetId(null);
    setModuleSearch('');
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleDelete = async (user: User) => {
    if (!canManageUsers) {
      toast.error('Kullanıcı silmek için yönetici yetkisi gerekir.');
      return;
    }
    if (user.id === currentUserId) {
      toast.error('Aktif oturumunuzun bağlı olduğu kendi hesabınızı silemezsiniz.');
      return;
    }
    if (isAdminUser(user) && user.status === 'Aktif' && activeAdminCount <= 1) {
      toast.error('Sistemde en az bir aktif Admin (Yönetici) hesabı bulunmalıdır.');
      return;
    }
    if (await confirmAction(`"${user.name}" (${user.username}) kullanıcısını silmek istediğinizden emin misiniz?`)) {
      setUsers(users.filter((u) => u.id !== user.id));
      toast.success('Kullanıcı silindi.');
    }
  };

  const updateModulePermission = (
    moduleKey: PermissionModuleKey,
    action: PermissionAction,
    checked: boolean
  ) => {
    setActivePresetId(null);
    setFormData((prev) => {
      const merged = mergeUserPermissions(prev.permissions);
      const current = merged[moduleKey] || { view: false, create: false, edit: false, delete: false };
      let nextSet: PermissionSet = { ...current, [action]: checked };

      if (action !== 'view' && checked) {
        nextSet.view = true;
      }
      if (action === 'view' && !checked) {
        nextSet = { view: false, create: false, edit: false, delete: false };
      }

      return {
        ...prev,
        permissions: {
          ...merged,
          [moduleKey]: nextSet,
        },
      };
    });
  };

  const toggleRowAll = (moduleKey: PermissionModuleKey) => {
    setActivePresetId(null);
    setFormData((prev) => {
      const merged = mergeUserPermissions(prev.permissions);
      const current = merged[moduleKey];
      const allChecked = Boolean(current?.view && current?.create && current?.edit && current?.delete);
      const nextVal = !allChecked;
      return {
        ...prev,
        permissions: {
          ...merged,
          [moduleKey]: {
            view: nextVal,
            create: nextVal,
            edit: nextVal,
            delete: nextVal,
          },
        },
      };
    });
  };

  const toggleGroupAll = (groupKey: PermissionModuleDefinition['group']) => {
    setActivePresetId(null);
    setFormData((prev) => {
      const merged = mergeUserPermissions(prev.permissions);
      const groupItems = PERMISSION_MODULES.filter((m) => m.group === groupKey);
      const isGroupFullyEnabled = groupItems.every((m) => {
        const set = merged[m.key];
        return Boolean(set?.view && set?.create && set?.edit && set?.delete);
      });
      const nextVal = !isGroupFullyEnabled;
      const updated = { ...merged };
      for (const item of groupItems) {
        updated[item.key] = {
          view: nextVal,
          create: nextVal,
          edit: nextVal,
          delete: nextVal,
        };
      }
      return { ...prev, permissions: updated };
    });
  };

  const applyPreset = (presetId: string) => {
    const preset = ROLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setFormData((prev) => ({
      ...prev,
      permissions: mergeUserPermissions(preset.build()),
    }));
    toast.success(`"${preset.label}" yetki şablonu uygulandı.`);
  };

  const applyBulkMode = (mode: 'full' | 'view' | 'none') => {
    setActivePresetId(null);
    const set: PermissionSet =
      mode === 'full'
        ? { view: true, create: true, edit: true, delete: true }
        : mode === 'view'
          ? { view: true, create: false, edit: false, delete: false }
          : { view: false, create: false, edit: false, delete: false };
    setFormData((prev) => ({
      ...prev,
      permissions: createAllPermissions(set),
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) {
      toast.error('Bu işlem için yetkiniz bulunmuyor.');
      return;
    }

    const trimmedName = formData.name.trim();
    const trimmedUsername = formData.username.trim();
    const trimmedEmail = formData.email.trim();

    if (!trimmedName || !trimmedUsername || !trimmedEmail) {
      toast.error('Ad Soyad, Kullanıcı Adı ve E-posta alanları zorunludur.');
      return;
    }

    const duplicate = users.find(
      (u) =>
        u.id !== formData.id &&
        String(u.username || '').trim().toLowerCase() === trimmedUsername.toLowerCase()
    );
    if (duplicate) {
      toast.error(`"${trimmedUsername}" kullanıcı adı başka bir hesap tarafından kullanılıyor.`);
      return;
    }

    if (isEditing) {
      const originalUser = users.find((u) => u.id === formData.id);
      const wasActiveAdmin = originalUser && isAdminUser(originalUser) && originalUser.status === 'Aktif';
      const willBeActiveAdmin = formData.role === 'Admin' && formData.status === 'Aktif';

      if (wasActiveAdmin && !willBeActiveAdmin && activeAdminCount <= 1) {
        toast.error('Son aktif Admin hesabının rolünü düşüremez veya pasife alamazsınız.');
        return;
      }

      const toSave: User = {
        ...formData,
        name: trimmedName,
        username: trimmedUsername,
        email: trimmedEmail,
        permissions: mergeUserPermissions(formData.permissions),
      };

      if (!toSave.passwordHash && originalUser) {
        toSave.passwordHash = originalUser.passwordHash;
      }

      setUsers(users.map((u) => (u.id === formData.id ? toSave : u)));

      // Keep cached current user in sync immediately if editing own record
      if (toSave.id === currentUserId && typeof window !== 'undefined') {
        try {
          localStorage.setItem('esila_current_user', JSON.stringify(toSave));
        } catch {
          // ignore
        }
      }

      toast.success('Kullanıcı ve yetki ayarları güncellendi.');
    } else {
      if (!formData.passwordHash.trim()) {
        toast.error('Yeni kullanıcı için şifre belirlemelisiniz.');
        return;
      }
      const newUser: User = {
        ...formData,
        name: trimmedName,
        username: trimmedUsername,
        email: trimmedEmail,
        permissions: mergeUserPermissions(formData.permissions),
      };
      setUsers([...users, newUser]);
      toast.success('Yeni kullanıcı oluşturuldu.');
    }

    setIsModalOpen(false);
  };

  const getWarehouseName = (warehouseId?: string) => {
    if (!warehouseId) return 'Tüm Depolar';
    const wh = warehouses.find((w) => w.id === warehouseId);
    return wh ? wh.name : warehouseId;
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Kullanıcı ve Yetki Yönetimi</h3>
          <p className="text-sm text-slate-500 mt-0.5">
            27 modül bazlı erişim matrisi, hazır rol şablonları ve şube/depo kısıtlamalarıyla ekip yetkilerini yönetin.
          </p>
        </div>
        {canManageUsers && (
          <button
            type="button"
            onClick={handleAddNew}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-sm font-medium shrink-0"
          >
            <Plus size={16} />
            Yeni Kullanıcı
          </button>
        )}
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-xs font-medium text-slate-500">Toplam Kullanıcı</div>
          <div className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">{users.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-xs font-medium text-slate-500">Aktif Yönetici (Admin)</div>
          <div className="text-xl font-semibold text-emerald-700 mt-1 tabular-nums">{activeAdminCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-xs font-medium text-slate-500">Yetkilendirilebilir Modül</div>
          <div className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">{PERMISSION_MODULES.length}</div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="İsim, kullanıcı adı, e-posta veya şube ara..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>
        {!canManageUsers && (
          <div className="inline-flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
            <Lock size={13} />
            Salt okunur görünüm — düzenleme için yönetici yetkisi gerekir.
          </div>
        )}
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Ad Soyad / E-Posta</th>
                <th className="py-3 px-4">Kullanıcı Adı</th>
                <th className="py-3 px-4">Rol & Yetki Kapsamı</th>
                <th className="py-3 px-4">Şube / Depo</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    Aramanızla eşleşen kullanıcı bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const userIsAdmin = isAdminUser(user);
                  const isSelf = user.id === currentUserId;
                  const permCount = countActivePermissionModules(user.permissions);
                  return (
                    <tr key={user.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{user.name}</span>
                          {isSelf && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              Siz
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{user.email}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">{user.username}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border ${
                              userIsAdmin
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {userIsAdmin && <Shield size={12} />}
                            {user.role}
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {userIsAdmin
                              ? 'Tam Yetki'
                              : `${permCount.active} / ${permCount.total} modül`}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="flex items-center gap-1.5">
                          <Building2 size={12} className="text-slate-400 shrink-0" />
                          <span>{user.branch || 'Merkez'}</span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-slate-500">
                          <WarehouseIcon size={12} className="text-slate-400 shrink-0" />
                          <span>{getWarehouseName(user.assignedWarehouse)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            user.status === 'Aktif' ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {user.status === 'Aktif' ? (
                            <CheckCircle2 size={14} />
                          ) : (
                            <XCircle size={14} />
                          )}
                          {user.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEdit(user)}
                          disabled={!canManageUsers}
                          className="text-slate-600 hover:text-emerald-700 disabled:opacity-40 p-1.5 rounded-md hover:bg-emerald-50 transition-colors mr-1"
                          title="Düzenle ve Yetkilendir"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(user)}
                          disabled={!canManageUsers || isSelf}
                          className="text-slate-500 hover:text-rose-600 disabled:opacity-30 p-1.5 rounded-md hover:bg-rose-50 transition-colors"
                          title={isSelf ? 'Kendi hesabınız silinemez' : 'Kullanıcıyı Sil'}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center z-50 p-3 sm:p-5">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50">
              <div>
                <h4 className="text-base font-semibold text-slate-900">
                  {isEditing ? `Kullanıcıyı Düzenle: ${formData.name}` : 'Yeni Kullanıcı Oluştur'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hesap bilgilerini, şube/depo atamasını ve modül bazlı izin matrisini yapılandırın.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
                aria-label="Kapat"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
              <div className="p-6 overflow-y-auto space-y-6 flex-1">
                {/* Account Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Ad Soyad *</label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Örn: Ahmet Yılmaz"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Kullanıcı Adı *</label>
                    <input
                      type="text"
                      required
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                      placeholder="ahmet.yilmaz"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">E-Posta *</label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="ahmet@firma.com"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Şifre {isEditing ? '(Boş = Değişmez)' : '*'}
                    </label>
                    <input
                      type="password"
                      required={!isEditing}
                      value={formData.passwordHash}
                      onChange={(e) => setFormData({ ...formData, passwordHash: e.target.value })}
                      placeholder={isEditing ? '••••••••' : 'En az 6 karakter'}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Yetki Rolü</label>
                    <select
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value as 'Admin' | 'Kullanıcı' })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    >
                      <option value="Kullanıcı">Kullanıcı (Özel Modül Yetkileri)</option>
                      <option value="Admin">Admin (Tam Sistem Yetkisi)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Hesap Durumu</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value as 'Aktif' | 'Pasif' })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Pasif">Pasif (Giriş Kapalı)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Şube (Opsiyonel)</label>
                    <input
                      type="text"
                      value={formData.branch || ''}
                      onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                      placeholder="Örn: Merkez, Kadıköy"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Atanan Depo</label>
                    <select
                      value={formData.assignedWarehouse || ''}
                      onChange={(e) => setFormData({ ...formData, assignedWarehouse: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                    >
                      <option value="">Tüm Depolar (Kısıtlama Yok)</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Role-specific Permission Section */}
                {formData.role === 'Admin' ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 flex items-start gap-3">
                    <Shield size={18} className="text-emerald-700 shrink-0 mt-0.5" />
                    <div className="text-sm text-emerald-950">
                      <p className="font-semibold">Tam Yönetici Yetkisi Aktif</p>
                      <p className="text-xs text-emerald-800 mt-1">
                        Admin rolündeki kullanıcılar 27 ticari modülün tamamında görüntüleme, ekleme, düzenleme ve silme haklarına; ayrıca PayTR Sanal POS, Kullanıcı Yönetimi, E-Dönüşüm ve Sistem Yedekleme ayarlarına sınırsız erişime sahiptir.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 pt-2 border-t border-slate-200">
                    {/* Role Presets */}
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Sparkles size={14} className="text-emerald-600" />
                          <span>Hızlı Rol Şablonları</span>
                        </div>
                        <span className="text-xs text-slate-500 tabular-nums">
                          Aktif Modül: <strong className="text-slate-900">{selectedModuleSummary.active}</strong> / {selectedModuleSummary.total}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                        {ROLE_PRESETS.map((preset) => {
                          const isSelected = activePresetId === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => applyPreset(preset.id)}
                              className={`text-left p-2.5 rounded-lg border transition-colors ${
                                isSelected
                                  ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold">{preset.label}</span>
                                {isSelected && <Check size={13} className="text-emerald-600 shrink-0" />}
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 leading-snug">
                                {preset.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Matrix Toolbar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="relative flex-1 max-w-xs">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={moduleSearch}
                          onChange={(e) => setModuleSearch(e.target.value)}
                          placeholder="Modül ara (örn: PayTR, Kasa, Ayarlar)..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyBulkMode('full')}
                          className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors"
                        >
                          Tümünü Aç
                        </button>
                        <button
                          type="button"
                          onClick={() => applyBulkMode('view')}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
                        >
                          Yalnızca Görüntüle
                        </button>
                        <button
                          type="button"
                          onClick={() => applyBulkMode('none')}
                          className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition-colors"
                        >
                          Tümünü Kapat
                        </button>
                      </div>
                    </div>

                    {/* Grouped Permission Matrix Table */}
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              <th className="py-2.5 px-4">Modül</th>
                              <th className="py-2.5 px-3 text-center w-24">Görüntüle</th>
                              <th className="py-2.5 px-3 text-center w-24">Oluştur</th>
                              <th className="py-2.5 px-3 text-center w-24">Düzenle</th>
                              <th className="py-2.5 px-3 text-center w-20">Sil</th>
                              <th className="py-2.5 px-3 text-center w-20">Tümü</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {groupedModules.map((group) => (
                              <React.Fragment key={group.groupKey}>
                                <tr className="bg-slate-50/90 border-y border-slate-200">
                                  <td colSpan={5} className="py-2 px-4 text-xs font-semibold text-slate-800">
                                    {group.label}
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <button
                                      type="button"
                                      onClick={() => toggleGroupAll(group.groupKey)}
                                      className="text-[11px] font-medium text-emerald-700 hover:underline"
                                    >
                                      Grup Aç/Kapat
                                    </button>
                                  </td>
                                </tr>
                                {group.items.map((mod) => {
                                  const pSet = currentPerms[mod.key] || {
                                    view: false,
                                    create: false,
                                    edit: false,
                                    delete: false,
                                  };
                                  const isRowFull = pSet.view && pSet.create && pSet.edit && pSet.delete;
                                  return (
                                    <tr key={mod.key} className="hover:bg-slate-50/60 transition-colors">
                                      <td className="py-2.5 px-4">
                                        <div className="flex items-center gap-2">
                                          <span className="text-sm font-medium text-slate-800">{mod.label}</span>
                                          {mod.sensitive && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                              <ShieldAlert size={11} />
                                              Hassas
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-500 mt-0.5">{mod.description}</div>
                                      </td>
                                      {(['view', 'create', 'edit', 'delete'] as PermissionAction[]).map((action) => (
                                        <td key={action} className="py-2.5 px-3 text-center">
                                          <input
                                            type="checkbox"
                                            aria-label={`${mod.label} ${action}`}
                                            checked={Boolean(pSet[action])}
                                            onChange={(e) =>
                                              updateModulePermission(mod.key, action, e.target.checked)
                                            }
                                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                                          />
                                        </td>
                                      ))}
                                      <td className="py-2.5 px-3 text-center">
                                        <input
                                          type="checkbox"
                                          aria-label={`${mod.label} tüm yetkiler`}
                                          checked={isRowFull}
                                          onChange={() => toggleRowAll(mod.key)}
                                          className="w-4 h-4 rounded border-slate-300 text-slate-800 focus:ring-slate-500 cursor-pointer accent-slate-800"
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </React.Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-slate-500">
                  {formData.role === 'Admin'
                    ? 'Admin hesabı tüm modüllere tam erişimle kaydedilir.'
                    : 'Görüntüleme kapatıldığında o modülün ekleme/düzenleme/silme izinleri de otomatik kapatılır.'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg transition-colors"
                  >
                    {isEditing ? 'Değişiklikleri Kaydet' : 'Kullanıcıyı Oluştur'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
