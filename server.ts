import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { z } from 'zod';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  verifyPlaintextConstantTime,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { getReportDateRange, getStorage, type ReportQuery } from './server/db.ts';
import type { ReportPeriod, SafeAdminUser, TaskPriority, TaskStatus, TransactionType } from './server/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Security headers (omit X-Frame-Options so AI Studio iframe preview works)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple in-memory login attempt rate limiter per IP
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 0, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  return entry.count < 12;
}
function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}
function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}

// Validation schemas
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^\d{2}:\d{2}$/;
const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;

const setupSchema = z.object({
  password: z.string().min(6, 'Mật khẩu cần tối thiểu 6 ký tự.').max(128),
});

const loginSchema = z.object({
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.').max(128),
  rememberMe: z.boolean().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(6, 'Mật khẩu mới cần tối thiểu 6 ký tự.').max(128),
});

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên danh mục.').max(80),
  type: z.enum(['income', 'expense']),
  color: z.string().regex(hexColorRegex).default('#0F172A'),
});

const transactionCreateSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.number().finite().positive('Số tiền phải lớn hơn 0.').max(999_999_999_999),
  categoryId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1, 'Vui lòng nhập nội dung.').max(180),
  note: z.string().trim().max(1000).optional().default(''),
  txDate: z.string().regex(dateRegex, 'Ngày không hợp lệ (YYYY-MM-DD).'),
  paymentMethod: z.string().trim().max(60).optional().default(''),
});

const transactionUpdateSchema = transactionCreateSchema.partial();

const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tên công việc.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  dueDate: z.string().regex(dateRegex).nullable().optional().default(null),
  dueTime: z.string().regex(timeRegex).nullable().optional().default(null),
  remindMinutes: z.number().int().min(0).max(10080).optional().default(30),
  categoryLabel: z.string().trim().max(80).optional().default('Công việc'),
});

const taskUpdateSchema = taskCreateSchema.partial().extend({
  remindSent: z.boolean().optional(),
});

const notificationSettingsSchema = z.object({
  dailyEnabled: z.boolean().optional(),
  dailyTime: z.string().regex(timeRegex).optional(),
  expenseReminderEnabled: z.boolean().optional(),
  taskReminderMinutes: z.number().int().min(0).max(10080).optional(),
});

const notificationLogSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(1000),
  type: z.enum(['task', 'expense', 'system', 'test']).default('system'),
  relatedId: z.string().trim().max(64).nullable().optional().default(null),
});

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function getEnvAdminCredentials(): { email: string; password: string } | null {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!envPassword) return null;
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'admin@sotayso.local';
  return { email: envEmail, password: envPassword };
}

function asyncHandler(fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res)).catch(next);
  };
}

// ---------- Public Auth Routes ----------
app.get(
  '/api/auth/status',
  asyncHandler(async (_req, res) => {
    const envAdmin = getEnvAdminCredentials();
    const storeUser = await getStorage().getAdminUser();
    res.json({
      initialized: Boolean(envAdmin || storeUser),
      usesEnvOverride: Boolean(envAdmin),
    });
  })
);

app.post(
  '/api/auth/setup',
  asyncHandler(async (req, res) => {
    const envAdmin = getEnvAdminCredentials();
    if (envAdmin) {
      res.status(403).json({ error: 'Tài khoản quản trị đã được cấu hình bằng biến môi trường trên máy chủ.' });
      return;
    }
    const existing = await getStorage().getAdminUser();
    if (existing) {
      res.status(409).json({ error: 'Tài khoản quản trị đã được khởi tạo. Vui lòng đăng nhập.' });
      return;
    }
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thông tin không hợp lệ.' });
      return;
    }
    const passwordHash = hashPassword(parsed.data.password);
    const created = await getStorage().createAdminUserOnce(
      'admin@sotayso.local',
      passwordHash,
      'Quản lý'
    );
    if (!created) {
      res.status(409).json({ error: 'Mật khẩu đã được tạo trước đó. Vui lòng đăng nhập.' });
      return;
    }
    const safeUser: SafeAdminUser = {
      id: created.id,
      email: created.email,
      displayName: 'Quản lý',
      authSource: 'store',
    };
    const token = createSessionToken(safeUser, true);
    setSessionCookie(req, res, token, true);
    res.status(201).json({ token, user: safeUser });
  })
);

