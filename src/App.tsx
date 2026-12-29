import {
  Bell,
  CheckSquare,
  LayoutDashboard,
  LogOut,
  Settings,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminAuthView } from './components/AdminAuthView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { OfflineBanner } from './components/OfflineBanner.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { showDeviceNotification } from './hooks/usePWAInstall.ts';
import { ApiError, apiRequest, downloadAuthenticatedFile } from './lib/api.ts';
import { getCurrentMonthStr, getTodayStr } from './lib/format.ts';
import type {
  AppRoute,
  Category,
  DashboardSummary,
  FinancialReport,
  NotificationLog,
  NotificationSettings,
  ReportPeriod,
  SafeAdminUser,
  TaskItem,
  TaskPriority,
  TaskStatus,
  Transaction,
  TransactionType,
} from './types.ts';

function normalizeRoute(pathname: string): AppRoute {
  if (pathname.startsWith('/admin')) return '/admin';
  if (pathname.startsWith('/thu-chi')) return '/thu-chi';
  if (pathname.startsWith('/cong-viec')) return '/cong-viec';
  if (pathname.startsWith('/thong-bao')) return '/thong-bao';
  if (pathname.startsWith('/cai-dat')) return '/cai-dat';
  return '/';
}

const NAV_ITEMS: Array<{
  route: Exclude<AppRoute, '/' | '/admin'>;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { route: '/thu-chi', label: 'Thu chi', shortLabel: 'Thu chi', icon: Wallet },
  { route: '/cong-viec', label: 'Công việc', shortLabel: 'Công việc', icon: CheckSquare },
  { route: '/thong-bao', label: 'Thông báo', shortLabel: 'Thông báo', icon: Bell },
  { route: '/cai-dat', label: 'Cài đặt', shortLabel: 'Cài đặt', icon: Settings },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => normalizeRoute(window.location.pathname));
  // Bearer token kept in JS memory when freshly logged in; HttpOnly cookie restores session across F5 reloads
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SafeAdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | '/thu-chi' | '/cong-viec' | '/thong-bao' | '/cai-dat'>(() => {
    const initial = normalizeRoute(window.location.pathname);
    return initial === '/' || initial === '/admin' ? 'overview' : initial;
  });

  const [month, setMonth] = useState<string>(getCurrentMonthStr());
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [txFilterType, setTxFilterType] = useState<'all' | TransactionType>('all');
  const [txFilterCat, setTxFilterCat] = useState('');
  const [txSearch, setTxSearch] = useState('');

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskFilterStatus, setTaskFilterStatus] = useState<'all' | 'today' | 'overdue' | TaskStatus>('all');
  const [taskSearch, setTaskSearch] = useState('');

  const [notifSettings, setNotifSettings] = useState<NotificationSettings | null>(null);
  const [notifLogs, setNotifLogs] = useState<NotificationLog[]>([]);

  const [loading, setLoading] = useState(false);
  const [reportRefreshKey, setReportRefreshKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [externalTxModal, setExternalTxModal] = useState<{ open: boolean; type?: TransactionType; tx?: Transaction | null } | null>(null);
  const [externalTaskCreate, setExternalTaskCreate] = useState(false);

  const triggeredRemindersRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    if (window.location.pathname !== nextRoute) {
      window.history.pushState({}, '', nextRoute);
    }
    setRoute(nextRoute);
    if (nextRoute === '/admin') setActiveTab('overview');
    else if (nextRoute !== '/') setActiveTab(nextRoute);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_v')) {
      url.searchParams.delete('_v');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    const onPopState = () => {
      const r = normalizeRoute(window.location.pathname);
      setRoute(r);
      if (r === '/admin') setActiveTab('overview');
      else if (r !== '/') setActiveTab(r);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setUser(null);
        navigate('/admin');
        showToast('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        return true;
      }
      return false;
    },
    [navigate, showToast]
  );

  useEffect(() => {
    let active = true;
    apiRequest<{ user: SafeAdminUser }>('/api/auth/me')
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (!active) return;
        setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadAll = useCallback(
    async (authToken: string | null, targetMonth: string) => {
      setLoading(true);
      try {
        const [dashRes, catRes, txRes, taskRes, notifRes] = await Promise.all([
          apiRequest<DashboardSummary>(`/api/dashboard?month=${encodeURIComponent(targetMonth)}`, { token: authToken }),
          apiRequest<{ items: Category[] }>('/api/categories', { token: authToken }),
          apiRequest<{ items: Transaction[] }>(`/api/transactions?month=${encodeURIComponent(targetMonth)}`, { token: authToken }),
          apiRequest<{ items: TaskItem[] }>('/api/tasks', { token: authToken }),
          apiRequest<{ settings: NotificationSettings; logs: NotificationLog[] }>('/api/notifications', { token: authToken }),
        ]);
        setSummary(dashRes);
        setCategories(catRes.items);
        setTransactions(txRes.items);
        setTasks(taskRes.items);
        setNotifSettings(notifRes.settings);
        setNotifLogs(notifRes.logs);
      } catch (err) {
        if (!handleAuthError(err)) {
          showToast(err instanceof Error ? err.message : 'Không thể tải dữ liệu.');
        }
      } finally {
        setLoading(false);
      }
    },
    [handleAuthError, showToast]
  );

  const refreshSummary = useCallback(
    async (authToken: string | null, targetMonth: string) => {
      try {
        const dashRes = await apiRequest<DashboardSummary>(`/api/dashboard?month=${encodeURIComponent(targetMonth)}`, {
          token: authToken,
        });
        setSummary(dashRes);
      } catch (err) {
        handleAuthError(err);
      }
    },
    [handleAuthError]
  );

  useEffect(() => {
    if (!user) return;
    void loadAll(token, month);
  }, [user, token, month, loadAll]);

  // Active foreground reminder scheduler (checks tasks & daily expense reminder every 30s)
  useEffect(() => {
    if (!user) return;
    const checkReminders = () => {
      const now = new Date();
      const today = getTodayStr();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      for (const task of tasks) {
        if (task.status === 'done' || task.remindSent || !task.dueDate || !task.dueTime) continue;
        const dueDt = new Date(`${task.dueDate}T${task.dueTime}:00`);
        if (Number.isNaN(dueDt.getTime())) continue;
        const triggerAt = dueDt.getTime() - (task.remindMinutes || 0) * 60_000;
        const key = `task:${task.id}:${task.dueDate}:${task.dueTime}`;
        if (now.getTime() >= triggerAt && now.getTime() <= dueDt.getTime() + 60 * 60_000 && !triggeredRemindersRef.current.has(key)) {
          triggeredRemindersRef.current.add(key);
          const body = `Đến hạn lúc ${task.dueTime} ngày ${task.dueDate}.`;
          void showDeviceNotification(`Nhắc việc: ${task.title}`, body, key);
          showToast(`Nhắc việc: ${task.title}`);
          void apiRequest<{ item: NotificationLog }>('/api/notifications/log', {
            method: 'POST',
            token,
            body: { title: `Nhắc việc: ${task.title}`, body, type: 'task', relatedId: task.id },
          }).then((res) => {
            setNotifLogs((prev) => [res.item, ...prev]);
          });
        }
      }

      if (notifSettings?.dailyEnabled && notifSettings.dailyTime === hhmm) {
        const dailyKey = `daily:${today}:${hhmm}`;
        if (!triggeredRemindersRef.current.has(dailyKey)) {
          triggeredRemindersRef.current.add(dailyKey);
          const body = notifSettings.expenseReminderEnabled
            ? 'Đừng quên ghi chép các khoản thu chi và xem lại công việc ngày mai.'
            : 'Kiểm tra danh sách công việc hôm nay và chuẩn bị kế hoạch ngày mai.';
          void showDeviceNotification('Nhắc tổng kết hàng ngày', body, dailyKey);
          showToast('Nhắc tổng kết hàng ngày');
          void apiRequest<{ item: NotificationLog }>('/api/notifications/log', {
            method: 'POST',
            token,
            body: {
              title: 'Nhắc tổng kết hàng ngày',
              body,
              type: notifSettings.expenseReminderEnabled ? 'expense' : 'system',
              relatedId: null,
            },
          }).then((res) => {
            setNotifLogs((prev) => [res.item, ...prev]);
          });
        }
      }
    };

    checkReminders();
    const id = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(id);
  }, [user, token, tasks, notifSettings, showToast]);

  const handleLoginSuccess = (newToken: string, newUser: SafeAdminUser) => {
    setToken(newToken);
    setUser(newUser);
    navigate('/admin');
    showToast('Đã đăng nhập.');
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(() => undefined);
    setToken(null);
    setUser(null);
    setSummary(null);
    navigate('/');
  };

  const handleSaveTransaction = async (payload: {
    id?: string;
    type: TransactionType;
    amount: number;
    categoryId: string;
    title: string;
    note: string;
    txDate: string;
  }) => {
    if (!user) return;
    if (payload.id) {
      await apiRequest(`/api/transactions/${payload.id}`, { method: 'PUT', token, body: payload });
      showToast('Đã cập nhật khoản thu chi.');
    } else {
      await apiRequest('/api/transactions', { method: 'POST', token, body: payload });
      showToast('Đã lưu khoản mới.');
    }
    const txRes = await apiRequest<{ items: Transaction[] }>(`/api/transactions?month=${encodeURIComponent(month)}`, { token });
    setTransactions(txRes.items);
    setReportRefreshKey((k) => k + 1);
    await refreshSummary(token, month);
  };

  const handleDeleteTransaction = async (id: string) => {
    if (!user) return;
    await apiRequest(`/api/transactions/${id}`, { method: 'DELETE', token });
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    setReportRefreshKey((k) => k + 1);
    await refreshSummary(token, month);
    showToast('Đã xóa khoản thu chi.');
  };

  const handleFetchReport = useCallback(
    async (params: { period: ReportPeriod; year: number; month: number; quarter: number }) => {
      if (!user) throw new Error('Vui lòng đăng nhập lại.');
      const qs = new URLSearchParams({
        period: params.period,
        year: String(params.year),
        month: String(params.month),
        quarter: String(params.quarter),
      });
      try {
        return await apiRequest<FinancialReport>(`/api/reports?${qs.toString()}`, { token });
      } catch (err) {
        handleAuthError(err);
        throw err;
      }
    },
    [user, token, handleAuthError]
  );

  const handleExportReport = useCallback(
    (params: { period: ReportPeriod; year: number; month: number; quarter: number }) => {
      if (!user) return;
      const qs = new URLSearchParams({
        period: params.period,
        year: String(params.year),
        month: String(params.month),
        quarter: String(params.quarter),
      });
      const slug =
        params.period === 'year'
          ? `nam-${params.year}`
          : params.period === 'quarter'
            ? `quy-${params.quarter}-${params.year}`
            : `thang-${String(params.month).padStart(2, '0')}-${params.year}`;
      void downloadAuthenticatedFile(
        `/api/reports/export?${qs.toString()}`,
        token,
        `tong-ket-thu-chi-${slug}.csv`
      ).catch(() => showToast('Không thể xuất báo cáo CSV.'));
    },
    [user, token, showToast]
  );

  const handleSaveTask = async (payload: {
    id?: string;
    title: string;
    description: string;
    priority: TaskPriority;
    status: TaskStatus;
    dueDate: string | null;
    dueTime: string | null;
    remindMinutes: number;
    categoryLabel: string;
  }) => {
    if (!user) return;
    if (payload.id) {
      await apiRequest(`/api/tasks/${payload.id}`, { method: 'PUT', token, body: payload });
      showToast('Đã lưu công việc.');
    } else {
      await apiRequest('/api/tasks', { method: 'POST', token, body: payload });
      showToast('Đã thêm việc mới.');
    }
    const taskRes = await apiRequest<{ items: TaskItem[] }>('/api/tasks', { token });
    setTasks(taskRes.items);
    await refreshSummary(token, month);
  };

  const handleToggleTaskDone = async (task: TaskItem) => {
    if (!user) return;
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    await apiRequest(`/api/tasks/${task.id}/status`, { method: 'PATCH', token, body: { status: nextStatus } });
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    await refreshSummary(token, month);
    showToast(nextStatus === 'done' ? 'Đã đánh dấu hoàn thành.' : 'Đã mở lại công việc.');
  };

  const handleDeleteTask = async (id: string) => {
    if (!user) return;
    await apiRequest(`/api/tasks/${id}`, { method: 'DELETE', token });
    setTasks((prev) => prev.filter((t) => t.id !== id));
    await refreshSummary(token, month);
    showToast('Đã xóa công việc.');
  };

  const handleSaveNotifSettings = async (next: {
    dailyEnabled: boolean;
    dailyTime: string;
    expenseReminderEnabled: boolean;
    taskReminderMinutes: number;
  }) => {
    if (!user) return;
    const res = await apiRequest<{ settings: NotificationSettings }>('/api/notifications/settings', {
      method: 'POST',
      token,
      body: next,
    });
    setNotifSettings(res.settings);
  };

  const handleSendTestNotification = async () => {
    if (!user) throw new Error('Vui lòng đăng nhập lại.');
    const res = await apiRequest<{ item: NotificationLog }>('/api/notifications/test', { method: 'POST', token });
    setNotifLogs((prev) => [res.item, ...prev]);
    await refreshSummary(token, month);
    return res.item;
  };

  const handleMarkNotifRead = async (id: string) => {
    if (!user) return;
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH', token });
    setNotifLogs((prev) => prev.map((l) => (l.id === id ? { ...l, isRead: true } : l)));
    await refreshSummary(token, month);
  };

  const handleMarkAllNotifRead = async () => {
    if (!user) return;
    await apiRequest('/api/notifications/read-all', { method: 'POST', token });
    setNotifLogs((prev) => prev.map((l) => ({ ...l, isRead: true })));
    await refreshSummary(token, month);
    showToast('Đã đánh dấu xem tất cả.');
  };

  const handleCreateCategory = async (input: { name: string; type: TransactionType; color: string }) => {
    if (!user) return;
    const res = await apiRequest<{ item: Category }>('/api/categories', { method: 'POST', token, body: input });
    setCategories((prev) => [...prev, res.item]);
  };

  const handleDeleteCategory = async (id: string) => {
    if (!user) return;
    await apiRequest(`/api/categories/${id}`, { method: 'DELETE', token });
    setCategories((prev) => prev.filter((c) => c.id !== id));
    showToast('Đã xóa mục.');
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    if (!user) throw new Error('Vui lòng đăng nhập lại.');
    const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      token,
      body: { currentPassword, newPassword },
    });
    return res.message;
  };

  // Filtered client-side lists for instant responsiveness
  const filteredTransactions = transactions.filter((tx) => {
    if (txFilterType !== 'all' && tx.type !== txFilterType) return false;
    if (txFilterCat && tx.categoryId !== txFilterCat) return false;
    if (txSearch.trim()) {
      const q = txSearch.trim().toLowerCase();
      return `${tx.title} ${tx.categoryName} ${tx.note}`.toLowerCase().includes(q);
    }
    return true;
  });

  const today = getTodayStr();
  const filteredTasks = tasks.filter((task) => {
    if (taskFilterStatus === 'today' && task.dueDate !== today) return false;
    if (taskFilterStatus === 'overdue' && (task.status === 'done' || !task.dueDate || task.dueDate >= today)) return false;
    if (taskFilterStatus !== 'all' && taskFilterStatus !== 'today' && taskFilterStatus !== 'overdue' && task.status !== taskFilterStatus) return false;
    if (taskSearch.trim()) {
      const q = taskSearch.trim().toLowerCase();
      return `${task.title} ${task.description} ${task.categoryLabel}`.toLowerCase().includes(q);
    }
    return true;
  });

  const unreadNotifs = notifLogs.filter((l) => !l.isRead).length;

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">Đang mở sổ...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AdminAuthView onSuccess={handleLoginSuccess} />
        <OfflineBanner />
      </>
    );
  }

  const pageMeta =
    activeTab === 'overview'
      ? { title: 'Tổng quan', subtitle: 'Thu chi và công việc nhà chùa' }
      : activeTab === '/thu-chi'
        ? { title: 'Thu chi', subtitle: 'Sổ ghi tiền cúng dường và chi tiêu theo tháng' }
        : activeTab === '/cong-viec'
          ? { title: 'Công việc', subtitle: 'Việc nhà chùa và lịch nhắc hẹn' }
          : activeTab === '/thong-bao'
            ? { title: 'Thông báo', subtitle: 'Bật lời nhắc trên điện thoại và máy tính' }
            : { title: 'Cài đặt', subtitle: 'Các mục thu chi và mật khẩu đăng nhập' };

  const selectWorkspaceTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    const targetPath: AppRoute = tab === 'overview' ? '/admin' : tab;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(targetPath);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center px-6 border-b border-slate-100">
          <button
            type="button"
            onClick={() => selectWorkspaceTab('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
          >
            Sổ Tay Số
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          <button
            type="button"
            onClick={() => selectWorkspaceTab('overview')}
            className={`w-full min-h-[42px] flex items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span className="truncate">Tổng quan</span>
          </button>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => selectWorkspaceTab(item.route)}
                className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-lg px-3 text-sm font-medium transition-colors cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.route === '/thong-bao' && unreadNotifs > 0 && (
                  <span className={`font-mono text-xs tabular-nums ${active ? 'text-slate-200' : 'text-rose-700 font-semibold'}`}>
                    {unreadNotifs}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Compact sticky top bar */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-base lg:text-xl font-semibold text-slate-900 truncate">
              {pageMeta.title}
            </h1>
            <p className="hidden lg:block text-xs text-slate-500 truncate">{pageMeta.subtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Đăng xuất"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10">
          {activeTab === 'overview' && (
            <OverviewView
              month={month}
              onChangeMonth={setMonth}
              summary={summary}
              loading={loading}
              reportRefreshKey={reportRefreshKey}
              onFetchReport={handleFetchReport}
              onExportReport={handleExportReport}
              onQuickAddTransaction={(type) => {
                setExternalTxModal({ open: true, type });
                selectWorkspaceTab('/thu-chi');
              }}
              onQuickAddTask={() => {
                setExternalTaskCreate(true);
                selectWorkspaceTab('/cong-viec');
              }}
              onToggleTaskDone={(task) => void handleToggleTaskDone(task)}
              onNavigate={(dest) => selectWorkspaceTab(dest)}
            />
          )}

          {activeTab === '/thu-chi' && (
            <TransactionsView
              month={month}
              onChangeMonth={setMonth}
              items={filteredTransactions}
              categories={categories}
              loading={loading}
              filterType={txFilterType}
              onFilterType={setTxFilterType}
              filterCategoryId={txFilterCat}
              onFilterCategoryId={setTxFilterCat}
              search={txSearch}
              onSearch={setTxSearch}
              onSave={handleSaveTransaction}
              onDelete={handleDeleteTransaction}
              onExportCsv={() => {
                const params = new URLSearchParams({ month });
                if (txFilterType !== 'all') params.set('type', txFilterType);
                void downloadAuthenticatedFile(
                  `/api/transactions/export?${params.toString()}`,
                  token,
                  `so-thu-chi-${month}.csv`
                ).catch(() => showToast('Không thể xuất file CSV.'));
              }}
              externalModal={externalTxModal}
              onClearExternalModal={() => setExternalTxModal(null)}
            />
          )}

          {activeTab === '/cong-viec' && (
            <TasksView
              items={filteredTasks}
              loading={loading}
              filterStatus={taskFilterStatus}
              onFilterStatus={setTaskFilterStatus}
              search={taskSearch}
              onSearch={setTaskSearch}
              onSave={handleSaveTask}
              onToggleDone={handleToggleTaskDone}
              onDelete={handleDeleteTask}
              externalCreateOpen={externalTaskCreate}
              onClearExternalCreate={() => setExternalTaskCreate(false)}
            />
          )}

          {activeTab === '/thong-bao' && (
            <NotificationsView
              settings={notifSettings}
              logs={notifLogs}
              onSaveSettings={handleSaveNotifSettings}
              onSendTest={handleSendTestNotification}
              onMarkRead={handleMarkNotifRead}
              onMarkAllRead={handleMarkAllNotifRead}
            />
          )}

          {activeTab === '/cai-dat' && (
            <SettingsView
              user={user}
              categories={categories}
              onCreateCategory={handleCreateCategory}
              onDeleteCategory={handleDeleteCategory}
              onChangePassword={handleChangePassword}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (56px height + safe-area; aggregate sticky <= 15%) */}
      <nav
        aria-label="Điều hướng chính"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          <button
            type="button"
            onClick={() => selectWorkspaceTab('overview')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
              activeTab === 'overview' ? 'text-slate-900' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Tổng quan</span>
          </button>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => selectWorkspaceTab(item.route)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                  active ? 'text-slate-900' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.shortLabel}</span>
                {item.route === '/thong-bao' && unreadNotifs > 0 && (
                  <span className="sr-only">{unreadNotifs} thông báo chưa đọc</span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Transient toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg animate-fade-in"
        >
          {toast}
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
