import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Plus,
} from 'lucide-react';
import {
  formatDisplayDate,
  formatMonthLabel,
  formatVND,
  getTodayStr,
  PRIORITY_LABELS,
  shiftMonth,
} from '../lib/format.ts';
import type { DashboardSummary, FinancialReport, ReportPeriod, TaskItem } from '../types.ts';
import { ReportsSection } from './ReportsSection.tsx';

interface ReportParams {
  period: ReportPeriod;
  year: number;
  month: number;
  quarter: number;
}

interface OverviewViewProps {
  month: string;
  onChangeMonth: (next: string) => void;
  summary: DashboardSummary | null;
  loading: boolean;
  reportRefreshKey: number;
  onFetchReport: (params: ReportParams) => Promise<FinancialReport>;
  onExportReport: (params: ReportParams) => void;
  onQuickAddTransaction: (type: 'income' | 'expense') => void;
  onQuickAddTask: () => void;
  onToggleTaskDone: (task: TaskItem) => void;
  onNavigate: (route: '/thu-chi' | '/cong-viec' | '/thong-bao') => void;
}

export function OverviewView({
  month,
  onChangeMonth,
  summary,
  loading,
  reportRefreshKey,
  onFetchReport,
  onExportReport,
  onQuickAddTransaction,
  onQuickAddTask,
  onToggleTaskDone,
  onNavigate,
}: OverviewViewProps) {
  const today = getTodayStr();

  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70" />
          ))}
        </div>
        <div className="h-96 rounded-xl bg-slate-200/70" />
      </div>
    );
  }

  const data = summary;
  const pendingCount = (data?.taskCounts.todo || 0) + (data?.taskCounts.inProgress || 0);

  return (
    <div className="space-y-6">
      {/* Month selector & Quick actions (hidden on mobile as requested) */}
      <div className="hidden sm:flex sm:items-center sm:justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 self-start">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
            aria-label="Tháng trước"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-3 text-sm font-semibold text-slate-900 min-w-[132px] text-center whitespace-nowrap">
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
            aria-label="Tháng sau"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickAddTransaction('income')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-sm font-medium text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownLeft className="h-4 w-4" />
            <span>Ghi tiền thu</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAddTransaction('expense')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-4 text-sm font-medium text-rose-800 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpRight className="h-4 w-4" />
            <span>Ghi tiền chi</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddTask}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm việc</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs text-slate-500">Tiền thu tháng này</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-semibold text-emerald-700 tabular-nums truncate">
            +{formatVND(data?.totalIncome || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatMonthLabel(month)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs text-slate-500">Tiền chi tháng này</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-semibold text-rose-700 tabular-nums truncate">
            -{formatVND(data?.totalExpense || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {data?.transactionCount || 0} khoản đã ghi
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs text-slate-500">Tiền còn lại</p>
          <p
            className={`mt-2 font-mono text-lg sm:text-xl font-semibold tabular-nums truncate ${
              (data?.netBalance || 0) >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatVND(data?.netBalance || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {(data?.netBalance || 0) >= 0 ? 'Thu nhiều hơn chi' : 'Chi nhiều hơn thu'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs text-slate-500">Việc chưa xong</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-semibold text-slate-900 tabular-nums">
            {pendingCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {(data?.taskCounts.overdue || 0) > 0 ? (
              <span className="text-rose-700 font-medium">{data?.taskCounts.overdue} việc trễ hạn</span>
            ) : (
              `${data?.taskCounts.done || 0} việc đã xong`
            )}
          </p>
        </div>
      </div>

      {/* Interactive Report / Summary section (Month / Quarter / Year) */}
      <ReportsSection
        activeMonth={month}
        refreshKey={reportRefreshKey}
        onFetchReport={onFetchReport}
        onExportReport={onExportReport}
        onQuickAddTransaction={onQuickAddTransaction}
      />

      {/* Upcoming Tasks */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Công việc sắp đến hạn
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('/cong-viec')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
          >
            Mở danh sách
          </button>
        </div>

        {data && data.upcomingTasks.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {data.upcomingTasks.map((task) => {
              const isOverdue = Boolean(task.dueDate && task.dueDate < today);
              return (
                <li key={task.id} className="flex items-start gap-2 px-3 py-2.5 hover:bg-slate-50 transition-colors">
                  <button
                    type="button"
                    onClick={() => onToggleTaskDone(task)}
                    aria-label={`Đánh dấu hoàn thành ${task.title}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-700 shrink-0 cursor-pointer"
                  >
                    {task.status === 'done' ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1 py-1.5 pr-2">
                    <p className="text-sm font-medium text-slate-900 truncate">{task.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span className={isOverdue ? 'text-rose-700 font-medium' : ''}>
                        {isOverdue ? 'Quá hạn · ' : ''}
                        {formatDisplayDate(task.dueDate)}
                        {task.dueTime ? ` lúc ${task.dueTime}` : ''}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>Ưu tiên {PRIORITY_LABELS[task.priority].toLowerCase()}</span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-slate-500">Không còn công việc nào đang chờ xử lý.</p>
          </div>
        )}
      </div>
    </div>
  );
}