app.post(
  '/api/auth/login',
  asyncHandler(async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Bạn đã nhập sai quá nhiều lần. Vui lòng đợi 15 phút.' });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Vui lòng nhập mật khẩu.' });
      return;
    }
    const envAdmin = getEnvAdminCredentials();

    if (envAdmin) {
      const passOk = verifyPlaintextConstantTime(parsed.data.password, envAdmin.password);
      if (!passOk) {
        recordFailedLogin(ip);
        res.status(401).json({ error: 'Mật khẩu chưa đúng.' });
        return;
      }
      clearFailedLogins(ip);
      const safeUser: SafeAdminUser = {
        id: 'env_admin',
        email: envAdmin.email,
        displayName: 'Quản lý',
        authSource: 'env',
      };
      const remember = Boolean(parsed.data.rememberMe);
      const token = createSessionToken(safeUser, remember);
      setSessionCookie(req, res, token, remember);
      res.json({ token, user: safeUser });
      return;
    }

    const storeUser = await getStorage().getAdminUser();
    if (!storeUser) {
      res.status(400).json({ error: 'Chưa tạo mật khẩu. Vui lòng đặt mật khẩu lần đầu.' });
      return;
    }
    const passOk = verifyPassword(parsed.data.password, storeUser.passwordHash);
    if (!passOk) {
      recordFailedLogin(ip);
      res.status(401).json({ error: 'Mật khẩu chưa đúng.' });
      return;
    }
    clearFailedLogins(ip);
    const safeUser: SafeAdminUser = {
      id: storeUser.id,
      email: storeUser.email,
      displayName: 'Quản lý',
      authSource: 'store',
    };
    const remember = Boolean(parsed.data.rememberMe);
    const token = createSessionToken(safeUser, remember);
    setSessionCookie(req, res, token, remember);
    res.json({ token, user: safeUser });
  })
);

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- Protected Admin API ----------
app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.admin });
});

app.post(
  '/api/auth/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const envAdmin = getEnvAdminCredentials();
    if (envAdmin) {
      res.status(400).json({
        error: 'Mật khẩu đang được quản lý qua biến môi trường ADMIN_PASSWORD trên máy chủ. Hãy cập nhật trong file .env.',
      });
      return;
    }
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' });
      return;
    }
    const storeUser = await getStorage().getAdminUser();
    if (!storeUser || !verifyPassword(parsed.data.currentPassword, storeUser.passwordHash)) {
      res.status(401).json({ error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }
    await getStorage().updateAdminPassword(storeUser.email, hashPassword(parsed.data.newPassword));
    res.json({ ok: true, message: 'Đã cập nhật mật khẩu quản trị.' });
  })
);

app.get(
  '/api/dashboard',
  requireAuth,
  asyncHandler(async (req, res) => {
    const month = typeof req.query.month === 'string' ? req.query.month : '';
    const summary = await getStorage().getDashboardSummary(month);
    res.json(summary);
  })
);

function parseReportQuery(rawQuery: Request['query']): ReportQuery {
  const now = new Date();
  const periodParam = typeof rawQuery.period === 'string' ? rawQuery.period : 'month';
  const period: ReportPeriod =
    periodParam === 'quarter' || periodParam === 'year' ? periodParam : 'month';
  const parsedYear = Number(rawQuery.year);
  const year = Number.isFinite(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
    ? Math.floor(parsedYear)
    : now.getFullYear();
  const parsedMonth = Number(rawQuery.month);
  const month = Number.isFinite(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
    ? Math.floor(parsedMonth)
    : now.getMonth() + 1;
  const parsedQuarter = Number(rawQuery.quarter);
  const quarter = Number.isFinite(parsedQuarter) && parsedQuarter >= 1 && parsedQuarter <= 4
    ? Math.floor(parsedQuarter)
    : Math.ceil(month / 3);
  return { period, year, month, quarter };
}

app.get(
  '/api/reports',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseReportQuery(req.query);
    const report = await getStorage().getFinancialReport(query);
    res.json(report);
  })
);

