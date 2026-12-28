import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
import { createInitialSeedData, DEFAULT_CATEGORIES } from './seed.ts';
import type {
  AdminUserRecord,
  Category,
  CategoryBreakdown,
  DashboardSummary,
  FinancialReport,
  JsonStoreData,
  MonthlyPoint,
  NotificationLog,
  NotificationSettings,
  ReportPeriod,
  ReportSeriesPoint,
  TaskItem,
  TaskPriority,
  TaskStatus,
  Transaction,
  TransactionType,
} from './types.ts';

export interface ReportQuery {
  period: ReportPeriod;
  year: number;
  month: number; // 1-12
  quarter: number; // 1-4
}

export interface TransactionFilters {
  type?: TransactionType;
  categoryId?: string;
  month?: string; // YYYY-MM
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
  search?: string;
}

export interface TaskFilters {
  status?: TaskStatus | 'overdue' | 'today';
  priority?: TaskPriority;
  search?: string;
}

export interface StorageAdapter {
  readonly mode: 'mysql' | 'json';
  getAdminUser(): Promise<AdminUserRecord | null>;
  createAdminUserOnce(email: string, passwordHash: string, displayName: string): Promise<AdminUserRecord | null>;
  updateAdminPassword(email: string, passwordHash: string): Promise<void>;
  listCategories(type?: TransactionType): Promise<Category[]>;
  createCategory(input: { name: string; type: TransactionType; color: string }): Promise<Category>;
  deleteCategory(id: string): Promise<boolean>;
  listTransactions(filters: TransactionFilters): Promise<Transaction[]>;
  createTransaction(input: Omit<Transaction, 'id' | 'categoryName' | 'createdAt' | 'updatedAt'>): Promise<Transaction>;
  updateTransaction(
    id: string,
    input: Partial<Omit<Transaction, 'id' | 'categoryName' | 'createdAt' | 'updatedAt'>>
  ): Promise<Transaction | null>;
  deleteTransaction(id: string): Promise<boolean>;
  listTasks(filters: TaskFilters): Promise<TaskItem[]>;
  createTask(input: Omit<TaskItem, 'id' | 'remindSent' | 'createdAt' | 'updatedAt'>): Promise<TaskItem>;
  updateTask(id: string, input: Partial<Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt'>>): Promise<TaskItem | null>;
  deleteTask(id: string): Promise<boolean>;
  getNotificationSettings(): Promise<NotificationSettings>;
  updateNotificationSettings(input: Partial<Omit<NotificationSettings, 'updatedAt'>>): Promise<NotificationSettings>;
  listNotificationLogs(limit?: number): Promise<NotificationLog[]>;
  addNotificationLog(input: Omit<NotificationLog, 'id' | 'isRead' | 'createdAt'>): Promise<NotificationLog>;
  markNotificationRead(id: string): Promise<boolean>;
  markAllNotificationsRead(): Promise<void>;
  getDashboardSummary(month: string): Promise<DashboardSummary>;
  getFinancialReport(query: ReportQuery): Promise<FinancialReport>;
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrentMonthStr(): string {
  return getTodayStr().slice(0, 7);
}

function getLastSixMonths(anchorMonth: string): Array<{ month: string; label: string }> {
  const [yStr, mStr] = anchorMonth.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || new Date().getMonth() + 1) - 1;
  const result: Array<{ month: string; label: string }> = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(y, m - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    result.push({ month: key, label: `T${d.getMonth() + 1}` });
  }
  return result;
}

function buildDashboardSummary(
  monthInput: string,
  allTransactions: Transaction[],
  categories: Category[],
  allTasks: TaskItem[],
  unreadNotifications: number
): DashboardSummary {
  const month = /^\d{4}-\d{2}$/.test(monthInput) ? monthInput : getCurrentMonthStr();
  const monthTx = allTransactions.filter((tx) => tx.txDate.startsWith(month));

  let totalIncome = 0;
  let totalExpense = 0;
  const expenseMap = new Map<string, { categoryId: string; categoryName: string; color: string; amount: number; count: number }>();
  const categoryColorMap = new Map<string, string>();
  for (const cat of categories) {
    categoryColorMap.set(cat.id, cat.color);
  }

  for (const tx of monthTx) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
    } else {
      totalExpense += tx.amount;
      const existing = expenseMap.get(tx.categoryId);
      if (existing) {
        existing.amount += tx.amount;
        existing.count += 1;
      } else {
        expenseMap.set(tx.categoryId, {
          categoryId: tx.categoryId,
          categoryName: tx.categoryName,
          color: categoryColorMap.get(tx.categoryId) || '#475569',
          amount: tx.amount,
          count: 1,
        });
      }
    }
  }

  const expenseBreakdown: CategoryBreakdown[] = Array.from(expenseMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((item) => ({
      ...item,
      percent: totalExpense > 0 ? Math.round((item.amount / totalExpense) * 100) : 0,
    }));

  const months = getLastSixMonths(month);
  const monthlyTrend: MonthlyPoint[] = months.map(({ month: mKey, label }) => {
    let inc = 0;
    let exp = 0;
    for (const tx of allTransactions) {
      if (tx.txDate.startsWith(mKey)) {
        if (tx.type === 'income') inc += tx.amount;
        else exp += tx.amount;
      }
    }
    return { month: mKey, label, income: inc, expense: exp, balance: inc - exp };
  });

  const sortedRecent = [...monthTx]
    .sort((a, b) => b.txDate.localeCompare(a.txDate) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const today = getTodayStr();
  let todo = 0;
  let inProgress = 0;
  let done = 0;
  let overdue = 0;
  for (const task of allTasks) {
    if (task.status === 'todo') todo += 1;
    else if (task.status === 'in_progress') inProgress += 1;
    else done += 1;
    if (task.status !== 'done' && task.dueDate && task.dueDate < today) {
      overdue += 1;
    }
  }

  const upcomingTasks = [...allTasks]
    .filter((t) => t.status !== 'done')
    .sort((a, b) => {
      const aDue = `${a.dueDate || '9999-12-31'} ${a.dueTime || '23:59'}`;
      const bDue = `${b.dueDate || '9999-12-31'} ${b.dueTime || '23:59'}`;
      return aDue.localeCompare(bDue);
    })
    .slice(0, 5);

  return {
    month,
    totalIncome,
    totalExpense,
    netBalance: totalIncome - totalExpense,
    transactionCount: monthTx.length,
    monthlyTrend,
    expenseBreakdown,
    recentTransactions: sortedRecent,
    upcomingTasks,
    taskCounts: { todo, inProgress, done, overdue },
    unreadNotifications,
  };
}

export function getReportDateRange(query: ReportQuery): {
  dateFrom: string;
  dateTo: string;
  prevFrom: string;
  prevTo: string;
  label: string;
  prevLabel: string;
} {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();

  if (query.period === 'year') {
    const y = query.year;
    return {
      dateFrom: `${y}-01-01`,
      dateTo: `${y}-12-31`,
      prevFrom: `${y - 1}-01-01`,
      prevTo: `${y - 1}-12-31`,
      label: `Năm ${y}`,
      prevLabel: `năm ${y - 1}`,
    };
  }

  if (query.period === 'quarter') {
    const y = query.year;
    const q = Math.min(4, Math.max(1, query.quarter));
    const startM = (q - 1) * 3 + 1;
    const endM = startM + 2;
    const prevQ = q === 1 ? 4 : q - 1;
    const prevY = q === 1 ? y - 1 : y;
    const prevStartM = (prevQ - 1) * 3 + 1;
    const prevEndM = prevStartM + 2;
    return {
      dateFrom: `${y}-${pad2(startM)}-01`,
      dateTo: `${y}-${pad2(endM)}-${pad2(daysInMonth(y, endM))}`,
      prevFrom: `${prevY}-${pad2(prevStartM)}-01`,
      prevTo: `${prevY}-${pad2(prevEndM)}-${pad2(daysInMonth(prevY, prevEndM))}`,
      label: `Quý ${q}, ${y}`,
      prevLabel: `quý ${prevQ}/${prevY}`,
    };
  }

  const y = query.year;
  const m = Math.min(12, Math.max(1, query.month));
  const prevM = m === 1 ? 12 : m - 1;
  const prevY = m === 1 ? y - 1 : y;
  return {
    dateFrom: `${y}-${pad2(m)}-01`,
    dateTo: `${y}-${pad2(m)}-${pad2(daysInMonth(y, m))}`,
    prevFrom: `${prevY}-${pad2(prevM)}-01`,
    prevTo: `${prevY}-${pad2(prevM)}-${pad2(daysInMonth(prevY, prevM))}`,
    label: `Tháng ${m}, ${y}`,
    prevLabel: `tháng ${prevM}/${prevY}`,
  };
}

function buildCategoryBreakdown(
  txs: Transaction[],
  type: TransactionType,
  categoryColorMap: Map<string, string>
): { items: CategoryBreakdown[]; total: number; count: number } {
  let total = 0;
  let count = 0;
  const map = new Map<string, { categoryId: string; categoryName: string; color: string; amount: number; count: number }>();
  const fallbackColor = type === 'income' ? '#059669' : '#BE123C';

  for (const tx of txs) {
    if (tx.type !== type) continue;
    total += tx.amount;
    count += 1;
    const existing = map.get(tx.categoryId);
    if (existing) {
      existing.amount += tx.amount;
      existing.count += 1;
    } else {
      map.set(tx.categoryId, {
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        color: categoryColorMap.get(tx.categoryId) || fallbackColor,
        amount: tx.amount,
        count: 1,
      });
    }
  }

  const items: CategoryBreakdown[] = Array.from(map.values())
    .sort((a, b) => b.amount - a.amount)
    .map((entry) => ({
      ...entry,
      percent: total > 0 ? Math.round((entry.amount / total) * 100) : 0,
    }));

  return { items, total, count };
}

function buildFinancialReport(
  query: ReportQuery,
  allTransactions: Transaction[],
  categories: Category[]
): FinancialReport {
  const safeYear = Math.min(2100, Math.max(2000, Math.floor(query.year) || new Date().getFullYear()));
  const safeMonth = Math.min(12, Math.max(1, Math.floor(query.month) || new Date().getMonth() + 1));
  const safeQuarter = Math.min(4, Math.max(1, Math.floor(query.quarter) || Math.ceil(safeMonth / 3)));
  const normalizedQuery: ReportQuery = {
    period: query.period,
    year: safeYear,
    month: safeMonth,
    quarter: safeQuarter,
  };

  const { dateFrom, dateTo, prevFrom, prevTo, label, prevLabel } = getReportDateRange(normalizedQuery);
  const categoryColorMap = new Map<string, string>();
  for (const cat of categories) {
    categoryColorMap.set(cat.id, cat.color);
  }

  const periodTx = allTransactions.filter((tx) => tx.txDate >= dateFrom && tx.txDate <= dateTo);
  const prevTx = allTransactions.filter((tx) => tx.txDate >= prevFrom && tx.txDate <= prevTo);

  const incomeData = buildCategoryBreakdown(periodTx, 'income', categoryColorMap);
  const expenseData = buildCategoryBreakdown(periodTx, 'expense', categoryColorMap);

  let prevIncome = 0;
  let prevExpense = 0;
  for (const tx of prevTx) {
    if (tx.type === 'income') prevIncome += tx.amount;
    else prevExpense += tx.amount;
  }

  const series: ReportSeriesPoint[] = [];
  const pad2 = (n: number) => String(n).padStart(2, '0');

  if (normalizedQuery.period === 'year') {
    for (let m = 1; m <= 12; m += 1) {
      const prefix = `${safeYear}-${pad2(m)}`;
      let inc = 0;
      let exp = 0;
      let cnt = 0;
      for (const tx of periodTx) {
        if (tx.txDate.startsWith(prefix)) {
          cnt += 1;
          if (tx.type === 'income') inc += tx.amount;
          else exp += tx.amount;
        }
      }
      series.push({
        key: prefix,
        label: `T${m}`,
        fullLabel: `Tháng ${m}/${safeYear}`,
        income: inc,
        expense: exp,
        balance: inc - exp,
        count: cnt,
      });
    }
  } else if (normalizedQuery.period === 'quarter') {
    const startM = (safeQuarter - 1) * 3 + 1;
    for (let m = startM; m < startM + 3; m += 1) {
      const prefix = `${safeYear}-${pad2(m)}`;
      let inc = 0;
      let exp = 0;
      let cnt = 0;
      for (const tx of periodTx) {
        if (tx.txDate.startsWith(prefix)) {
          cnt += 1;
          if (tx.type === 'income') inc += tx.amount;
          else exp += tx.amount;
        }
      }
      series.push({
        key: prefix,
        label: `Tháng ${m}`,
        fullLabel: `Tháng ${m}/${safeYear}`,
        income: inc,
        expense: exp,
        balance: inc - exp,
        count: cnt,
      });
    }
  } else {
    const lastDay = new Date(safeYear, safeMonth, 0).getDate();
    const weekDefs = [
      { idx: 1, start: 1, end: 7 },
      { idx: 2, start: 8, end: 14 },
      { idx: 3, start: 15, end: 21 },
      { idx: 4, start: 22, end: 28 },
    ];
    if (lastDay > 28) {
      weekDefs.push({ idx: 5, start: 29, end: lastDay });
    }
    for (const w of weekDefs) {
      let inc = 0;
      let exp = 0;
      let cnt = 0;
      for (const tx of periodTx) {
        const day = Number(tx.txDate.slice(8, 10));
        if (day >= w.start && day <= w.end) {
          cnt += 1;
          if (tx.type === 'income') inc += tx.amount;
          else exp += tx.amount;
        }
      }
      series.push({
        key: `W${w.idx}`,
        label: `Tuần ${w.idx}`,
        fullLabel: `Tuần ${w.idx} (${pad2(w.start)}–${pad2(w.end)}/${pad2(safeMonth)})`,
        income: inc,
        expense: exp,
        balance: inc - exp,
        count: cnt,
      });
    }
  }

  const yearSet = new Set<number>([new Date().getFullYear(), safeYear]);
  for (const tx of allTransactions) {
    const yNum = Number(tx.txDate.slice(0, 4));
    if (yNum >= 2000 && yNum <= 2100) yearSet.add(yNum);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  return {
    period: normalizedQuery.period,
    year: safeYear,
    month: safeMonth,
    quarter: safeQuarter,
    label,
    prevLabel,
    dateFrom,
    dateTo,
    totalIncome: incomeData.total,
    totalExpense: expenseData.total,
    netBalance: incomeData.total - expenseData.total,
    incomeCount: incomeData.count,
    expenseCount: expenseData.count,
    transactionCount: periodTx.length,
    previous: {
      totalIncome: prevIncome,
      totalExpense: prevExpense,
      netBalance: prevIncome - prevExpense,
    },
    series,
    incomeBreakdown: incomeData.items,
    expenseBreakdown: expenseData.items,
    availableYears,
  };
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function filterTransactionsInMemory(items: Transaction[], filters: TransactionFilters): Transaction[] {
  const query = filters.search?.trim().toLowerCase() || '';
  return items
    .filter((tx) => {
      if (filters.type && tx.type !== filters.type) return false;
      if (filters.categoryId && tx.categoryId !== filters.categoryId) return false;
      if (filters.month && !tx.txDate.startsWith(filters.month)) return false;
      if (filters.dateFrom && tx.txDate < filters.dateFrom) return false;
      if (filters.dateTo && tx.txDate > filters.dateTo) return false;
      if (query) {
        const hay = `${tx.title} ${tx.categoryName} ${tx.note} ${tx.paymentMethod}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => b.txDate.localeCompare(a.txDate) || b.createdAt.localeCompare(a.createdAt));
}

function filterTasksInMemory(items: TaskItem[], filters: TaskFilters): TaskItem[] {
  const today = getTodayStr();
  const query = filters.search?.trim().toLowerCase() || '';
  return items
    .filter((task) => {
      if (filters.status === 'overdue') {
        if (task.status === 'done' || !task.dueDate || task.dueDate >= today) return false;
      } else if (filters.status === 'today') {
        if (task.dueDate !== today) return false;
      } else if (filters.status && task.status !== filters.status) {
        return false;
      }
      if (filters.priority && task.priority !== filters.priority) return false;
      if (query) {
        const hay = `${task.title} ${task.description} ${task.categoryLabel}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (a.status !== 'done' && b.status === 'done') return -1;
      const aDue = `${a.dueDate || '9999-12-31'} ${a.dueTime || '23:59'}`;
      const bDue = `${b.dueDate || '9999-12-31'} ${b.dueTime || '23:59'}`;
      return aDue.localeCompare(bDue);
    });
}

// ---------- Temporary JSON File Storage Adapter ----------
class JsonStorageAdapter implements StorageAdapter {
  public readonly mode = 'json' as const;
  private readonly filePath: string;
  private data: JsonStoreData;

  constructor(relativeOrAbsolutePath: string) {
    const baseDir = process.cwd();
    const resolved = path.resolve(baseDir, relativeOrAbsolutePath);
    if (!resolved.startsWith(baseDir + path.sep) && resolved !== path.join(baseDir, 'store.json')) {
      this.filePath = path.join(baseDir, 'data', 'store.json');
    } else {
      this.filePath = resolved;
    }
    this.data = this.loadOrSeed();
  }

  private loadOrSeed(): JsonStoreData {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<JsonStoreData>;
        return {
          adminUser: parsed.adminUser ?? null,
          categories: Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories
            : DEFAULT_CATEGORIES,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          notificationSettings: parsed.notificationSettings ?? {
            dailyEnabled: true,
            dailyTime: '20:30',
            expenseReminderEnabled: true,
            taskReminderMinutes: 30,
            updatedAt: new Date().toISOString(),
          },
          notificationLogs: Array.isArray(parsed.notificationLogs) ? parsed.notificationLogs : [],
        };
      }
    } catch (err) {
      console.error('Could not read temporary JSON store, creating fresh seed:', err);
    }
    const seeded = createInitialSeedData();
    this.persist(seeded);
    return seeded;
  }

  private persist(next: JsonStoreData = this.data): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  async getAdminUser(): Promise<AdminUserRecord | null> {
    return this.data.adminUser;
  }

  async createAdminUserOnce(email: string, passwordHash: string, displayName: string): Promise<AdminUserRecord | null> {
    if (this.data.adminUser) return null;
    const now = new Date().toISOString();
    const user: AdminUserRecord = {
      id: makeId('adm'),
      email: email.trim().toLowerCase(),
      passwordHash,
      displayName: displayName.trim() || 'Quản trị viên',
      createdAt: now,
      updatedAt: now,
    };
    this.data.adminUser = user;
    this.persist();
    return user;
  }

  async updateAdminPassword(email: string, passwordHash: string): Promise<void> {
    const now = new Date().toISOString();
    if (this.data.adminUser) {
      this.data.adminUser.passwordHash = passwordHash;
      this.data.adminUser.updatedAt = now;
    } else {
      this.data.adminUser = {
        id: makeId('adm'),
        email: email.trim().toLowerCase(),
        passwordHash,
        displayName: 'Quản trị viên',
        createdAt: now,
        updatedAt: now,
      };
    }
    this.persist();
  }

  async listCategories(type?: TransactionType): Promise<Category[]> {
    const items = type ? this.data.categories.filter((c) => c.type === type) : this.data.categories;
    return [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'));
  }

  async createCategory(input: { name: string; type: TransactionType; color: string }): Promise<Category> {
    const maxSort = this.data.categories.reduce((acc, c) => Math.max(acc, c.sortOrder), 0);
    const created: Category = {
      id: makeId('cat'),
      name: input.name.trim(),
      type: input.type,
      color: input.color,
      sortOrder: maxSort + 1,
      isDefault: false,
    };
    this.data.categories.push(created);
    this.persist();
    return created;
  }

  async deleteCategory(id: string): Promise<boolean> {
    const idx = this.data.categories.findIndex((c) => c.id === id && !c.isDefault);
    if (idx === -1) return false;
    this.data.categories.splice(idx, 1);
    this.persist();
    return true;
  }

  async listTransactions(filters: TransactionFilters): Promise<Transaction[]> {
    return filterTransactionsInMemory(this.data.transactions, filters);
  }

  async createTransaction(
    input: Omit<Transaction, 'id' | 'categoryName' | 'createdAt' | 'updatedAt'>
  ): Promise<Transaction> {
    const cat = this.data.categories.find((c) => c.id === input.categoryId);
    const now = new Date().toISOString();
    const record: Transaction = {
      id: makeId('tx'),
      type: input.type,
      amount: Math.round(input.amount),
      categoryId: cat ? cat.id : input.categoryId,
      categoryName: cat ? cat.name : input.type === 'income' ? 'Thu khác' : 'Chi khác',
      title: input.title.trim(),
      note: input.note.trim(),
      txDate: input.txDate,
      paymentMethod: (input.paymentMethod || '').trim(),
      createdAt: now,
      updatedAt: now,
    };
    this.data.transactions.unshift(record);
    this.persist();
    return record;
  }

  async updateTransaction(
    id: string,
    input: Partial<Omit<Transaction, 'id' | 'categoryName' | 'createdAt' | 'updatedAt'>>
  ): Promise<Transaction | null> {
    const idx = this.data.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const current = this.data.transactions[idx];
    const nextCategoryId = input.categoryId ?? current.categoryId;
    const cat = this.data.categories.find((c) => c.id === nextCategoryId);
    const updated: Transaction = {
      ...current,
      type: input.type ?? current.type,
      amount: input.amount !== undefined ? Math.round(input.amount) : current.amount,
      categoryId: nextCategoryId,
      categoryName: cat ? cat.name : current.categoryName,
      title: input.title !== undefined ? input.title.trim() : current.title,
      note: input.note !== undefined ? input.note.trim() : current.note,
      txDate: input.txDate ?? current.txDate,
      paymentMethod: input.paymentMethod !== undefined ? input.paymentMethod.trim() : current.paymentMethod,
      updatedAt: new Date().toISOString(),
    };
    this.data.transactions[idx] = updated;
    this.persist();
    return updated;
  }

  async deleteTransaction(id: string): Promise<boolean> {
    const idx = this.data.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.data.transactions.splice(idx, 1);
    this.persist();
    return true;
  }

  async listTasks(filters: TaskFilters): Promise<TaskItem[]> {
    return filterTasksInMemory(this.data.tasks, filters);
  }

  async createTask(input: Omit<TaskItem, 'id' | 'remindSent' | 'createdAt' | 'updatedAt'>): Promise<TaskItem> {
    const now = new Date().toISOString();
    const record: TaskItem = {
      id: makeId('task'),
      title: input.title.trim(),
      description: input.description.trim(),
      priority: input.priority,
      status: input.status,
      dueDate: input.dueDate,
      dueTime: input.dueTime,
      remindMinutes: input.remindMinutes,
      remindSent: false,
      categoryLabel: input.categoryLabel.trim() || 'Công việc',
      createdAt: now,
      updatedAt: now,
    };
    this.data.tasks.unshift(record);
    this.persist();
    return record;
  }

  async updateTask(
    id: string,
    input: Partial<Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<TaskItem | null> {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const current = this.data.tasks[idx];
    const scheduleChanged =
      (input.dueDate !== undefined && input.dueDate !== current.dueDate) ||
      (input.dueTime !== undefined && input.dueTime !== current.dueTime) ||
      (input.remindMinutes !== undefined && input.remindMinutes !== current.remindMinutes);
    const updated: TaskItem = {
      ...current,
      ...input,
      title: input.title !== undefined ? input.title.trim() : current.title,
      description: input.description !== undefined ? input.description.trim() : current.description,
      categoryLabel: input.categoryLabel !== undefined ? input.categoryLabel.trim() : current.categoryLabel,
      remindSent: input.remindSent !== undefined ? input.remindSent : scheduleChanged ? false : current.remindSent,
      updatedAt: new Date().toISOString(),
    };
    this.data.tasks[idx] = updated;
    this.persist();
    return updated;
  }

  async deleteTask(id: string): Promise<boolean> {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.data.tasks.splice(idx, 1);
    this.persist();
    return true;
  }

  async getNotificationSettings(): Promise<NotificationSettings> {
    return this.data.notificationSettings;
  }

  async updateNotificationSettings(
    input: Partial<Omit<NotificationSettings, 'updatedAt'>>
  ): Promise<NotificationSettings> {
    this.data.notificationSettings = {
      ...this.data.notificationSettings,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.data.notificationSettings;
  }

  async listNotificationLogs(limit = 30): Promise<NotificationLog[]> {
    return [...this.data.notificationLogs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async addNotificationLog(input: Omit<NotificationLog, 'id' | 'isRead' | 'createdAt'>): Promise<NotificationLog> {
    const log: NotificationLog = {
      id: makeId('ntf'),
      title: input.title.trim(),
      body: input.body.trim(),
      type: input.type,
      relatedId: input.relatedId,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.data.notificationLogs.unshift(log);
    if (this.data.notificationLogs.length > 100) {
      this.data.notificationLogs = this.data.notificationLogs.slice(0, 100);
    }
    this.persist();
    return log;
  }

  async markNotificationRead(id: string): Promise<boolean> {
    const found = this.data.notificationLogs.find((n) => n.id === id);
    if (!found) return false;
    found.isRead = true;
    this.persist();
    return true;
  }

  async markAllNotificationsRead(): Promise<void> {
    for (const item of this.data.notificationLogs) {
      item.isRead = true;
    }
    this.persist();
  }

  async getDashboardSummary(month: string): Promise<DashboardSummary> {
    const unread = this.data.notificationLogs.filter((n) => !n.isRead).length;
    return buildDashboardSummary(month, this.data.transactions, this.data.categories, this.data.tasks, unread);
  }

  async getFinancialReport(query: ReportQuery): Promise<FinancialReport> {
    return buildFinancialReport(query, this.data.transactions, this.data.categories);
  }
}

// ---------- CloudPanel MySQL / MariaDB Storage Adapter ----------
class MysqlStorageAdapter implements StorageAdapter {
  public readonly mode = 'mysql' as const;
  private readonly pool: Pool;
  private schemaPromise: Promise<void> | null = null;

  constructor() {
    const rawHost = (process.env.DB_HOST || '').trim();
    const host = rawHost.toLowerCase() === 'localhost' ? '127.0.0.1' : rawHost;
    this.pool = mysql.createPool({
      host,
      port: Number(process.env.DB_PORT || 3306),
      user: (process.env.DB_USER || '').trim(),
      password: process.env.DB_PASSWORD ?? '',
      database: (process.env.DB_NAME || '').trim(),
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 8000,
      charset: 'utf8mb4',
      dateStrings: true,
    });
  }

  private async ensureSchema(): Promise<void> {
    if (!this.schemaPromise) {
      this.schemaPromise = this.initSchema().catch((err) => {
        this.schemaPromise = null;
        throw err;
      });
    }
    return this.schemaPromise;
  }

  private async initSchema(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS admin_users (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        email VARCHAR(191) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        display_name VARCHAR(120) NOT NULL DEFAULT 'Quản lý',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        type ENUM('income', 'expense') NOT NULL,
        color VARCHAR(20) NOT NULL DEFAULT '#0F172A',
        sort_order INT NOT NULL DEFAULT 0,
        is_default TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        type ENUM('income', 'expense') NOT NULL,
        amount BIGINT NOT NULL,
        category_id VARCHAR(64) NOT NULL,
        category_name VARCHAR(100) NOT NULL,
        title VARCHAR(180) NOT NULL,
        note TEXT,
        tx_date DATE NOT NULL,
        payment_method VARCHAR(60) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_transactions_date (tx_date),
        INDEX idx_transactions_type (type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        priority ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
        status ENUM('todo', 'in_progress', 'done') NOT NULL DEFAULT 'todo',
        due_date DATE NULL,
        due_time VARCHAR(10) NULL,
        remind_minutes INT NOT NULL DEFAULT 30,
        remind_sent TINYINT(1) NOT NULL DEFAULT 0,
        category_label VARCHAR(80) NOT NULL DEFAULT 'Công việc',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_tasks_status (status),
        INDEX idx_tasks_due (due_date, due_time)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS notification_settings (
        id TINYINT NOT NULL PRIMARY KEY,
        daily_enabled TINYINT(1) NOT NULL DEFAULT 1,
        daily_time VARCHAR(10) NOT NULL DEFAULT '20:00',
        expense_reminder_enabled TINYINT(1) NOT NULL DEFAULT 1,
        task_reminder_minutes INT NOT NULL DEFAULT 30,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS notification_logs (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        body TEXT NOT NULL,
        type VARCHAR(40) NOT NULL DEFAULT 'reminder',
        related_id VARCHAR(64) NULL,
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_notification_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    for (const cat of DEFAULT_CATEGORIES) {
      await this.pool.execute(
        'INSERT IGNORE INTO categories (id, name, type, color, sort_order, is_default) VALUES (?, ?, ?, ?, ?, ?)',
        [cat.id, cat.name, cat.type, cat.color, cat.sortOrder, cat.isDefault ? 1 : 0]
      );
    }
    await this.pool.execute(
      `INSERT IGNORE INTO notification_settings (id, daily_enabled, daily_time, expense_reminder_enabled, task_reminder_minutes)
       VALUES (1, 1, '20:00', 1, 30)`
    );
  }

  private mapTx(row: RowDataPacket): Transaction {
    return {
      id: String(row.id),
      type: row.type === 'income' ? 'income' : 'expense',
      amount: Number(row.amount),
      categoryId: String(row.category_id),
      categoryName: String(row.category_name),
      title: String(row.title),
      note: String(row.note || ''),
      txDate: String(row.tx_date).slice(0, 10),
      paymentMethod: String(row.payment_method || 'Chuyển khoản'),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapTask(row: RowDataPacket): TaskItem {
    return {
      id: String(row.id),
      title: String(row.title),
      description: String(row.description || ''),
      priority: (row.priority as TaskPriority) || 'medium',
      status: (row.status as TaskStatus) || 'todo',
      dueDate: row.due_date ? String(row.due_date).slice(0, 10) : null,
      dueTime: row.due_time ? String(row.due_time) : null,
      remindMinutes: Number(row.remind_minutes ?? 30),
      remindSent: Boolean(row.remind_sent),
      categoryLabel: String(row.category_label || 'Công việc'),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async getAdminUser(): Promise<AdminUserRecord | null> {
    await this.ensureSchema();
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM admin_users LIMIT 1');
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: String(r.id),
      email: String(r.email),
      passwordHash: String(r.password_hash),
      displayName: String(r.display_name || 'Quản trị viên'),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  async createAdminUserOnce(email: string, passwordHash: string, displayName: string): Promise<AdminUserRecord | null> {
    await this.ensureSchema();
    const existing = await this.getAdminUser();
    if (existing) return null;
    const id = makeId('adm');
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim() || 'Quản trị viên';
    await this.pool.execute(
      'INSERT INTO admin_users (id, email, password_hash, display_name) VALUES (?, ?, ?, ?)',
      [id, cleanEmail, passwordHash, cleanName]
    );
    return this.getAdminUser();
  }

  async updateAdminPassword(email: string, passwordHash: string): Promise<void> {
    await this.ensureSchema();
    const existing = await this.getAdminUser();
    if (existing) {
      await this.pool.execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [passwordHash, existing.id]);
    } else {
      await this.pool.execute(
        'INSERT INTO admin_users (id, email, password_hash, display_name) VALUES (?, ?, ?, ?)',
        [makeId('adm'), email.trim().toLowerCase(), passwordHash, 'Quản trị viên']
      );
    }
  }

  async listCategories(type?: TransactionType): Promise<Category[]> {
    await this.ensureSchema();
    const [rows] = type
      ? await this.pool.execute<RowDataPacket[]>(
          'SELECT * FROM categories WHERE type = ? ORDER BY sort_order ASC, name ASC',
          [type]
        )
      : await this.pool.execute<RowDataPacket[]>('SELECT * FROM categories ORDER BY sort_order ASC, name ASC');
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: r.type === 'income' ? 'income' : 'expense',
      color: String(r.color),
      sortOrder: Number(r.sort_order),
      isDefault: Boolean(r.is_default),
    }));
  }

  async createCategory(input: { name: string; type: TransactionType; color: string }): Promise<Category> {
    await this.ensureSchema();
    const id = makeId('cat');
    const [maxRows] = await this.pool.execute<RowDataPacket[]>('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM categories');
    const sortOrder = Number(maxRows[0]?.max_sort || 0) + 1;
    await this.pool.execute(
      'INSERT INTO categories (id, name, type, color, sort_order, is_default) VALUES (?, ?, ?, ?, ?, 0)',
      [id, input.name.trim(), input.type, input.color, sortOrder]
    );
    return { id, name: input.name.trim(), type: input.type, color: input.color, sortOrder, isDefault: false };
  }

  async deleteCategory(id: string): Promise<boolean> {
    await this.ensureSchema();
    const [result] = await this.pool.execute('DELETE FROM categories WHERE id = ? AND is_default = 0', [id]);
    return (result as { affectedRows?: number }).affectedRows === 1;
  }

  async listTransactions(filters: TransactionFilters): Promise<Transaction[]> {
    await this.ensureSchema();
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (filters.type) {
      clauses.push('type = ?');
      params.push(filters.type);
    }
    if (filters.categoryId) {
      clauses.push('category_id = ?');
      params.push(filters.categoryId);
    }
    if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
      clauses.push("DATE_FORMAT(tx_date, '%Y-%m') = ?");
      params.push(filters.month);
    }
    if (filters.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom)) {
      clauses.push('tx_date >= ?');
      params.push(filters.dateFrom);
    }
    if (filters.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
      clauses.push('tx_date <= ?');
      params.push(filters.dateTo);
    }
    if (filters.search?.trim()) {
      const like = `%${filters.search.trim()}%`;
      clauses.push('(title LIKE ? OR category_name LIKE ? OR note LIKE ? OR payment_method LIKE ?)');
      params.push(like, like, like, like);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT * FROM transactions ${where} ORDER BY tx_date DESC, created_at DESC`,
      params
    );
    return rows.map((r) => this.mapTx(r));
  }

  async createTransaction(
    input: Omit<Transaction, 'id' | 'categoryName' | 'createdAt' | 'updatedAt'>
  ): Promise<Transaction> {
    await this.ensureSchema();
    const [catRows] = await this.pool.execute<RowDataPacket[]>('SELECT name FROM categories WHERE id = ? LIMIT 1', [
      input.categoryId,
    ]);
    const categoryName = catRows[0] ? String(catRows[0].name) : input.type === 'income' ? 'Thu khác' : 'Chi khác';
    const id = makeId('tx');
    await this.pool.execute(
      `INSERT INTO transactions (id, type, amount, category_id, category_name, title, note, tx_date, payment_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.type,
        Math.round(input.amount),
        input.categoryId,
        categoryName,
        input.title.trim(),
        input.note.trim(),
        input.txDate,
        input.paymentMethod.trim() || 'Chuyển khoản',
      ]
    );
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM transactions WHERE id = ?', [id]);
    return this.mapTx(rows[0]);
  }

  async updateTransaction(
    id: string,
    input: Partial<Omit<Transaction, 'id' | 'categoryName' | 'createdAt' | 'updatedAt'>>
  ): Promise<Transaction | null> {
    await this.ensureSchema();
    const [existingRows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM transactions WHERE id = ?', [id]);
    if (existingRows.length === 0) return null;
    const current = this.mapTx(existingRows[0]);
    const categoryId = input.categoryId ?? current.categoryId;
    let categoryName = current.categoryName;
    if (input.categoryId && input.categoryId !== current.categoryId) {
      const [catRows] = await this.pool.execute<RowDataPacket[]>('SELECT name FROM categories WHERE id = ? LIMIT 1', [
        categoryId,
      ]);
      if (catRows[0]) categoryName = String(catRows[0].name);
    }
    await this.pool.execute(
      `UPDATE transactions
       SET type = ?, amount = ?, category_id = ?, category_name = ?, title = ?, note = ?, tx_date = ?, payment_method = ?
       WHERE id = ?`,
      [
        input.type ?? current.type,
        input.amount !== undefined ? Math.round(input.amount) : current.amount,
        categoryId,
        categoryName,
        input.title !== undefined ? input.title.trim() : current.title,
        input.note !== undefined ? input.note.trim() : current.note,
        input.txDate ?? current.txDate,
        input.paymentMethod !== undefined ? input.paymentMethod.trim() : current.paymentMethod,
        id,
      ]
    );
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM transactions WHERE id = ?', [id]);
    return this.mapTx(rows[0]);
  }

  async deleteTransaction(id: string): Promise<boolean> {
    await this.ensureSchema();
    const [result] = await this.pool.execute('DELETE FROM transactions WHERE id = ?', [id]);
    return (result as { affectedRows?: number }).affectedRows === 1;
  }

  async listTasks(filters: TaskFilters): Promise<TaskItem[]> {
    await this.ensureSchema();
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM tasks ORDER BY created_at DESC');
    return filterTasksInMemory(rows.map((r) => this.mapTask(r)), filters);
  }

  async createTask(input: Omit<TaskItem, 'id' | 'remindSent' | 'createdAt' | 'updatedAt'>): Promise<TaskItem> {
    await this.ensureSchema();
    const id = makeId('task');
    await this.pool.execute(
      `INSERT INTO tasks (id, title, description, priority, status, due_date, due_time, remind_minutes, remind_sent, category_label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        id,
        input.title.trim(),
        input.description.trim(),
        input.priority,
        input.status,
        input.dueDate,
        input.dueTime,
        input.remindMinutes,
        input.categoryLabel.trim() || 'Công việc',
      ]
    );
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM tasks WHERE id = ?', [id]);
    return this.mapTask(rows[0]);
  }

  async updateTask(
    id: string,
    input: Partial<Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<TaskItem | null> {
    await this.ensureSchema();
    const [existingRows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM tasks WHERE id = ?', [id]);
    if (existingRows.length === 0) return null;
    const current = this.mapTask(existingRows[0]);
    const scheduleChanged =
      (input.dueDate !== undefined && input.dueDate !== current.dueDate) ||
      (input.dueTime !== undefined && input.dueTime !== current.dueTime) ||
      (input.remindMinutes !== undefined && input.remindMinutes !== current.remindMinutes);
    const nextRemindSent =
      input.remindSent !== undefined ? input.remindSent : scheduleChanged ? false : current.remindSent;

    await this.pool.execute(
      `UPDATE tasks
       SET title = ?, description = ?, priority = ?, status = ?, due_date = ?, due_time = ?, remind_minutes = ?, remind_sent = ?, category_label = ?
       WHERE id = ?`,
      [
        input.title !== undefined ? input.title.trim() : current.title,
        input.description !== undefined ? input.description.trim() : current.description,
        input.priority ?? current.priority,
        input.status ?? current.status,
        input.dueDate !== undefined ? input.dueDate : current.dueDate,
        input.dueTime !== undefined ? input.dueTime : current.dueTime,
        input.remindMinutes ?? current.remindMinutes,
        nextRemindSent ? 1 : 0,
        input.categoryLabel !== undefined ? input.categoryLabel.trim() : current.categoryLabel,
        id,
      ]
    );
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM tasks WHERE id = ?', [id]);
    return this.mapTask(rows[0]);
  }

  async deleteTask(id: string): Promise<boolean> {
    await this.ensureSchema();
    const [result] = await this.pool.execute('DELETE FROM tasks WHERE id = ?', [id]);
    return (result as { affectedRows?: number }).affectedRows === 1;
  }

  async getNotificationSettings(): Promise<NotificationSettings> {
    await this.ensureSchema();
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM notification_settings WHERE id = 1');
    const r = rows[0];
    if (!r) {
      return {
        dailyEnabled: true,
        dailyTime: '20:30',
        expenseReminderEnabled: true,
        taskReminderMinutes: 30,
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      dailyEnabled: Boolean(r.daily_enabled),
      dailyTime: String(r.daily_time || '20:30'),
      expenseReminderEnabled: Boolean(r.expense_reminder_enabled),
      taskReminderMinutes: Number(r.task_reminder_minutes ?? 30),
      updatedAt: String(r.updated_at),
    };
  }

  async updateNotificationSettings(
    input: Partial<Omit<NotificationSettings, 'updatedAt'>>
  ): Promise<NotificationSettings> {
    await this.ensureSchema();
    const current = await this.getNotificationSettings();
    await this.pool.execute(
      `UPDATE notification_settings
       SET daily_enabled = ?, daily_time = ?, expense_reminder_enabled = ?, task_reminder_minutes = ?
       WHERE id = 1`,
      [
        (input.dailyEnabled ?? current.dailyEnabled) ? 1 : 0,
        input.dailyTime ?? current.dailyTime,
        (input.expenseReminderEnabled ?? current.expenseReminderEnabled) ? 1 : 0,
        input.taskReminderMinutes ?? current.taskReminderMinutes,
      ]
    );
    return this.getNotificationSettings();
  }

  async listNotificationLogs(limit = 30): Promise<NotificationLog[]> {
    await this.ensureSchema();
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT * FROM notification_logs ORDER BY created_at DESC LIMIT ${safeLimit}`
    );
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      body: String(r.body),
      type: (r.type as NotificationLog['type']) || 'system',
      relatedId: r.related_id ? String(r.related_id) : null,
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at),
    }));
  }

  async addNotificationLog(input: Omit<NotificationLog, 'id' | 'isRead' | 'createdAt'>): Promise<NotificationLog> {
    await this.ensureSchema();
    const id = makeId('ntf');
    await this.pool.execute(
      'INSERT INTO notification_logs (id, title, body, type, related_id, is_read) VALUES (?, ?, ?, ?, ?, 0)',
      [id, input.title.trim(), input.body.trim(), input.type, input.relatedId]
    );
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM notification_logs WHERE id = ?', [id]);
    const r = rows[0];
    return {
      id: String(r.id),
      title: String(r.title),
      body: String(r.body),
      type: (r.type as NotificationLog['type']) || 'system',
      relatedId: r.related_id ? String(r.related_id) : null,
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at),
    };
  }

  async markNotificationRead(id: string): Promise<boolean> {
    await this.ensureSchema();
    const [result] = await this.pool.execute('UPDATE notification_logs SET is_read = 1 WHERE id = ?', [id]);
    return (result as { affectedRows?: number }).affectedRows === 1;
  }

  async markAllNotificationsRead(): Promise<void> {
    await this.ensureSchema();
    await this.pool.execute('UPDATE notification_logs SET is_read = 1');
  }

  async getDashboardSummary(month: string): Promise<DashboardSummary> {
    await this.ensureSchema();
    const [transactions, categories, tasks, unreadRows] = await Promise.all([
      this.listTransactions({}),
      this.listCategories(),
      this.listTasks({}),
      this.pool.execute<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM notification_logs WHERE is_read = 0'),
    ]);
    const unread = Number(unreadRows[0][0]?.cnt || 0);
    return buildDashboardSummary(month, transactions, categories, tasks, unread);
  }

  async getFinancialReport(query: ReportQuery): Promise<FinancialReport> {
    await this.ensureSchema();
    const [transactions, categories] = await Promise.all([
      this.listTransactions({}),
      this.listCategories(),
    ]);
    return buildFinancialReport(query, transactions, categories);
  }
}

let cachedAdapter: StorageAdapter | null = null;

export function getStorage(): StorageAdapter {
  if (!cachedAdapter) {
    const hasMysqlEnv = Boolean(
      process.env.DB_HOST?.trim() && process.env.DB_USER?.trim() && process.env.DB_NAME?.trim()
    );
    if (hasMysqlEnv) {
      cachedAdapter = new MysqlStorageAdapter();
    } else {
      const dataFile = process.env.DATA_FILE?.trim() || 'data/store.json';
      cachedAdapter = new JsonStorageAdapter(dataFile);
    }
  }
  return cachedAdapter;
}
