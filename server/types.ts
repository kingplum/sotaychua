export type TransactionType = 'income' | 'expense';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export interface AdminUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SafeAdminUser {
  id: string;
  email: string;
  displayName: string;
  authSource: 'env' | 'store';
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  color: string;
  sortOrder: number;
  isDefault: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  categoryName: string;
  title: string;
  note: string;
  txDate: string; // YYYY-MM-DD
  paymentMethod: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:mm
  remindMinutes: number;
  remindSent: boolean;
  categoryLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationSettings {
  dailyEnabled: boolean;
  dailyTime: string; // HH:mm
  expenseReminderEnabled: boolean;
  taskReminderMinutes: number;
  updatedAt: string;
}

export interface NotificationLog {
  id: string;
  title: string;
  body: string;
  type: 'task' | 'expense' | 'system' | 'test';
  relatedId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface MonthlyPoint {
  month: string; // YYYY-MM
  label: string; // T1..T12
  income: number;
  expense: number;
  balance: number;
}

export interface CategoryBreakdown {
  categoryId: string;
  categoryName: string;
  color: string;
  amount: number;
  count: number;
  percent: number;
}

export type ReportPeriod = 'month' | 'quarter' | 'year';

export interface ReportSeriesPoint {
  key: string;
  label: string;
  fullLabel: string;
  income: number;
  expense: number;
  balance: number;
  count: number;
}

export interface ReportPeriodTotals {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
}

export interface FinancialReport {
  period: ReportPeriod;
  year: number;
  month: number;
  quarter: number;
  label: string;
  prevLabel: string;
  dateFrom: string;
  dateTo: string;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  incomeCount: number;
  expenseCount: number;
  transactionCount: number;
  previous: ReportPeriodTotals;
  series: ReportSeriesPoint[];
  incomeBreakdown: CategoryBreakdown[];
  expenseBreakdown: CategoryBreakdown[];
  availableYears: number[];
}

export interface DashboardSummary {
  month: string;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  transactionCount: number;
  monthlyTrend: MonthlyPoint[];
  expenseBreakdown: CategoryBreakdown[];
  recentTransactions: Transaction[];
  upcomingTasks: TaskItem[];
  taskCounts: {
    todo: number;
    inProgress: number;
    done: number;
    overdue: number;
  };
  unreadNotifications: number;
}

export interface JsonStoreData {
  adminUser: AdminUserRecord | null;
  categories: Category[];
  transactions: Transaction[];
  tasks: TaskItem[];
  notificationSettings: NotificationSettings;
  notificationLogs: NotificationLog[];
}