app.get(
  '/api/reports/export',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseReportQuery(req.query);
    const { dateFrom, dateTo } = getReportDateRange(query);
    const [report, items] = await Promise.all([
      getStorage().getFinancialReport(query),
      getStorage().listTransactions({ dateFrom, dateTo }),
    ]);

    const header = ['Ngày', 'Loại', 'Nội dung', 'Danh mục', 'Số tiền (VNĐ)', 'Ghi chú'];
    const rows = items.map((tx) =>
      [
        tx.txDate,
        tx.type === 'income' ? 'Thu' : 'Chi',
        tx.title,
        tx.categoryName,
        tx.type === 'income' ? tx.amount : -tx.amount,
        tx.note,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const summaryRows = [
      '',
      [escapeCsvCell(`TỔNG KẾT ${report.label.toUpperCase()}`)].join(','),
      ['Tổng thu', report.totalIncome].map(escapeCsvCell).join(','),
      ['Tổng chi', report.totalExpense].map(escapeCsvCell).join(','),
      ['Còn lại', report.netBalance].map(escapeCsvCell).join(','),
    ];

    const slug =
      query.period === 'year'
        ? `nam-${query.year}`
        : query.period === 'quarter'
          ? `quy-${query.quarter}-${query.year}`
          : `thang-${String(query.month).padStart(2, '0')}-${query.year}`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tong-ket-thu-chi-${slug}.csv"`);
    res.send('\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows, ...summaryRows].join('\n'));
  })
);

app.get(
  '/api/categories',
  requireAuth,
  asyncHandler(async (req, res) => {
    const type = req.query.type === 'income' || req.query.type === 'expense' ? (req.query.type as TransactionType) : undefined;
    const categories = await getStorage().listCategories(type);
    res.json({ items: categories });
  })
);

app.post(
  '/api/categories',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Danh mục không hợp lệ.' });
      return;
    }
    const created = await getStorage().createCategory(parsed.data);
    res.status(201).json({ item: created });
  })
);

app.delete(
  '/api/categories/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const ok = await getStorage().deleteCategory(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Không thể xóa danh mục mặc định hoặc danh mục không tồn tại.' });
      return;
    }
    res.json({ ok: true });
  })
);

app.get(
  '/api/transactions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const type = req.query.type === 'income' || req.query.type === 'expense' ? (req.query.type as TransactionType) : undefined;
    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId.trim() ? req.query.categoryId.trim() : undefined;
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const items = await getStorage().listTransactions({ type, categoryId, month, search });
    res.json({ items });
  })
);

app.get(
  '/api/transactions/export',
  requireAuth,
  asyncHandler(async (req, res) => {
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : undefined;
    const type = req.query.type === 'income' || req.query.type === 'expense' ? (req.query.type as TransactionType) : undefined;
    const items = await getStorage().listTransactions({ month, type });
    const header = ['Ngày', 'Loại', 'Nội dung', 'Danh mục', 'Số tiền (VNĐ)', 'Ghi chú'];
    const lines = [
      header.map(escapeCsvCell).join(','),
      ...items.map((tx) =>
        [
          tx.txDate,
          tx.type === 'income' ? 'Thu' : 'Chi',
          tx.title,
          tx.categoryName,
          tx.type === 'income' ? tx.amount : -tx.amount,
          tx.note,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const filename = month ? `so-thu-chi-${month}.csv` : 'so-thu-chi.csv';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + lines.join('\n'));
  })
);

app.post(
  '/api/transactions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = transactionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thông tin giao dịch không hợp lệ.' });
      return;
    }
    const created = await getStorage().createTransaction(parsed.data);
    res.status(201).json({ item: created });
  })
);

app.put(
  '/api/transactions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = transactionUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thông tin cập nhật không hợp lệ.' });
      return;
    }
    const updated = await getStorage().updateTransaction(String(req.params.id), parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy giao dịch.' });
      return;
    }
    res.json({ item: updated });
  })
);

app.delete(
  '/api/transactions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const ok = await getStorage().deleteTransaction(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Không tìm thấy giao dịch.' });
      return;
    }
    res.json({ ok: true });
  })
);

app.get(
  '/api/tasks',
  requireAuth,
  asyncHandler(async (req, res) => {
    const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
    const status =
      statusParam === 'todo' ||
      statusParam === 'in_progress' ||
      statusParam === 'done' ||
      statusParam === 'overdue' ||
      statusParam === 'today'
        ? (statusParam as TaskStatus | 'overdue' | 'today')
        : undefined;
    const priority =
      req.query.priority === 'low' || req.query.priority === 'medium' || req.query.priority === 'high'
        ? (req.query.priority as TaskPriority)
        : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const items = await getStorage().listTasks({ status, priority, search });
    res.json({ items });
  })
);

