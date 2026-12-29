import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { Category, SafeAdminUser, TransactionType } from '../types.ts';

interface SettingsViewProps {
  user: SafeAdminUser;
  categories: Category[];
  onCreateCategory: (input: { name: string; type: TransactionType; color: string }) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<string>;
}

const COLOR_PRESETS = ['#047857', '#059669', '#B45309', '#BE123C', '#334155'];

export function SettingsView({
  user,
  categories,
  onCreateCategory,
  onDeleteCategory,
  onChangePassword,
}: SettingsViewProps) {
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('income');
  const [catColor, setCatColor] = useState('#047857');
  const [catMsg, setCatMsg] = useState('');
  const [addingCat, setAddingCat] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [clearingCache, setClearingCache] = useState(false);
  const [cacheMsg, setCacheMsg] = useState('');
  const [cacheError, setCacheError] = useState('');

  const handleClearCache = async () => {
    setCacheMsg('');
    setCacheError('');
    setClearingCache(true);
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      // Force WebKit / iOS Safari to refresh cached HTML shell
      await fetch('/', { cache: 'reload' }).catch(() => undefined);
      setCacheMsg('Đã xóa bộ nhớ đệm. Đang tải lại phiên bản mới nhất...');
      window.setTimeout(() => {
        window.location.replace(`/?_v=${Date.now()}`);
      }, 400);
    } catch (err) {
      setCacheError(err instanceof Error ? err.message : 'Chưa xóa được bộ nhớ đệm. Vui lòng thử lại.');
      setClearingCache(false);
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatMsg('');
    if (!catName.trim()) return;
    setAddingCat(true);
    try {
      await onCreateCategory({ name: catName.trim(), type: catType, color: catColor });
      setCatName('');
      setCatMsg('Đã thêm mục mới.');
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : 'Chưa thêm được mục mới.');
    } finally {
      setAddingCat(false);
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    setPwError('');
    if (newPassword.length < 6) {
      setPwError('Mật khẩu mới cần ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setSavingPw(true);
    try {
      const msg = await onChangePassword(currentPassword, newPassword);
      setPwMsg(msg);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Chưa đổi được mật khẩu.');
    } finally {
      setSavingPw(false);
    }
  };

  const incomeCategories = categories.filter((c) => c.type === 'income');
  const expenseCategories = categories.filter((c) => c.type === 'expense');

  return (
    <div className="space-y-6">
      {/* Categories */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Các mục thu chi của chùa
        </h2>
        <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
          Thêm mục riêng nếu nhà chùa cần theo dõi thêm (ví dụ: Lễ Vu Lan, Đúc chuông...).
        </p>

        <form onSubmit={(e) => void handleAddCategory(e)} className="mt-5 flex flex-col sm:flex-row gap-3">
          <select
            value={catType}
            onChange={(e) => setCatType(e.target.value as TransactionType)}
            aria-label="Loại mục"
            className="min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="income">Tiền thu vào</option>
            <option value="expense">Tiền chi ra</option>
          </select>

          <input
            type="text"
            required
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="Nhập tên mục mới..."
            className="flex-1 min-h-[46px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900"
          />

          <div className="flex items-center gap-1.5">
            {COLOR_PRESETS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setCatColor(hex)}
                aria-label={`Chọn màu ${hex}`}
                className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                  catColor === hex ? 'border-slate-900 scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={addingCat}
            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm mục</span>
          </button>
        </form>

        {catMsg && <p className="mt-3 text-xs text-emerald-700 font-medium">{catMsg}</p>}

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-slate-100">
          <div>
            <h3 className="text-sm font-semibold text-emerald-800">Mục thu vào</h3>
            <ul className="mt-2 divide-y divide-slate-100">
              {incomeCategories.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="flex items-center gap-2.5 text-slate-800">
                    <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: c.color }} />
                    {c.name}
                  </span>
                  {!c.isDefault ? (
                    <button
                      type="button"
                      onClick={() => void onDeleteCategory(c.id)}
                      aria-label={`Xóa ${c.name}`}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Có sẵn</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-rose-800">Mục chi ra</h3>
            <ul className="mt-2 divide-y divide-slate-100">
              {expenseCategories.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="flex items-center gap-2.5 text-slate-800">
                    <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: c.color }} />
                    {c.name}
                  </span>
                  {!c.isDefault ? (
                    <button
                      type="button"
                      onClick={() => void onDeleteCategory(c.id)}
                      aria-label={`Xóa ${c.name}`}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Có sẵn</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Password change & Cache reset */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Đổi mật khẩu đăng nhập
          </h2>

          {user.authSource === 'env' ? (
            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              Mật khẩu đang được khóa cố định bởi người cài đặt hệ thống. Khi cần đổi, vui lòng liên hệ người phụ trách.
            </p>
          ) : (
            <form onSubmit={(e) => void handlePasswordSubmit(e)} className="mt-5 space-y-3.5">
              {pwError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {pwError}
                </div>
              )}
              {pwMsg && (
                <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {pwMsg}
                </div>
              )}
              <div>
                <label htmlFor="pw-current" className="block text-sm font-medium text-slate-700">
                  Mật khẩu hiện tại
                </label>
                <input
                  id="pw-current"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1 w-full min-h-[46px] rounded-lg border border-slate-300 px-3.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pw-new" className="block text-sm font-medium text-slate-700">
                  Mật khẩu mới (ít nhất 6 ký tự)
                </label>
                <input
                  id="pw-new"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full min-h-[46px] rounded-lg border border-slate-300 px-3.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pw-confirm" className="block text-sm font-medium text-slate-700">
                  Nhập lại mật khẩu mới
                </label>
                <input
                  id="pw-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full min-h-[46px] rounded-lg border border-slate-300 px-3.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingPw}
                className="w-full min-h-[48px] rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {savingPw ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
              </button>
            </form>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Cập nhật &amp; xóa bộ nhớ đệm
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Dùng khi ứng dụng mở từ màn hình chính iPhone / điện thoại chưa hiện giao diện mới sau khi cập nhật.
          </p>
          <p className="mt-2 text-xs text-slate-500 leading-relaxed">
            Chỉ xóa bộ nhớ tạm của giao diện, dữ liệu thu chi và công việc không bị mất. Sau khi tải lại, bạn chỉ cần nhập mật khẩu đăng nhập lại.
          </p>

          {cacheError && (
            <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {cacheError}
            </div>
          )}
          {cacheMsg && (
            <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {cacheMsg}
            </div>
          )}

          <button
            type="button"
            disabled={clearingCache}
            onClick={() => void handleClearCache()}
            className="mt-5 inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${clearingCache ? 'animate-spin' : ''}`} />
            <span>{clearingCache ? 'Đang xóa cache...' : 'Xóa cache & tải bản mới'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
