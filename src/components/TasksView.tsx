import { CheckCircle2, Circle, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import {
  formatDisplayDate,
  getTodayStr,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../lib/format.ts';
import type { TaskItem, TaskPriority, TaskStatus } from '../types.ts';
import { SheetModal } from './SheetModal.tsx';

type TaskFilterKey = 'all' | 'today' | 'overdue' | TaskStatus;

interface TasksViewProps {
  items: TaskItem[];
  loading: boolean;
  filterStatus: TaskFilterKey;
  onFilterStatus: (s: TaskFilterKey) => void;
  search: string;
  onSearch: (q: string) => void;
  onSave: (payload: {
    id?: string;
    title: string;
    description: string;
    priority: TaskPriority;
    status: TaskStatus;
    dueDate: string | null;
    dueTime: string | null;
    remindMinutes: number;
    categoryLabel: string;
  }) => Promise<void>;
  onToggleDone: (task: TaskItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  externalCreateOpen?: boolean;
  onClearExternalCreate?: () => void;
}

const REMIND_OPTIONS = [
  { value: 0, label: 'Đúng giờ hạn' },
  { value: 15, label: 'Trước 15 phút' },
  { value: 30, label: 'Trước 30 phút' },
  { value: 60, label: 'Trước 1 giờ' },
  { value: 120, label: 'Trước 2 giờ' },
];

export function TasksView({
  items,
  loading,
  filterStatus,
  onFilterStatus,
  search,
  onSearch,
  onSave,
  onToggleDone,
  onDelete,
  externalCreateOpen,
  onClearExternalCreate,
}: TasksViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [dueDate, setDueDate] = useState<string>(getTodayStr());
  const [dueTime, setDueTime] = useState<string>('09:00');
  const [remindMinutes, setRemindMinutes] = useState<number>(30);
  const [categoryLabel, setCategoryLabel] = useState('Công việc');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const today = getTodayStr();

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setPriority('medium');
    setStatus('todo');
    setDueDate(getTodayStr());
    setDueTime('17:00');
    setRemindMinutes(30);
    setCategoryLabel('Công việc');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (task: TaskItem) => {
    setEditing(task);
    setTitle(task.title);
    setDescription(task.description);
    setPriority(task.priority);
    setStatus(task.status);
    setDueDate(task.dueDate || '');
    setDueTime(task.dueTime || '');
    setRemindMinutes(task.remindMinutes);
    setCategoryLabel(task.categoryLabel || 'Công việc');
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (externalCreateOpen) {
      openCreate();
      onClearExternalCreate?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!title.trim()) {
      setFormError('Vui lòng nhập tên công việc.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: editing?.id,
        title: title.trim(),
        description: description.trim(),
        priority,
        status,
        dueDate: dueDate || null,
        dueTime: dueTime || null,
        remindMinutes,
        categoryLabel: categoryLabel.trim() || 'Công việc',
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu công việc.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await onDelete(editing.id);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể xóa công việc.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="overflow-x-auto pb-1 sm:pb-0">
          <div className="inline-flex items-center rounded-lg bg-slate-200/70 p-1">
            {([
              ['all', 'Tất cả'],
              ['today', 'Hôm nay'],
              ['overdue', 'Quá hạn'],
              ['in_progress', 'Đang làm'],
              ['done', 'Xong'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onFilterStatus(key)}
                className={`min-h-[36px] rounded-md px-3 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterStatus === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Thêm công việc</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Tìm theo tên công việc, mô tả hoặc nhóm..."
          className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
        />
      </div>

      {/* Task list */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">Chưa có công việc nào trong mục này</p>
            <p className="mt-1 text-xs text-slate-500">
              Thêm công việc kèm giờ hẹn để ứng dụng gửi thông báo nhắc trên điện thoại.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo công việc mới</span>
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((task) => {
              const isDone = task.status === 'done';
              const isOverdue = Boolean(!isDone && task.dueDate && task.dueDate < today);
              const priorityColor =
                task.priority === 'high'
                  ? 'text-rose-700 font-medium'
                  : task.priority === 'medium'
                    ? 'text-amber-700 font-medium'
                    : 'text-slate-500';

              return (
                <li
                  key={task.id}
                  className="flex items-start gap-2 px-3 sm:px-4 py-3 hover:bg-slate-50/80 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => void onToggleDone(task)}
                    aria-label={isDone ? `Mở lại ${task.title}` : `Hoàn thành ${task.title}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-700 shrink-0 cursor-pointer"
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 py-1">
                    <p
                      className={`text-sm sm:text-[15px] font-medium ${
                        isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.description && (
                      <p className={`mt-0.5 text-xs leading-relaxed ${isDone ? 'text-slate-400' : 'text-slate-600'}`}>
                        {task.description}
                      </p>
                    )}
                    <p className="mt-1.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{STATUS_LABELS[task.status]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={priorityColor}>Ưu tiên {PRIORITY_LABELS[task.priority].toLowerCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.categoryLabel}</span>
                      {task.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={`font-mono tabular-nums ${isOverdue ? 'text-rose-700 font-medium' : ''}`}>
                            {isOverdue ? 'Quá hạn ' : 'Hạn '}
                            {formatDisplayDate(task.dueDate)}
                            {task.dueTime ? ` ${task.dueTime}` : ''}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    aria-label={`Chỉnh sửa ${task.title}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Task create/edit sheet */}
      <SheetModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Chỉnh sửa công việc' : 'Thêm công việc mới'}
        subtitle="Thiết lập ngày giờ để tự động nhắc trên điện thoại"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="block text-sm font-medium text-slate-700">
              Tên công việc
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Chuẩn bị hoa quả cúng ngày Rằm"
              className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-desc" className="block text-sm font-medium text-slate-700">
              Ghi chú thêm (không bắt buộc)
            </label>
            <textarea
              id="task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ví dụ: Nhắc các chú chuẩn bị từ sáng..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-priority" className="block text-sm font-medium text-slate-700">
                Mức độ gấp
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="high">Gấp</option>
                <option value="medium">Vừa</option>
                <option value="low">Nhẹ</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-status" className="block text-sm font-medium text-slate-700">
                Trạng thái
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="todo">Cần làm</option>
                <option value="in_progress">Đang làm</option>
                <option value="done">Hoàn thành</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-date" className="block text-sm font-medium text-slate-700">
                Ngày đến hạn
              </label>
              <input
                id="task-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="task-time" className="block text-sm font-medium text-slate-700">
                Giờ đến hạn
              </label>
              <input
                id="task-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-remind" className="block text-sm font-medium text-slate-700">
                Nhắc trước
              </label>
              <select
                id="task-remind"
                value={remindMinutes}
                onChange={(e) => setRemindMinutes(Number(e.target.value))}
                className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {REMIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-cat" className="block text-sm font-medium text-slate-700">
                Nhóm việc
              </label>
              <input
                id="task-cat"
                type="text"
                value={categoryLabel}
                onChange={(e) => setCategoryLabel(e.target.value)}
                placeholder="Công việc"
                className="mt-1.5 w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            {editing ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 text-sm font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[46px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[46px] rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo công việc'}
              </button>
            </div>
          </div>
        </form>
      </SheetModal>
    </div>
  );
}
