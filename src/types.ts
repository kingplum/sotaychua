export type TransactionType = 'income' | 'expense';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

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
  txDate: string;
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
  dueDate: string | null;
  dueTime: string | null;
  remindMinutes: number;
  remindSent: boolean;
  categoryLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationSettings {
  dailyEnabled: boolean;
  dailyTime: string;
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
  month: string;
  label: string;
  income: number;
  expense: number;
  balance: number;
}

export interface CategoryBreakdown {
  categoryId: string;
  categoryName: string;
  color: string;
  amount: number;
  percent: number;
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

export type AppRoute = '/' | '/admin' | '/thu-chi' | '/cong-viec' | '/thong-bao' | '/cai-dat';
