import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.ts';
import type { SafeAdminUser } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AdminAuthViewProps {
  onSuccess: (token: string, user: SafeAdminUser) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_workspace_desk_1798378821024.jpg';

export function AdminAuthView({ onSuccess }: AdminAuthViewProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('Người quản lý sổ');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<{ initialized: boolean }>('/api/auth/status')
      .then((res) => {
        if (!active) return;
        setInitialized(res.initialized);
        setLoadingStatus(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Chưa kết nối được tới máy chủ. Vui lòng thử lại sau ít phút.');
        setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!initialized) {
      if (password.length < 8) {
        setError('Mật khẩu cần ít nhất 8 ký tự cho an toàn.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu nhập lại chưa khớp.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = initialized ? '/api/auth/login' : '/api/auth/setup';
      const body = initialized
        ? { email: email.trim(), password, rememberMe }
        : { email: email.trim(), password, displayName: displayName.trim() || 'Người quản lý sổ' };

      const res = await apiRequest<{ token: string; user: SafeAdminUser }>(endpoint, {
        method: 'POST',
        body,
      });
      onSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa đăng nhập được, vui lòng kiểm tra lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      <div className="lg:col-span-6 flex flex-col justify-between px-5 sm:px-10 lg:px-16 py-8">
        <div className="flex items-center justify-between gap-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            Sổ Tay Số
          </span>
          <PWAInstallButton compact />
        </div>

        <div className="my-10 mx-auto w-full max-w-md">
          <div className="flex items-center gap-3 text-slate-900">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white shrink-0">
              {initialized ? <Lock className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </div>
            <div>
              <p className="text-xs text-slate-500">Sổ Tay Số</p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                {loadingStatus
                  ? 'Đang mở...'
                  : initialized
                    ? 'Đăng nhập sổ quản lý'
                    : 'Tạo mật khẩu lần đầu'}
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
            {initialized
              ? 'Nhập email và mật khẩu để xem sổ thu chi, công việc và lịch nhắc hẹn của chùa.'
              : 'Lần đầu sử dụng, vui lòng đặt email và mật khẩu riêng để giữ an toàn cho sổ thu chi nhà chùa.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          {loadingStatus ? (
            <div className="mt-8 space-y-4">
              <div className="h-12 rounded-lg bg-slate-200/70 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-200/70 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-200/70 animate-pulse" />
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-4">
              {!initialized && (
                <div>
                  <label htmlFor="admin-name" className="block text-sm font-medium text-slate-700">
                    Tên gọi hiển thị
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ví dụ: Thầy Minh, Cô Lan..."
                    className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              )}

              <div>
                <label htmlFor="admin-email" className="block text-sm font-medium text-slate-700">
                  Email đăng nhập
                </label>
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ten@email.com"
                  className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
                  {initialized ? 'Mật khẩu' : 'Đặt mật khẩu (ít nhất 8 ký tự)'}
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={initialized ? 'current-password' : 'new-password'}
                    required
                    minLength={initialized ? 1 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="w-full min-h-[48px] rounded-lg border border-slate-300 bg-white pl-3.5 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {!initialized && (
                <div>
                  <label htmlFor="admin-confirm" className="block text-sm font-medium text-slate-700">
                    Nhập lại mật khẩu
                  </label>
                  <input
                    id="admin-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại giống ở trên"
                    className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              )}

              {initialized && (
                <label className="flex items-center gap-2.5 text-sm text-slate-600 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>Ghi nhớ trong phiên này</span>
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 w-full min-h-[50px] rounded-lg bg-slate-900 px-4 text-base font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Đang xử lý...'
                  : initialized
                    ? 'Đăng nhập'
                    : 'Lưu mật khẩu và mở sổ'}
              </button>
            </form>
          )}
        </div>

        <p className="text-xs text-slate-500">
          Sổ thu chi và lịch nhắc việc nhà chùa
        </p>
      </div>

      <div className="hidden lg:block lg:col-span-6 relative bg-slate-200 border-l border-slate-200 overflow-hidden">
        <img
          src={HERO_IMAGE}
          alt="Sổ tay ghi chép gọn gàng trên bàn sáng"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-slate-900/20 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-display text-2xl font-semibold leading-snug max-w-md">
            Ghi chép rõ ràng mỗi ngày để việc thu chi và Phật sự luôn gọn gàng, an tâm.
          </p>
        </div>
      </div>
    </div>
  );
}
