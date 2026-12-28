import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatShortVND, formatVND } from '../lib/format.ts';
import type { CategoryBreakdown, FinancialReport, ReportPeriod } from '../types.ts';

interface ReportParams {
  period: ReportPeriod;
  year: number;
  month: number;
  quarter: number;
}

interface ReportsSectionProps {
  activeMonth: string; // YYYY-MM
  refreshKey: number;
  onFetchReport: (params: ReportParams) => Promise<FinancialReport>;
  onExportReport: (params: ReportParams) => void;
  onQuickAddTransaction: (type: 'income' | 'expense') => void;
}

const PERIOD_TABS: Array<{ id: ReportPeriod; label: string }> = [
  { id: 'month', label: 'Tháng' },
  { id: 'quarter', label: 'Quý' },
  { id: 'year', label: 'Năm' },
];

function parseMonthStr(monthStr: string): { year: number; month: number; quarter: number } {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Math.min(12, Math.max(1, Number(mStr) || new Date().getMonth() + 1));
  return { year, month, quarter: Math.ceil(month / 3) };
}

function formatComparisonText(current: number, previous: number, prevLabel: string): string | null {
  if (previous <= 0) return null;
  const diff = current - previous;
  const pct = Math.round((Math.abs(diff) / previous) * 100);
  if (pct === 0) return `Bằng ${prevLabel}`;
  return diff > 0 ? `Tăng ${pct}% so với ${prevLabel}` : `Giảm ${pct}% so với ${prevLabel}`;
}