app.post(
  '/api/tasks',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = taskCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thông tin công việc không hợp lệ.' });
      return;
    }
    const created = await getStorage().createTask(parsed.data);
    res.status(201).json({ item: created });
  })
);

app.put(
  '/api/tasks/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = taskUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Thông tin cập nhật không hợp lệ.' });
      return;
    }
    const updated = await getStorage().updateTask(String(req.params.id), parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy công việc.' });
      return;
    }
    res.json({ item: updated });
  })
);

app.patch(
  '/api/tasks/:id/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = z.object({ status: z.enum(['todo', 'in_progress', 'done']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
      return;
    }
    const updated = await getStorage().updateTask(String(req.params.id), { status: parsed.data.status });
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy công việc.' });
      return;
    }
    res.json({ item: updated });
  })
);

app.delete(
  '/api/tasks/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const ok = await getStorage().deleteTask(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Không tìm thấy công việc.' });
      return;
    }
    res.json({ ok: true });
  })
);

app.get(
  '/api/notifications',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const [settings, logs] = await Promise.all([
      getStorage().getNotificationSettings(),
      getStorage().listNotificationLogs(40),
    ]);
    res.json({ settings, logs });
  })
);

app.post(
  '/api/notifications/settings',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = notificationSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Cấu hình thông báo không hợp lệ.' });
      return;
    }
    const settings = await getStorage().updateNotificationSettings(parsed.data);
    res.json({ settings });
  })
);

app.post(
  '/api/notifications/log',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = notificationLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Nội dung thông báo không hợp lệ.' });
      return;
    }
    const log = await getStorage().addNotificationLog(parsed.data);
    if (parsed.data.type === 'task' && parsed.data.relatedId) {
      await getStorage().updateTask(parsed.data.relatedId, { remindSent: true });
    }
    res.status(201).json({ item: log });
  })
);

app.post(
  '/api/notifications/test',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const log = await getStorage().addNotificationLog({
      title: 'Kiểm tra thông báo Sổ Tay Số',
      body: 'Thông báo nhắc việc và ghi chép thu chi đã hoạt động trên thiết bị này.',
      type: 'test',
      relatedId: null,
    });
    res.status(201).json({ item: log });
  })
);

app.patch(
  '/api/notifications/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const ok = await getStorage().markNotificationRead(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Không tìm thấy thông báo.' });
      return;
    }
    res.json({ ok: true });
  })
);

app.post(
  '/api/notifications/read-all',
  requireAuth,
  asyncHandler(async (_req, res) => {
    await getStorage().markAllNotificationsRead();
    res.json({ ok: true });
  })
);

// Downloadable CloudPanel MySQL/MariaDB schema (authenticated)
app.get('/api/deploy/schema.sql', requireAuth, (_req, res) => {
  const schemaPath = path.resolve(process.cwd(), 'database', 'schema.sql');
  const expectedDir = path.resolve(process.cwd(), 'database');
  if (!schemaPath.startsWith(expectedDir + path.sep) || !fs.existsSync(schemaPath)) {
    res.status(404).json({ error: 'Không tìm thấy file schema.' });
    return;
  }
  res.setHeader('Content-Type', 'application/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sotayso-mysql-schema.sql"');
  res.sendFile(schemaPath);
});

// Sanitized API error handler (never leaks SQL internals or stack traces)
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  console.error('API error:', code || err);

  if (code === 'ER_ACCESS_DENIED_ERROR') {
    res.status(500).json({ error: 'Sai tài khoản hoặc mật khẩu cơ sở dữ liệu (kiểm tra DB_USER và DB_PASSWORD trong .env).' });
    return;
  }
  if (code === 'ER_BAD_DB_ERROR') {
    res.status(500).json({ error: 'Không tìm thấy cơ sở dữ liệu (kiểm tra DB_NAME trong .env).' });
    return;
  }
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENOTFOUND') {
    res.status(500).json({ error: 'Không kết nối được MySQL/MariaDB (kiểm tra DB_HOST, DB_PORT và dịch vụ database).' });
    return;
  }

  res.status(500).json({ error: 'Hệ thống đang bận hoặc gặp sự cố kết nối. Vui lòng thử lại sau.' });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const noCacheFiles = new Set(['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest']);
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (noCacheFiles.has(base)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
