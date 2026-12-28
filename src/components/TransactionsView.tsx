import { ChevronLeft, ChevronRight, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import {
  formatDisplayDate,
  formatMonthLabel,
  formatVND,
  getTodayStr,
  shiftMonth,
} from '../lib/format.ts';
import type { Category, Transaction, TransactionType } from '../types.ts';
import { SheetModal } from './SheetModal.tsx';

interface TransactionsViewProps {
  month: string;
  onChangeMonth: (next: string) => void;
  items: Transaction[];
  categories: Category[];
  loading: boolean;
  filterType: 'all' | TransactionType;
  onFilterType: (t: 'all' | TransactionType) => void;
  filterCategoryId: string;
  onFilterCategoryId: (id: string) => void;
  search: string;
  onSearch: (q: string) => void;
  onSave: (payload: {
    id?: string;
    type: TransactionType;
    amount: number;
    categoryId: string;
    title: string;
    note: string;
    txDate: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onExportCsv: () => void;
  externalModal?: { open: boolean; type?: TransactionType; tx?: Transaction | null } | null;
  onClearExternalModal?: () => void;
}

export function TransactionsView({
  month,
  onChangeMonth,
  items,
  categories,
  loading,
  filterType,
  onFilterType,
  filterCategoryId,
  onFilterCategoryId,
  search,
  onSearch,
  onSave,
  onDelete,
  onExportCsv,
  externalModal,
  onClearExternalModal,
}: TransactionsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [type, setType] = useState<TransactionType>('income');
  const [amountInput, setAmountInput] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [txDate, setTxDate] = useState(getTodayStr());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const availableCategories = categories.filter((c) => c.type === type);

  const openCreate = (presetType: TransactionType = 'income') => {
    setEditing(null);
    setType(presetType);
    const defaultCat = categories.find((c) => c.type === presetType);
    setCategoryId(defaultCat?.id || '');
    setAmountInput('');
    setTitle('');
    setNote('');
    setTxDate(getTodayStr());
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (tx: Transaction) => {
    setEditing(tx);
    setType(tx.type);
    setCategoryId(tx.categoryId);
    setAmountInput(String(tx.amount));
    setTitle(tx.title);
    setNote(tx.note);
    setTxDate(tx.txDate);
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (externalModal?.open) {
      if (externalModal.tx) {
        openEdit(externalModal.tx);
      } else {
        openCreate(externalModal.type || 'income');
      }
      onClearExternalModal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalModal]);

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    const matchesCurrent = categories.some((c) => c.id === categoryId && c.type === nextType);
    if (!matchesCurrent) {
      const first = categories.find((c) => c.type === nextType);
      setCategoryId(first?.id || '');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const numeric = Number(amountInput.replace(/[^\d]/g, ''));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFormError('Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }
    if (!title.trim()) {
      setFormError('Vui lòng ghi nội dung khoản thu/chi.');
      return;
    }
    const chosenCat = categoryId || availableCategories[0]?.id || '';
    if (!chosenCat) {
      setFormError('Vui lòng chọn mục thu/chi.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: editing?.id,
        type,
        amount: numeric,
        categoryId: chosenCat,
        title: title.trim(),
        note: note.trim(),
        txDate,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa lưu được, vui lòng thử lại.');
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
      setFormError(err instanceof Error ? err.message : 'Chưa xóa được, vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const sumIncome = items.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
  const sumExpense = items.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
  const net = sumIncome - sumExpense;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-3">
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 sm:p-1 min-w-0">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
            aria-label="Tháng trước"
            className="min-h-[40px] min-w-[30px] sm:min-w-[40px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-1 sm:px-3 text-xs sm:text-sm font-semibold text-slate-900 sm:min-w-[132px] text-center whitespace-nowrap truncate">
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
            aria-label="Tháng sau"
            className="min-h-[40px] min-w-[30px] sm:min-w-[40px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            aria-label="Tải file Excel"
            title="Tải file Excel"
            className="inline-flex min-h-[42px] min-w-[42px] sm:min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openCreate('income')}
            className="inline-flex min-h-[42px] sm:min-h-[44px] items-center gap-1 sm:gap-2 rounded-lg bg-slate-900 px-2.5 sm:px-4 text-xs sm:text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Ghi thu / chi</span>
          </button>
        </div>
      </div>

      {/* Period totals */}
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <p className="text-xs text-slate-500">Tiền thu vào</p>
          <p className="mt-1 font-mono text-sm sm:text-base font-semibold text-emerald-700 tabular-nums truncate">
            +{formatVND(sumIncome)}
          </p>
        </div>
        <div className="border-x border-slate-100 px-3">
          <p className="text-xs text-slate-500">Tiền chi ra</p>
          <p className="mt-1 font-mono text-sm sm:text-base font-semibold text-rose-700 tabular-nums truncate">
            -{formatVND(sumExpense)}
          </p>
        </div>
        <div className="pl-1 sm:pl-2">
          <p className="text-xs text-slate-500">Còn lại</p>
          <p
            className={`mt-1 font-mono text-sm sm:text-base font-semibold tabular-nums truncate ${
              net >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatVND(net)}
          </p>
        </div>
      </div>

      {/* Filter row */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="inline-flex items-center rounded-lg bg-slate-200/70 p-1 self-start">
          {([
            ['all', 'Tất cả'],
            ['income', 'Tiền thu'],
            ['expense', 'Tiền chi'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onFilterType(key)}
              className={`min-h-[38px] rounded-md px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterType === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={filterCategoryId}
          onChange={(e) => onFilterCategoryId(e.target.value)}
          aria-label="Lọc theo mục"
          className="min-h-[46px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
        >
          <option value="">Tất cả mục thu chi</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.type === 'income' ? 'Thu' : 'Chi'} — {cat.name}
            </option>
          ))}
        </select>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Tìm theo tên khoản thu chi, ghi chú..."
            className="w-full min-h-[46px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      {/* Ledger list */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">Chưa có khoản nào trong tháng này</p>
            <p className="mt-1 text-xs text-slate-500">
              Bấm nút bên dưới để ghi lại tiền cúng dường hoặc chi tiêu mới.
            </p>
            <button
              type="button"
              onClick={() => openCreate('income')}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Ghi khoản đầu tiên</span>
            </button>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-5 pr-3">Ngày</th>
                    <th className="py-3 px-3">Nội dung</th>
                    <th className="py-3 px-3">Mục</th>
                    <th className="py-3 px-3 text-right">Số tiền</th>
                    <th className="py-3 pl-3 pr-5 text-right">Sửa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {items.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 pl-5 pr-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDisplayDate(tx.txDate)}
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-medium text-slate-900">{tx.title}</p>
                        {tx.note && <p className="text-xs text-slate-500 truncate max-w-md">{tx.note}</p>}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {tx.type === 'income' ? 'Thu' : 'Chi'} · {tx.categoryName}
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          tx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatVND(tx.amount)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(tx)}
                          aria-label={`Sửa ${tx.title}`}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile touch rows */}
            <ul className="md:hidden divide-y divide-slate-100">
              {items.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => openEdit(tx)}
                    className="w-full min-h-[68px] flex items-center justify-between gap-3 px-4 py-3 text-left active:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium text-slate-900 truncate">{tx.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        {tx.categoryName} · {formatDisplayDate(tx.txDate)}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                        tx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatVND(tx.amount)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Simple Add/Edit Sheet */}
      <SheetModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Sửa khoản thu / chi' : 'Ghi khoản thu / chi mới'}
        subtitle="Điền đơn giản rồi bấm Lưu lại"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`min-h-[46px] rounded-md text-sm font-semibold transition-colors cursor-pointer ${
                type === 'income' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Tiền thu vào
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`min-h-[46px] rounded-md text-sm font-semibold transition-colors cursor-pointer ${
                type === 'expense' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Tiền chi ra
            </button>
          </div>

          <div>
            <label htmlFor="tx-amount" className="block text-sm font-medium text-slate-700">
              Số tiền (VNĐ)
            </label>
            <input
              id="tx-amount"
              type="text"
              inputMode="numeric"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="Ví dụ: 500000"
              className="mt-1.5 w-full min-h-[50px] rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-xl font-semibold text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
            />
            {amountInput && Number(amountInput) > 0 && (
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                = {formatVND(Number(amountInput))}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {[50000, 100000, 500000, 1000000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmountInput(String((Number(amountInput) || 0) + v))}
                  className="min-h-[38px] rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer tabular-nums"
                >
                  +{v >= 1000000 ? `${v / 1000000} triệu` : `${v / 1000} nghìn`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="tx-title" className="block text-sm font-medium text-slate-700">
              Nội dung
            </label>
            <input
              id="tx-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'income'
                  ? 'Ví dụ: Phật tử cúng dường ngày rằm'
                  : 'Ví dụ: Mua hương đèn và hoa tươi'
              }
              className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tx-cat" className="block text-sm font-medium text-slate-700">
                Chọn mục
              </label>
              <select
                id="tx-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tx-date" className="block text-sm font-medium text-slate-700">
                Ngày ghi
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="mt-1.5 w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tx-note" className="block text-sm font-medium text-slate-700">
              Ghi chú thêm (không bắt buộc)
            </label>
            <textarea
              id="tx-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tên gia đình cúng dường hoặc lưu ý nhỏ..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            {editing ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 text-sm font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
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
                className="min-h-[48px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[48px] rounded-lg bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Đang lưu...' : 'Lưu lại'}
              </button>
            </div>
          </div>
        </form>
      </SheetModal>
    </div>
  );
}