function BreakdownColumn({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: CategoryBreakdown[];
  emptyText: string;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {items.length > 0 ? (
        <div className="mt-3.5 space-y-3.5">
          {items.map((item) => (
            <div key={item.categoryId}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-slate-700 truncate min-w-0">
                  {item.categoryName}
                  {item.count ? (
                    <span className="text-xs text-slate-400"> · {item.count} khoản</span>
                  ) : null}
                </span>
                <span className="font-mono text-xs font-medium text-slate-900 tabular-nums shrink-0">
                  {formatShortVND(item.amount)} · {item.percent}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(4, item.percent)}%`, backgroundColor: item.color }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-500">{emptyText}</p>
      )}
    </div>
  );
}

export function ReportsSection({
  activeMonth,
  refreshKey,
  onFetchReport,
  onExportReport,
  onQuickAddTransaction,
}: ReportsSectionProps) {
  const initial = parseMonthStr(activeMonth);
  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [year, setYear] = useState<number>(initial.year);
  const [month, setMonth] = useState<number>(initial.month);
  const [quarter, setQuarter] = useState<number>(initial.quarter);

  const [report, setReport] = useState<FinancialReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Keep report cursor synced when user switches the top month selector on desktop
  useEffect(() => {
    const parsed = parseMonthStr(activeMonth);
    setYear(parsed.year);
    setMonth(parsed.month);
    setQuarter(parsed.quarter);
  }, [activeMonth]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    onFetchReport({ period, year, month, quarter })
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Chưa tải được báo cáo tổng kết.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, year, month, quarter, refreshKey, onFetchReport]);

  const shiftPeriod = (delta: number) => {
    if (period === 'year') {
      setYear((y) => Math.min(2100, Math.max(2000, y + delta)));
      return;
    }
    if (period === 'quarter') {
      const totalQ = year * 4 + (quarter - 1) + delta;
      const nextY = Math.floor(totalQ / 4);
      const nextQ = ((totalQ % 4) + 4) % 4 + 1;
      setYear(Math.min(2100, Math.max(2000, nextY)));
      setQuarter(nextQ);
      return;
    }
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
    setQuarter(Math.ceil((d.getMonth() + 1) / 3));
  };

  const currentLabel =
    period === 'year'
      ? `Năm ${year}`
      : period === 'quarter'
        ? `Quý ${quarter}, ${year}`
        : `Tháng ${month}, ${year}`;

  const incomeCompare = report
    ? formatComparisonText(report.totalIncome, report.previous.totalIncome, report.prevLabel)
    : null;
  const expenseCompare = report
    ? formatComparisonText(report.totalExpense, report.previous.totalExpense, report.prevLabel)
    : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Header & Period controls */}
      <div className="p-5 sm:p-6 border-b border-slate-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Báo cáo tổng kết thu chi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Xem tổng hợp tiền thu, tiền chi và số dư theo tháng, quý hoặc năm
            </p>
          </div>

          <button
            type="button"
            onClick={() => onExportReport({ period, year, month, quarter })}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Xuất CSV</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Segmented period tabs */}
          <div
            role="tablist"
            aria-label="Kỳ báo cáo"
            className="grid grid-cols-3 sm:inline-flex rounded-lg bg-slate-100 p-1 gap-1 w-full sm:w-auto"
          >
            {PERIOD_TABS.map((tab) => {
              const active = period === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriod(tab.id)}
                  className={`min-h-[40px] sm:min-h-[36px] px-4 rounded-md text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Period navigator */}
          <div className="inline-flex items-center justify-between sm:justify-start gap-1 rounded-lg border border-slate-200 bg-white p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label="Kỳ trước"
              className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-semibold text-slate-900 min-w-[132px] text-center whitespace-nowrap">
              {currentLabel}
            </span>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label="Kỳ sau"
              className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="mx-5 sm:mx-6 mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="p-5 sm:p-6 space-y-6 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 rounded-lg bg-slate-100" />
            ))}
          </div>
          <div className="h-64 rounded-lg bg-slate-100" />
        </div>
      ) : report ? (
        <div className={loading ? 'opacity-65 transition-opacity' : ''}>
          {/* Totals strip (hairline separated, no nested cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-100">
            <div className="px-5 py-4 sm:px-6 sm:py-5">
              <p className="text-xs text-slate-500">
                Tổng thu · {report.incomeCount} khoản
              </p>
              <p className="mt-1.5 font-mono text-lg sm:text-xl font-semibold text-emerald-700 tabular-nums">
                +{formatVND(report.totalIncome)}
              </p>
              {incomeCompare && (
                <p className="mt-1 text-xs text-slate-500">{incomeCompare}</p>
              )}
            </div>

            <div className="px-5 py-4 sm:px-6 sm:py-5">
              <p className="text-xs text-slate-500">
                Tổng chi · {report.expenseCount} khoản
              </p>
              <p className="mt-1.5 font-mono text-lg sm:text-xl font-semibold text-rose-700 tabular-nums">
                -{formatVND(report.totalExpense)}
              </p>
              {expenseCompare && (
                <p className="mt-1 text-xs text-slate-500">{expenseCompare}</p>
              )}
            </div>

            <div className="px-5 py-4 sm:px-6 sm:py-5">
              <p className="text-xs text-slate-500">
                Còn lại (Thu − Chi)
              </p>
              <p
                className={`mt-1.5 font-mono text-lg sm:text-xl font-semibold tabular-nums ${
                  report.netBalance >= 0 ? 'text-slate-900' : 'text-rose-700'
                }`}
              >
                {formatVND(report.netBalance)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {report.transactionCount === 0
                  ? 'Chưa có khoản nào trong kỳ'
                  : report.netBalance >= 0
                    ? 'Thu nhiều hơn chi'
                    : 'Chi nhiều hơn thu'}
              </p>
            </div>
          </div>

          {report.transactionCount === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm text-slate-500">
                Chưa có khoản thu chi nào được ghi nhận trong {report.label.toLowerCase()}.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onQuickAddTransaction('income')}
                  className="min-h-[42px] rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-sm font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  Ghi tiền thu
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAddTransaction('expense')}
                  className="min-h-[42px] rounded-lg border border-rose-200 bg-rose-50 px-4 text-sm font-medium text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  Ghi tiền chi
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {/* Bar chart */}
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {period === 'month'
                      ? `Biểu đồ thu chi theo tuần (${report.label})`
                      : period === 'quarter'
                        ? `Biểu đồ thu chi 3 tháng (${report.label})`
                        : `Biểu đồ thu chi 12 tháng (${report.label})`}
                  </h3>
                  <div className="flex items-center gap-4 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                      Thu
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
                      Chi
                    </span>
                  </div>
                </div>

                <div className="h-60 sm:h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report.series}
                      margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                      barGap={period === 'year' ? 2 : 6}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748B', fontSize: 12 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748B', fontSize: 11 }}
                        tickFormatter={(v: number) => formatShortVND(v)}
                      />
                      <Tooltip
                        cursor={{ fill: '#F1F5F9' }}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E2E8F0',
                          boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
                          fontSize: '12px',
                        }}
                        labelFormatter={(_label, payload) => {
                          const first = payload?.[0]?.payload as { fullLabel?: string } | undefined;
                          return first?.fullLabel || '';
                        }}
                        formatter={(value: unknown, name: unknown) => [
                          formatVND(Number(value) || 0),
                          name === 'income' ? 'Thu' : 'Chi',
                        ]}
                      />
                      <Bar
                        dataKey="income"
                        name="income"
                        fill="#059669"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={period === 'quarter' ? 40 : 28}
                      />
                      <Bar
                        dataKey="expense"
                        name="expense"
                        fill="#BE123C"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={period === 'quarter' ? 40 : 28}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Category breakdowns (Income & Expense) */}
              <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
                <BreakdownColumn
                  title="Cơ cấu tiền thu"
                  items={report.incomeBreakdown}
                  emptyText="Chưa có khoản thu nào trong kỳ này."
                />
                <BreakdownColumn
                  title="Cơ cấu tiền chi"
                  items={report.expenseBreakdown}
                  emptyText="Chưa có khoản chi nào trong kỳ này."
                />
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
