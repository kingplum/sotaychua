export function formatVND(amount: number): string {
  const abs = Math.round(Math.abs(amount));
  const formatted = new Intl.NumberFormat('vi-VN').format(abs);
  return `${amount < 0 ? '-' : ''}${formatted} đ`;
}

export function formatShortVND(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace('.0', '')} tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.0', '')} tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)} k`;
  }
  return `${sign}${abs} đ`;
}

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getCurrentMonthStr(): string {
  return getTodayStr().slice(0, 7);
}

export function formatDisplayDate(dateStr: string | null): string {
  if (!dateStr) return 'Không hạn';
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split('-');
  if (!y || !m) return monthStr;
  return `Tháng ${Number(m)}, ${y}`;
}

export function shiftMonth(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const d = new Date(Number(yStr) || new Date().getFullYear(), (Number(mStr) || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatRelativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diffMin = Math.floor((Date.now() - t) / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return formatDisplayDate(iso);
}

export const PRIORITY_LABELS = {
  high: 'Gấp',
  medium: 'Vừa',
  low: 'Nhẹ',
} as const;

export const STATUS_LABELS = {
  todo: 'Cần làm',
  in_progress: 'Đang làm',
  done: 'Hoàn thành',
} as const;

export const REMIND_OPTIONS = [
  { value: 0, label: 'Đúng giờ' },
  { value: 15, label: 'Trước 15 phút' },
  { value: 30, label: 'Trước 30 phút' },
  { value: 60, label: 'Trước 1 giờ' },
  { value: 120, label: 'Trước 2 giờ' },
  { value: 360, label: 'Trước 6 giờ' },
  { value: 1440, label: 'Trước 1 ngày' },
  { value: 2880, label: 'Trước 2 ngày' },
  { value: 4320, label: 'Trước 3 ngày' },
  { value: 10080, label: 'Trước 1 tuần' },
] as const;
