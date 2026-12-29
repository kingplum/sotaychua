import { Bell, CheckCheck, Send, Smartphone } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { showDeviceNotification } from '../hooks/usePWAInstall.ts';
import { formatRelativeTime, REMIND_OPTIONS } from '../lib/format.ts';
import type { NotificationLog, NotificationSettings } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface NotificationsViewProps {
  settings: NotificationSettings | null;
  logs: NotificationLog[];
  onSaveSettings: (next: {
    dailyEnabled: boolean;
    dailyTime: string;
    expenseReminderEnabled: boolean;
    taskReminderMinutes: number;
  }) => Promise<void>;
  onSendTest: () => Promise<NotificationLog>;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

type PermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

function getNotificationPermission(): PermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function NotificationsView({
  settings,
  logs,
  onSaveSettings,
  onSendTest,
  onMarkRead,
  onMarkAllRead,
}: NotificationsViewProps) {
  const [permission, setPermission] = useState<PermissionState>(getNotificationPermission());
  const [dailyEnabled, setDailyEnabled] = useState(true);
  const [dailyTime, setDailyTime] = useState('20:00');
  const [expenseReminderEnabled, setExpenseReminderEnabled] = useState(true);
  const [taskReminderMinutes, setTaskReminderMinutes] = useState(30);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!settings) return;
    setDailyEnabled(settings.dailyEnabled);
    setDailyTime(settings.dailyTime || '20:00');
    setExpenseReminderEnabled(settings.expenseReminderEnabled);
    setTaskReminderMinutes(settings.taskReminderMinutes ?? 30);
  }, [settings]);

  useEffect(() => {
    const syncPermission = () => setPermission(getNotificationPermission());
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  const handleRequestPermission = async () => {
    setFeedback('');
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      setFeedback('Trên iPhone, hãy bấm nút Chia sẻ → Thêm vào Màn hình chính → mở app từ màn hình chính rồi mới bật nhắc được.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        const shown = await showDeviceNotification(
          'Sổ Tay Số đã bật nhắc hẹn',
          'Từ giờ máy sẽ báo nhắc việc lễ và ghi sổ thu chi đúng giờ.',
          'sotayso-enabled'
        );
        setFeedback(
          shown
            ? 'Đã bật nhắc hẹn trên máy này. Hãy kiểm tra Trung tâm thông báo nếu không thấy biểu ngữ.'
            : 'Đã cấp quyền, nhưng máy chưa hiện biểu ngữ. Hãy kiểm tra mục Cài đặt → Thông báo → Sổ Tay Số và tắt chế độ Tập trung.'
        );
      } else if (result === 'denied') {
        setFeedback('Máy đang tắt quyền thông báo. Vui lòng mở Cài đặt điện thoại → Thông báo → Sổ Tay Số để bật lại.');
      }
    } catch {
      setFeedback('Trình duyệt này chưa cho phép bật thông báo. Hãy mở từ icon trên màn hình chính.');
    }
  };

  const handleTest = async () => {
    setFeedback('');
    setTesting(true);
    try {
      const log = await onSendTest();
      const currentPerm = getNotificationPermission();
      setPermission(currentPerm);
      if (currentPerm === 'granted') {
        const shown = await showDeviceNotification(log.title, log.body, `sotayso-test-${Date.now()}`);
        setFeedback(
          shown
            ? 'Đã gửi thông báo thử. Nếu đang mở app mà không thấy banner nổi, hãy vuốt từ đỉnh màn hình xuống để xem trong Trung tâm thông báo.'
            : 'Không thể hiển thị thông báo trên thiết bị này. Hãy kiểm tra quyền Thông báo trong Cài đặt máy (hoặc mở app từ màn hình chính).'
        );
      } else if (currentPerm === 'denied') {
        setFeedback('Quyền thông báo đang bị tắt trên máy. Vui lòng bật lại trong Cài đặt → Thông báo.');
      } else if (currentPerm === 'unsupported') {
        setFeedback('Đã lưu tin nhắc ở danh sách bên dưới. Trên iPhone, cần thêm web ra Màn hình chính trước khi nhận thông báo.');
      } else {
        setFeedback('Đã lưu tin nhắc thử ở danh sách bên dưới. Hãy bấm "Bật nhắc trên máy" để hiện thông báo.');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Chưa gửi được thông báo thử.');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback('');
    setSaving(true);
    try {
      await onSaveSettings({
        dailyEnabled,
        dailyTime,
        expenseReminderEnabled,
        taskReminderMinutes,
      });
      setFeedback('Đã lưu giờ nhắc.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Chưa lưu được giờ nhắc.');
    } finally {
      setSaving(false);
    }
  };

  const unreadCount = logs.filter((l) => !l.isRead).length;

  return (
    <div className="space-y-6">
      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Permission card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-900 shrink-0">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Nhắc hẹn trên điện thoại
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {permission === 'granted'
                  ? 'Đã bật — máy sẽ báo khi đến giờ việc lễ hoặc giờ ghi sổ.'
                  : permission === 'denied'
                    ? 'Đang tắt — hãy vào Cài đặt của điện thoại để mở lại quyền thông báo.'
                    : 'Chưa bật nhắc trên thiết bị này.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permission !== 'granted' && (
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                <span>Bật nhắc trên máy</span>
              </button>
            )}
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span>{testing ? 'Đang gửi...' : 'Nhắc thử'}</span>
            </button>
            <PWAInstallButton compact />
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs sm:text-sm text-slate-600">
          <Smartphone className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="space-y-1.5 leading-relaxed">
            <p>
              <strong>Trên iPhone:</strong> Bấm nút <strong>Chia sẻ</strong> ở dưới Safari → <strong>Thêm vào Màn hình chính</strong> → mở lại từ màn hình chính → bấm <strong>Bật nhắc trên máy</strong>.
            </p>
            <p className="text-xs text-slate-500">
              Lưu ý: hiện tại lịch nhắc chạy khi ứng dụng đang mở (chưa gửi đẩy ngầm khi đóng hẳn app hoặc khóa màn hình). Nếu đã bật mà không thấy banner nổi, kiểm tra <strong>Cài đặt iPhone → Thông báo → Sổ Tay Số</strong> và tắt chế độ Tập trung.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleSave(e)}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 self-start"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Chọn giờ nhắc
            </h2>
            <p className="text-xs text-slate-500">Điều chỉnh giờ nhắc cho phù hợp sinh hoạt của chùa</p>
          </div>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900">Nhắc mỗi tối</p>
              <p className="text-xs text-slate-500">Nhắc xem lại công việc và ghi chép trong ngày</p>
            </div>
            <input
              type="checkbox"
              checked={dailyEnabled}
              onChange={(e) => setDailyEnabled(e.target.checked)}
              className="mt-1 h-5 w-5 rounded border-slate-300 text-slate-900 focus:ring-slate-900 shrink-0"
            />
          </label>

          <div>
            <label htmlFor="daily-time" className="block text-sm font-medium text-slate-700">
              Giờ nhắc hàng ngày
            </label>
            <input
              id="daily-time"
              type="time"
              value={dailyTime}
              onChange={(e) => setDailyTime(e.target.value)}
              disabled={!dailyEnabled}
              className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900">Nhắc ghi sổ thu chi</p>
              <p className="text-xs text-slate-500">Kèm lời nhắc ghi lại tiền cúng dường và chi tiêu</p>
            </div>
            <input
              type="checkbox"
              checked={expenseReminderEnabled}
              onChange={(e) => setExpenseReminderEnabled(e.target.checked)}
              className="mt-1 h-5 w-5 rounded border-slate-300 text-slate-900 focus:ring-slate-900 shrink-0"
            />
          </label>

          <div>
            <label htmlFor="default-remind" className="block text-sm font-medium text-slate-700">
              Nhắc trước giờ việc lễ
            </label>
            <select
              id="default-remind"
              value={taskReminderMinutes}
              onChange={(e) => setTaskReminderMinutes(Number(e.target.value))}
              className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {REMIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Đang lưu...' : 'Lưu giờ nhắc'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Các tin nhắc gần đây
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {unreadCount > 0 ? `${unreadCount} tin chưa xem` : 'Đã xem hết'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkAllRead()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="h-4 w-4" />
                <span>Đã xem hết</span>
              </button>
            )}
          </div>

          {logs.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-slate-500">
              Chưa có tin nhắc nào.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className={`px-5 py-4 transition-colors ${log.isRead ? 'bg-white' : 'bg-slate-50/90'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm ${log.isRead ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}>
                        {log.title}
                      </p>
                      <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">{log.body}</p>
                      <p className="mt-1.5 text-xs text-slate-400">
                        {log.isRead ? 'Đã xem' : 'Mới'} · {formatRelativeTime(log.createdAt)}
                      </p>
                    </div>
                    {!log.isRead && (
                      <button
                        type="button"
                        onClick={() => void onMarkRead(log.id)}
                        className="min-h-[36px] shrink-0 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 cursor-pointer"
                      >
                        Đã xem
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
