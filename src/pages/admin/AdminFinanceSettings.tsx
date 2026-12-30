import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Wallet,
  Plus,
  Trash2,
  Download,
  RotateCcw,
  CheckCircle2,
  Shield,
  Edit3,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSupabase } from '../../context/SupabaseContext';
import { AdminSupabaseSyncSection } from '../../components/admin/AdminSupabaseSyncSection';
import { AdminSupabaseAccountsCard } from '../../components/admin/AdminSupabaseAccountsCard';
import {
  formatBRL,
  formatDateBR,
  getTodayISO,
  offsetDateISO,
} from '../../data/seedData';
import { buildMonthlyRevenueSeries } from '../../lib/supabaseMappers';
import { cashRegisterRepo } from '../../lib/supabaseService';
import {
  AdminRole,
  AdminUser,
  FinancialTransaction,
  PaymentMethod,
  PaymentMethodConfig,
  PromotionCoupon,
} from '../../types';
import {
  ConfirmModal,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  MetricCard,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

const tooltipStyle = {
  backgroundColor: '#12151C',
  border: '1px solid rgba(201,164,73,0.4)',
  borderRadius: '12px',
  color: '#FAF8F5',
  fontSize: '12px',
};

const GOLD_COLORS = ['#C9A449', '#E6C979', '#8E6B1E', '#5D4816', '#3A3E47', '#A78430'];

const USAGE_LABELS: Record<PaymentMethodConfig['usage'], string> = {
  ambos: 'Loja e Serviços',
  loja: 'Somente Loja',
  servicos: 'Somente Serviços',
};

export const AdminFinancePage: React.FC = () => {
  const {
    appointments,
    transactions,
    paymentMethods,
    createTransaction,
    updateTransaction,
    deleteTransaction,
    pushToast,
  } = useApp();
  const { configured, role } = useSupabase();

  const [tab, setTab] = useState<'all' | 'pagar' | 'receber' | 'caixa'>('all');
  const [period, setPeriod] = useState<'all' | 'today' | '7d' | '30d' | 'month'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [closingCash, setClosingCash] = useState(false);
  const [editing, setEditing] = useState<FinancialTransaction | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FinancialTransaction | null>(null);

  const revenueSeries = useMemo(
    () => buildMonthlyRevenueSeries(transactions, appointments),
    [transactions, appointments]
  );

  const handleCloseCashRegister = async () => {
    if (!configured) {
      pushToast('Banco não conectado', 'Conecte o Supabase para registrar fechamento de caixa oficial.', 'warning');
      return;
    }
    setClosingCash(true);
    const res = await cashRegisterRepo.close(role, {
      closingDate: getTodayISO(),
      openingBalance: 0,
    });
    setClosingCash(false);
    if (res.error) {
      const msg =
        res.error.code === 'PGRST202' || res.error.httpStatus === 404
          ? 'Função close_cash_register ainda não aplicada no Supabase.'
          : res.error.safeMessage;
      pushToast('Erro ao fechar caixa', msg, 'danger');
      return;
    }
    pushToast(
      'Caixa do dia fechado',
      `Saldo líquido consolidado: ${formatBRL(Number(res.data?.net_balance || 0))}.`,
      'success'
    );
  };

  const methodNames = useMemo(
    () => paymentMethods.map((pm) => pm.method),
    [paymentMethods]
  );
  const defaultMethod = paymentMethods.find((pm) => pm.enabled)?.method || methodNames[0] || 'Pix';

  const [form, setForm] = useState({
    type: 'Entrada' as 'Entrada' | 'Saída',
    expenseKind: 'Variável' as 'Fixa' | 'Variável' | 'Comissão' | 'Fornecedor',
    category: 'Serviços',
    description: '',
    amount: 0,
    date: getTodayISO(),
    paymentMethod: defaultMethod as PaymentMethod,
    status: 'Confirmado' as 'Pendente' | 'Confirmado',
    accountType: 'Liquidado' as 'Pagar' | 'Receber' | 'Liquidado',
  });

  const today = getTodayISO();
  const min7 = offsetDateISO(-6);
  const min30 = offsetDateISO(-29);
  const currentMonth = today.slice(0, 7);

  const periodFiltered = useMemo(() => {
    return transactions.filter((t) => {
      if (period === 'today') return t.date === today;
      if (period === '7d') return t.date >= min7 && t.date <= today;
      if (period === '30d') return t.date >= min30 && t.date <= today;
      if (period === 'month') return t.date.startsWith(currentMonth);
      return true;
    });
  }, [transactions, period, today, min7, min30, currentMonth]);

  const entradas = periodFiltered.filter((t) => t.type === 'Entrada').reduce((a, b) => a + b.amount, 0);
  const saidas = periodFiltered.filter((t) => t.type === 'Saída').reduce((a, b) => a + b.amount, 0);
  const lucro = entradas - saidas;
  const aPagar = periodFiltered.filter((t) => t.accountType === 'Pagar' && t.status === 'Pendente').reduce((a, b) => a + b.amount, 0);
  const aReceber = periodFiltered.filter((t) => t.accountType === 'Receber' && t.status === 'Pendente').reduce((a, b) => a + b.amount, 0);

  const visible = periodFiltered.filter((t) => {
    if (tab === 'pagar') return t.accountType === 'Pagar';
    if (tab === 'receber') return t.accountType === 'Receber';
    if (tab === 'caixa') return t.date === today;
    return true;
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      type: 'Entrada',
      expenseKind: 'Variável',
      category: 'Serviços',
      description: '',
      amount: 0,
      date: today,
      paymentMethod: defaultMethod,
      status: 'Confirmado',
      accountType: 'Liquidado',
    });
    setModalOpen(true);
  };

  const openEdit = (t: FinancialTransaction) => {
    setEditing(t);
    setForm({
      type: t.type,
      expenseKind: t.expenseKind || 'Variável',
      category: t.category,
      description: t.description,
      amount: t.amount,
      date: t.date,
      paymentMethod: t.paymentMethod,
      status: t.status,
      accountType: t.accountType || 'Liquidado',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Financeiro Completo"
        subtitle="Entradas, saídas, filtros por período, contas a pagar/receber e edição de lançamentos"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Novo lançamento
          </GoldButton>
        }
      />

      <div className="flex flex-wrap gap-2">
        {([
          { id: 'all', label: 'Todos os períodos' },
          { id: 'today', label: 'Hoje' },
          { id: '7d', label: '7 dias' },
          { id: '30d', label: '30 dias' },
          { id: 'month', label: 'Este mês' },
        ] as const).map((p) => (
          <button
            key={p.id}
            onClick={() => setPeriod(p.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
              period === p.id ? 'gold-btn-3d' : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#A7ABB2]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Entradas" value={formatBRL(entradas)} icon={TrendingUp} hint="no período selecionado" />
        <MetricCard label="Saídas" value={formatBRL(saidas)} icon={TrendingDown} hint="fixas + variáveis" />
        <MetricCard label="Lucro líquido" value={formatBRL(lucro)} icon={DollarSign} trendPositive={lucro >= 0} />
        <MetricCard label="A receber / A pagar" value={formatBRL(aReceber)} hint={`Pagar: ${formatBRL(aPagar)}`} icon={Wallet} />
      </div>

      <div className="surface-3d rounded-3xl p-4 sm:p-5 min-w-0">
        <h3 className="text-lg font-serif text-[#FAF8F5] mb-3">Histórico (Entradas vs. Saídas)</h3>
        <div className="h-56 min-w-0 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={revenueSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(250,248,245,0.06)" />
              <XAxis dataKey="month" stroke="#8E939C" fontSize={12} />
              <YAxis stroke="#8E939C" fontSize={12} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatBRL(Number(v ?? 0))} />
              <Bar dataKey="faturamento" fill="#C9A449" radius={[6, 6, 0, 0]} name="Entradas" />
              <Bar dataKey="despesas" fill="#4B5563" radius={[6, 6, 0, 0]} name="Saídas" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap p-1 rounded-xl bg-[#12151B] border border-[#FAF8F5]/10">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'receber', label: 'A receber' },
            { id: 'pagar', label: 'A pagar' },
            { id: 'caixa', label: 'Caixa de hoje' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${tab === t.id ? 'gold-btn-3d' : 'text-[#A7ABB2]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'caixa' && (
          <GhostButton
            size="sm"
            disabled={closingCash}
            onClick={() => void handleCloseCashRegister()}
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />{' '}
            {closingCash ? 'Fechando caixa...' : 'Fechar caixa do dia'}
          </GhostButton>
        )}
      </div>

      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4 font-medium">Data</th>
                <th className="p-4 font-medium">Tipo</th>
                <th className="p-4 font-medium">Descrição</th>
                <th className="p-4 font-medium">Pagamento</th>
                <th className="p-4 font-medium">Status</th>
                <th className="p-4 font-medium text-right">Valor</th>
                <th className="p-4 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#8E939C]">
                    Nenhum lançamento encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                visible.map((t) => (
                  <tr key={t.id} className="hover:bg-[#FAF8F5]/3">
                    <td className="p-4 font-mono text-[#A7ABB2] tabular-nums">{formatDateBR(t.date)}</td>
                    <td className="p-4"><StatusText status={t.type} /></td>
                    <td className="p-4 text-[#FAF8F5]">
                      <p className="font-medium">{t.description}</p>
                      <p className="text-[11px] text-[#8E939C]">
                        {t.category}{t.expenseKind ? ` · ${t.expenseKind}` : ''}
                      </p>
                    </td>
                    <td className="p-4 text-[#C8CBD1]">{t.paymentMethod}</td>
                    <td className="p-4"><StatusText status={t.status} /></td>
                    <td className={`p-4 text-right font-mono font-semibold tabular-nums ${t.type === 'Entrada' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {t.type === 'Entrada' ? '+' : '-'}{formatBRL(t.amount)}
                    </td>
                    <td className="p-4 text-right whitespace-nowrap space-x-2">
                      {t.status === 'Pendente' && (
                        <button
                          onClick={() => updateTransaction(t.id, { status: 'Confirmado', accountType: 'Liquidado' })}
                          className="text-emerald-400 hover:underline cursor-pointer"
                        >
                          Baixar
                        </button>
                      )}
                      <button
                        onClick={() => openEdit(t)}
                        aria-label="Editar lançamento"
                        className="text-[#FAF8F5] hover:text-[#E2C675] cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4 inline" />
                      </button>
                      <button
                        onClick={() => setConfirmDelete(t)}
                        aria-label="Excluir lançamento"
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar lançamento financeiro' : 'Novo lançamento financeiro'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (form.amount <= 0) {
              pushToast('Valor inválido', 'Informe um valor maior que zero.', 'warning');
              return;
            }
            if (editing) updateTransaction(editing.id, form);
            else createTransaction(form as Omit<FinancialTransaction, 'id'>);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'Entrada' | 'Saída' })} className={inputClass}>
                <option value="Entrada">Entrada</option>
                <option value="Saída">Saída</option>
              </select>
            </Field>
            <Field label="Valor (R$)">
              <input type="number" min={0.01} step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Descrição">
            <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoria">
              <input required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Data">
              <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Forma de pagamento">
              <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })} className={inputClass}>
                {Array.from(new Set([...methodNames, form.paymentMethod])).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Field>
            <Field label="Classificação">
              <select
                value={form.accountType}
                onChange={(e) => {
                  const accountType = e.target.value as 'Pagar' | 'Receber' | 'Liquidado';
                  setForm({ ...form, accountType, status: accountType === 'Liquidado' ? 'Confirmado' : 'Pendente' });
                }}
                className={inputClass}
              >
                <option value="Liquidado">Liquidado</option>
                <option value="Receber">Conta a receber</option>
                <option value="Pagar">Conta a pagar</option>
              </select>
            </Field>
          </div>
          {form.type === 'Saída' && (
            <Field label="Natureza da despesa">
              <select
                value={form.expenseKind}
                onChange={(e) => setForm({ ...form, expenseKind: e.target.value as typeof form.expenseKind })}
                className={inputClass}
              >
                <option value="Fixa">Fixa</option>
                <option value="Variável">Variável</option>
                <option value="Comissão">Comissão</option>
                <option value="Fornecedor">Fornecedor</option>
              </select>
            </Field>
          )}
          <GoldButton fullWidth type="submit">{editing ? 'Salvar alterações' : 'Registrar lançamento'}</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteTransaction(confirmDelete.id);
        }}
        title="Excluir lançamento"
        message={`Deseja excluir o lançamento "${confirmDelete?.description}"?`}
      />
    </div>
  );
};

export const AdminPaymentsPage: React.FC = () => {
  const {
    paymentMethods,
    transactions,
    createPaymentMethod,
    updatePaymentMethod,
    deletePaymentMethod,
    pushToast,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'Todos' | 'Confirmado' | 'Pendente'>('Todos');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentMethodConfig | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PaymentMethodConfig | null>(null);
  const [form, setForm] = useState({
    method: '',
    description: '',
    feePercent: 0,
    instructions: '',
    usage: 'ambos' as PaymentMethodConfig['usage'],
    enabled: true,
  });

  const ledger = transactions.filter(
    (t) => t.type === 'Entrada' && (statusFilter === 'Todos' || t.status === statusFilter)
  );

  const openNew = () => {
    setEditing(null);
    setForm({
      method: '',
      description: '',
      feePercent: 0,
      instructions: '',
      usage: 'ambos',
      enabled: true,
    });
    setModalOpen(true);
  };

  const openEdit = (pm: PaymentMethodConfig) => {
    setEditing(pm);
    setForm({
      method: pm.method,
      description: pm.description || '',
      feePercent: pm.feePercent,
      instructions: pm.instructions,
      usage: pm.usage,
      enabled: pm.enabled,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const methodName = form.method.trim();
    if (!methodName) {
      pushToast('Nome obrigatório', 'Informe o nome da forma de pagamento.', 'warning');
      return;
    }
    if (editing) {
      updatePaymentMethod(editing.id, { ...form, method: methodName });
    } else {
      createPaymentMethod({ ...form, method: methodName });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Formas de Pagamento"
        subtitle="Cadastre, edite, ative ou desative os métodos exibidos na Loja e no Agendamento"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Nova forma de pagamento
          </GoldButton>
        }
      />

      <div className="p-3.5 rounded-2xl bg-[#12151B] border border-[#C9A449]/25 flex items-start gap-3 text-xs text-[#C8CBD1]">
        <AlertCircle className="w-4 h-4 text-[#E2C675] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Ambiente frontend sem integração bancária ou gateway externo. As opções ativas configuradas aqui refletem diretamente no checkout da Loja e do Agendamento, sem confirmação automática de pagamento.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {paymentMethods.map((pm) => (
          <div key={pm.id} className="surface-3d rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-serif text-[#FAF8F5] break-words">{pm.method}</h3>
                <StatusText status={pm.enabled ? 'Ativo' : 'Inativo'} />
              </div>
              <p className="text-[11px] font-medium text-[#C9A449]">{USAGE_LABELS[pm.usage] || 'Loja e Serviços'}</p>
              {pm.description && <p className="text-xs text-[#C8CBD1] break-words">{pm.description}</p>}
              {pm.instructions && <p className="text-xs text-[#8E939C] break-words">{pm.instructions}</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
              <span className="text-xs font-mono text-[#E2C675] tabular-nums">Taxa: {pm.feePercent}%</span>
              <div className="flex items-center gap-1.5">
                <GhostButton size="sm" onClick={() => updatePaymentMethod(pm.id, { enabled: !pm.enabled })}>
                  {pm.enabled ? 'Desativar' : 'Ativar'}
                </GhostButton>
                <GhostButton size="sm" onClick={() => openEdit(pm)}>
                  Editar
                </GhostButton>
                <GhostButton size="sm" variant="danger" onClick={() => setConfirmDelete(pm)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </GhostButton>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        {(['Todos', 'Confirmado', 'Pendente'] as const).map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              statusFilter === st ? 'gold-btn-3d' : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#A7ABB2]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4">Data</th>
                <th className="p-4">Descrição</th>
                <th className="p-4">Método</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6">
              {ledger.map((t) => (
                <tr key={t.id}>
                  <td className="p-4 font-mono text-[#A7ABB2] tabular-nums">{formatDateBR(t.date)}</td>
                  <td className="p-4 text-[#FAF8F5]">{t.description}</td>
                  <td className="p-4 text-[#C8CBD1]">{t.paymentMethod}</td>
                  <td className="p-4"><StatusText status={t.status} /></td>
                  <td className="p-4 text-right font-mono text-[#E2C675] tabular-nums">{formatBRL(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar forma de pagamento' : 'Nova forma de pagamento'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Nome da forma de pagamento">
            <input
              required
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
              placeholder="Ex: Pix, Cartão de crédito, Vale-presente"
              className={inputClass}
            />
          </Field>
          <Field label="Descrição curta (opcional)">
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Ex: Aceito no balcão em até 3x"
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Onde aceitar">
              <select
                value={form.usage}
                onChange={(e) => setForm({ ...form, usage: e.target.value as PaymentMethodConfig['usage'] })}
                className={inputClass}
              >
                <option value="ambos">Loja e Serviços</option>
                <option value="loja">Somente Loja</option>
                <option value="servicos">Somente Serviços</option>
              </select>
            </Field>
            <Field label="Taxa estimada (%)">
              <input
                type="number"
                min={0}
                max={30}
                step="0.01"
                value={form.feePercent}
                onChange={(e) => setForm({ ...form, feePercent: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Instruções para o cliente / recepção">
            <textarea
              rows={2}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder="Ex: Pagamento realizado presencialmente na recepção."
              className={inputClass}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              className="accent-[#C9A449]"
            />
            Forma de pagamento ativa
          </label>
          <GoldButton fullWidth type="submit">Salvar forma de pagamento</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deletePaymentMethod(confirmDelete.id);
        }}
        title="Excluir forma de pagamento"
        message={`Deseja excluir "${confirmDelete?.method}" das configurações de pagamento?`}
      />
    </div>
  );
};

export const AdminPromotionsPage: React.FC = () => {
  const { coupons, createCoupon, updateCoupon, deleteCoupon } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PromotionCoupon | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PromotionCoupon | null>(null);
  const [form, setForm] = useState({
    code: '',
    title: '',
    description: '',
    discountType: 'percent' as 'percent' | 'fixed',
    value: 15,
    minPurchase: 100,
    validUntil: '2026-12-31',
    active: true,
    bannerTone: 'gold' as 'gold' | 'obsidian' | 'champagne',
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      code: '',
      title: '',
      description: '',
      discountType: 'percent',
      value: 15,
      minPurchase: 100,
      validUntil: '2026-12-31',
      active: true,
      bannerTone: 'gold',
    });
    setModalOpen(true);
  };

  const openEdit = (c: PromotionCoupon) => {
    setEditing(c);
    setForm({
      code: c.code,
      title: c.title,
      description: c.description,
      discountType: c.discountType,
      value: c.value,
      minPurchase: c.minPurchase,
      validUntil: c.validUntil,
      active: c.active,
      bannerTone: c.bannerTone,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestão de Promoções"
        subtitle="Crie, edite, pause ou exclua cupons exibidos na área pública e aplicáveis na sacola"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Criar cupom
          </GoldButton>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {coupons.map((c) => (
          <div key={c.id} className="surface-3d rounded-3xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-[#E2C675] tracking-widest">{c.code}</span>
                <StatusText status={c.active ? 'Ativo' : 'Inativo'} />
              </div>
              <h3 className="text-lg font-serif text-[#FAF8F5]">{c.title}</h3>
              <p className="text-xs text-[#A7ABB2]">{c.description}</p>
              <p className="text-[11px] text-[#8E939C] font-mono tabular-nums">
                {c.discountType === 'percent' ? `${c.value}%` : formatBRL(c.value)} · Mín. {formatBRL(c.minPurchase)} · Até {formatDateBR(c.validUntil)}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
              <GhostButton size="sm" onClick={() => updateCoupon(c.id, { active: !c.active })}>
                {c.active ? 'Pausar' : 'Ativar'}
              </GhostButton>
              <div className="flex items-center gap-2">
                <GhostButton size="sm" onClick={() => openEdit(c)}>Editar</GhostButton>
                <GhostButton size="sm" variant="danger" onClick={() => setConfirmDelete(c)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </GhostButton>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar promoção / cupom' : 'Criar nova promoção / cupom'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const payload = { ...form, code: form.code.trim().toUpperCase() };
            if (editing) updateCoupon(editing.id, payload);
            else createCoupon(payload);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Código">
              <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="VIP20" className={`${inputClass} font-mono uppercase`} />
            </Field>
            <Field label="Validade">
              <input type="date" required value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Título da oferta">
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Descrição">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Tipo">
              <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'percent' | 'fixed' })} className={inputClass}>
                <option value="percent">%</option>
                <option value="fixed">R$</option>
              </select>
            </Field>
            <Field label="Valor">
              <input type="number" min={1} value={form.value} onChange={(e) => setForm({ ...form, value: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Mínimo (R$)">
              <input type="number" min={0} value={form.minPurchase} onChange={(e) => setForm({ ...form, minPurchase: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <GoldButton fullWidth type="submit">{editing ? 'Salvar cupom' : 'Publicar cupom'}</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteCoupon(confirmDelete.id);
        }}
        title="Excluir cupom"
        message={`Deseja excluir o cupom "${confirmDelete?.code}"?`}
      />
    </div>
  );
};

export const AdminReportsPage: React.FC = () => {
  const { appointments, clients, professionals, services, products, transactions, paymentMethods, pushToast } = useApp();
  const [reportTab, setReportTab] = useState<'faturamento' | 'despesas' | 'agendamentos' | 'clientes' | 'profissionais' | 'servicos' | 'produtos'>('faturamento');

  const paymentBreakdown = useMemo(() => {
    const names = Array.from(
      new Set([
        ...paymentMethods.map((pm) => pm.method),
        ...transactions.filter((t) => t.type === 'Entrada').map((t) => t.paymentMethod),
      ])
    );
    return names
      .map((method) => ({
        name: method,
        value: transactions
          .filter((t) => t.type === 'Entrada' && t.paymentMethod === method)
          .reduce((acc, t) => acc + t.amount, 0),
      }))
      .filter((entry) => entry.value > 0);
  }, [paymentMethods, transactions]);

  const revenueSeries = useMemo(
    () => buildMonthlyRevenueSeries(transactions, appointments),
    [transactions, appointments]
  );

  const exportCSV = () => {
    const rows = [
      ['Mês', 'Faturamento', 'Despesas', 'Atendimentos'],
      ...revenueSeries.map((r) => [r.month, r.faturamento, r.despesas, r.atendimentos]),
    ];
    const csv = rows.map((r) => r.join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-${reportTab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Relatório exportado', `Arquivo relatorio-${reportTab}.csv gerado.`, 'success');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Central de Relatórios"
        subtitle="Análise consolidada por módulo com gráficos baseados nos registros reais e exportação CSV"
        action={
          <GoldButton size="sm" onClick={exportCSV}>
            <Download className="w-4 h-4" /> Exportar CSV
          </GoldButton>
        }
      />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {([
          { id: 'faturamento', label: 'Faturamento' },
          { id: 'despesas', label: 'Despesas' },
          { id: 'agendamentos', label: 'Agendamentos' },
          { id: 'clientes', label: 'Clientes' },
          { id: 'profissionais', label: 'Profissionais' },
          { id: 'servicos', label: 'Serviços' },
          { id: 'produtos', label: 'Produtos' },
        ] as const).map((t) => (
          <button
            key={t.id}
            onClick={() => setReportTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer ${
              reportTab === t.id ? 'gold-btn-3d' : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#A7ABB2]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        <div className="surface-3d rounded-3xl p-4 sm:p-5 space-y-3 min-w-0">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Evolução no semestre</h3>
          <div className="h-60 min-w-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(250,248,245,0.06)" />
                <XAxis dataKey="month" stroke="#8E939C" fontSize={12} />
                <YAxis stroke="#8E939C" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey={reportTab === 'despesas' ? 'despesas' : reportTab === 'agendamentos' ? 'atendimentos' : 'faturamento'}
                  fill="#C9A449"
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-3d rounded-3xl p-4 sm:p-5 space-y-3 min-w-0">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Distribuição por forma de pagamento</h3>
          {paymentBreakdown.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-[#8E939C]">
              Nenhuma entrada registrada ainda.
            </div>
          ) : (
            <div className="h-60 min-w-0 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentBreakdown} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={2}>
                    {paymentBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={GOLD_COLORS[idx % GOLD_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatBRL(Number(v ?? 0))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="surface-3d rounded-3xl p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-center font-mono tabular-nums">
        <div>
          <p className="text-[11px] font-sans text-[#8E939C]">Agendamentos</p>
          <p className="text-xl text-[#E2C675] font-semibold mt-1">{appointments.length}</p>
        </div>
        <div>
          <p className="text-[11px] font-sans text-[#8E939C]">Clientes</p>
          <p className="text-xl text-[#FAF8F5] font-semibold mt-1">{clients.length}</p>
        </div>
        <div>
          <p className="text-[11px] font-sans text-[#8E939C]">Profissionais</p>
          <p className="text-xl text-[#FAF8F5] font-semibold mt-1">{professionals.length}</p>
        </div>
        <div>
          <p className="text-[11px] font-sans text-[#8E939C]">Serviços</p>
          <p className="text-xl text-[#FAF8F5] font-semibold mt-1">{services.length}</p>
        </div>
        <div>
          <p className="text-[11px] font-sans text-[#8E939C]">Produtos</p>
          <p className="text-xl text-[#FAF8F5] font-semibold mt-1">{products.length}</p>
        </div>
      </div>
    </div>
  );
};

export const AdminUsersPage: React.FC = () => {
  const { adminUsers, createAdminUser, updateAdminUser, deleteAdminUser } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminUser | null>(null);
  const [form, setForm] = useState({ name: '', email: '', role: 'Recepcionista' as AdminRole, active: true });

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', email: '', role: 'Recepcionista', active: true });
    setModalOpen(true);
  };

  const openEdit = (u: AdminUser) => {
    setEditing(u);
    setForm({ name: u.name, email: u.email, role: u.role, active: u.active });
    setModalOpen(true);
  };

  const matrix = [
    { role: 'Proprietário', access: 'Acesso total a todas as áreas, financeiro, usuários e configurações.' },
    { role: 'Gerente', access: 'Gestão operacional, agenda geral, equipe, estoque e relatórios.' },
    { role: 'Recepcionista', access: 'Clientes, agendamentos, caixa diário e vendas de produtos.' },
    { role: 'Profissional', access: 'Somente sua própria agenda, clientes, atendimentos, comissões e metas.' },
    { role: 'Cliente', access: 'Apenas seus dados, agendamentos, histórico, carrinho e cupons.' },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Usuários & Permissões"
        subtitle="Gerenciamento de acessos do painel administrativo e matriz por perfil"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Adicionar usuário
          </GoldButton>
        }
      />

      <AdminSupabaseAccountsCard />

      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4">Usuário</th>
                <th className="p-4">Perfil</th>
                <th className="p-4">Último acesso</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6">
              {adminUsers.map((u) => (
                <tr key={u.id}>
                  <td className="p-4">
                    <p className="text-[#FAF8F5] font-medium">{u.name}</p>
                    <p className="text-[11px] text-[#8E939C]">{u.email}</p>
                  </td>
                  <td className="p-4 text-[#E2C675] font-medium">{u.role}</td>
                  <td className="p-4 text-[#A7ABB2]">{u.lastAccess}</td>
                  <td className="p-4"><StatusText status={u.active ? 'Ativo' : 'Inativo'} /></td>
                  <td className="p-4 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={() => openEdit(u)}
                      className="text-[#FAF8F5] hover:text-[#E2C675] cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => updateAdminUser(u.id, { active: !u.active })}
                      className="text-[#E2C675] hover:underline cursor-pointer"
                    >
                      {u.active ? 'Desativar' : 'Ativar'}
                    </button>
                    {u.role !== 'Proprietário' && (
                      <button onClick={() => setConfirmDelete(u)} className="text-red-400 cursor-pointer" aria-label="Excluir usuário">
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="surface-3d rounded-3xl p-5 space-y-3">
        <h3 className="text-lg font-serif text-[#FAF8F5] flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#C9A449]" /> Matriz de acessos por perfil
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {matrix.map((m) => (
            <div key={m.role} className="p-4 rounded-2xl bg-[#0B0E12] border border-[#FAF8F5]/8">
              <p className="text-sm font-serif text-[#E2C675]">{m.role}</p>
              <p className="text-xs text-[#A7ABB2] mt-1 leading-relaxed">{m.access}</p>
            </div>
          ))}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar usuário administrativo' : 'Novo usuário administrativo'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) updateAdminUser(editing.id, form);
            else createAdminUser(form);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <Field label="Nome completo">
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="E-mail">
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Perfil">
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AdminRole })} className={inputClass}>
              <option value="Proprietário">Proprietário</option>
              <option value="Gerente">Gerente</option>
              <option value="Recepcionista">Recepcionista</option>
            </select>
          </Field>
          <GoldButton fullWidth type="submit">{editing ? 'Salvar alterações' : 'Criar usuário'}</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteAdminUser(confirmDelete.id);
        }}
        title="Excluir usuário"
        message={`Deseja remover o usuário "${confirmDelete?.name}"?`}
      />
    </div>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { settings, updateSettings, resetDemoData } = useApp();
  const [form, setForm] = useState(settings);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="max-w-4xl space-y-6">
      <SectionHeader
        title="Configurações Gerais"
        subtitle="Identidade visual, dados do salão, loja/sacola, horários e políticas de atendimento"
        action={
          <GhostButton size="sm" variant="danger" onClick={() => setConfirmReset(true)}>
            <RotateCcw className="w-4 h-4" /> Restaurar demo
          </GhostButton>
        }
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateSettings(form);
        }}
        className="space-y-5"
      >
        <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Identidade & Logotipo</h3>
          <ImageUploadWidget
            label="Logotipo personalizado (opcional)"
            currentPreview={form.logoDataUrl}
            onSelectSingle={(url) => setForm({ ...form, logoDataUrl: url })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nome do salão">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Subtítulo / Slogan">
              <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className={inputClass} />
            </Field>
          </div>
        </div>

        <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Endereço, Horários & Contato</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Endereço">
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Bairro">
              <input value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Cidade / Estado">
              <input value={form.cityState} onChange={(e) => setForm({ ...form, cityState: e.target.value })} className={inputClass} />
            </Field>
            <Field label="E-mail institucional">
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Telefone">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="WhatsApp">
              <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Seg a Sex">
              <input value={form.hoursWeek} onChange={(e) => setForm({ ...form, hoursWeek: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Sábado">
              <input value={form.hoursSaturday} onChange={(e) => setForm({ ...form, hoursSaturday: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Domingo">
              <input value={form.hoursSunday} onChange={(e) => setForm({ ...form, hoursSunday: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Antecedência mínima de agendamento (horas)">
              <input
                type="number"
                min={0}
                value={form.bookingAdvanceHours}
                onChange={(e) => setForm({ ...form, bookingAdvanceHours: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
            <Field label="Instagram">
              <input value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Facebook">
              <input value={form.facebook} onChange={(e) => setForm({ ...form, facebook: e.target.value })} className={inputClass} />
            </Field>
            <Field label="TikTok">
              <input value={form.tiktok} onChange={(e) => setForm({ ...form, tiktok: e.target.value })} className={inputClass} />
            </Field>
          </div>
        </div>

        <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Loja, Sacola & Pedidos</h3>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input
              type="checkbox"
              checked={form.cartEnabled !== false}
              onChange={(e) => setForm({ ...form, cartEnabled: e.target.checked })}
              className="accent-[#C9A449]"
            />
            Habilitar finalização de pedidos pela sacola da loja
          </label>
          <Field label="Aviso exibido na sacola / instruções de retirada">
            <textarea
              rows={2}
              value={form.orderNotes || ''}
              onChange={(e) => setForm({ ...form, orderNotes: e.target.value })}
              placeholder="Ex: Retire seus produtos na recepção do salão em até 48h."
              className={inputClass}
            />
          </Field>
        </div>

        <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Políticas & Notificações</h3>
          <Field label="Tempo de bloqueio por inatividade (minutos)">
            <input
              type="number"
              min={2}
              max={120}
              value={form.idleTimeoutMinutes ?? 15}
              onChange={(e) =>
                setForm({
                  ...form,
                  idleTimeoutMinutes: Math.min(120, Math.max(2, Number(e.target.value) || 15)),
                })
              }
              className={`${inputClass} sm:max-w-[200px]`}
            />
          </Field>
          <Field label="Política de cancelamento e reagendamento">
            <textarea rows={3} value={form.cancellationPolicy} onChange={(e) => setForm({ ...form, cancellationPolicy: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex flex-wrap gap-5 text-xs text-[#C8CBD1]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.autoConfirmBooking} onChange={(e) => setForm({ ...form, autoConfirmBooking: e.target.checked })} className="accent-[#C9A449]" />
              Confirmar agendamentos automaticamente
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.notifyWhatsapp} onChange={(e) => setForm({ ...form, notifyWhatsapp: e.target.checked })} className="accent-[#C9A449]" />
              Notificações via WhatsApp
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.notifyEmail} onChange={(e) => setForm({ ...form, notifyEmail: e.target.checked })} className="accent-[#C9A449]" />
              Notificações por e-mail
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <GoldButton type="submit" size="lg">Salvar configurações</GoldButton>
        </div>
      </form>

      <AdminSupabaseSyncSection />

      <ConfirmModal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetDemoData}
        title="Restaurar dados iniciais"
        message="Todas as alterações locais serão substituídas pelos dados iniciais de demonstração. Deseja continuar?"
        confirmLabel="Restaurar"
      />
    </div>
  );
};
