// 卡罗尼亚帝国年度税务系统：每年 1 月征收人头税、阶梯所得税、多套房产税与战时苛捐附加税。
// 贵族与皇族在 1920.02 前享有封建免人头税特权；欠税记入滞纳金并在长期违约时触发债奴判定。

import { BANK_LIST, BankAccounts, isBankLiquidated } from './bank';
import { adjustForCpi } from './cpi';
import { isSovietEra } from './historicalEvents';
import type { ClassId } from './lineage';
import { loadStored, saveStored } from './storage';

/** 税务状态本地存档键 */
export const TAX_STATE_KEY = 'amigo_tax_state';

/** 各阶层年度基础人头税（1870 基准，奴隶与乞丐免征；贵族与皇族在帝国时期免征） */
export const POLL_TAX_BY_CLASS: Record<ClassId, number> = {
  slave: 0,
  beggar: 0,
  commoner: 120,
  modest: 400,
  middle: 1_200,
  merchant: 4_000,
  noble: 0,
  royal: 0,
};

/** 阶梯所得税档位（按上一年度应税总收入分段累进） */
export const INCOME_TAX_BRACKETS: ReadonlyArray<{ upTo: number; rate: number }> = [
  { upTo: 15_000, rate: 0 },
  { upTo: 45_000, rate: 0.05 },
  { upTo: 120_000, rate: 0.1 },
  { upTo: Infinity, rate: 0.18 },
];

/** 多套房产税率：首套自住房免征，第 2 套 0.5%/年，第 3 套及以上 1.0%/年 */
export const SECOND_PROPERTY_TAX_RATE = 0.005;
export const EXTRA_PROPERTY_TAX_RATE = 0.01;

/** 逾期税款年滞纳金比例与声望惩罚 */
export const TAX_ARREARS_PENALTY_RATE = 0.2;
export const TAX_ARREARS_REP_PENALTY = -2;

/** 单年税单明细 */
export interface TaxBill {
  year: number;
  taxableIncome: number;
  pollTax: number;
  incomeTax: number;
  propertyTax: number;
  surtaxRate: number;
  surtax: number;
  penalty: number;
  totalDue: number;
  paidFromCash: number;
  paidFromDeposit: number;
  unpaidAdded: number;
}

/** 持久化的税务账户状态 */
export interface TaxState {
  /** 本自然年度已累计的应税收入（工资、童工、房租、马场分红） */
  ytdIncome: number;
  /** 累计未结清欠税额 */
  arrears: number;
  /** 连续存在欠税的月数（结清后归零） */
  arrearsMonths: number;
  /** 最近一份年度税单 */
  lastBill: TaxBill | null;
  /** 历史税单记录（按年份倒序，最多保留 12 份） */
  history: TaxBill[];
}

export const EMPTY_TAX_STATE: TaxState = {
  ytdIncome: 0,
  arrears: 0,
  arrearsMonths: 0,
  lastBill: null,
  history: [],
};

/** 规范化税务存档数据 */
export const sanitizeTaxState = (raw: unknown): TaxState => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_TAX_STATE };
  }
  const obj = raw as Partial<TaxState>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const history = Array.isArray(obj.history) ? (obj.history.slice(0, 12) as TaxBill[]) : [];
  return {
    ytdIncome: num(obj.ytdIncome),
    arrears: num(obj.arrears),
    arrearsMonths: num(obj.arrearsMonths),
    lastBill: obj.lastBill && typeof obj.lastBill === 'object' ? (obj.lastBill as TaxBill) : (history[0] ?? null),
    history,
  };
};

export const loadTaxState = (): TaxState => sanitizeTaxState(loadStored<unknown>(TAX_STATE_KEY, EMPTY_TAX_STATE));

export const saveTaxState = (state: TaxState): void => saveStored(TAX_STATE_KEY, sanitizeTaxState(state));

/** 计算历史年份的帝国苛捐与战时附加税率 */
export const imperialSurtaxRate = (year: number, month = 1): number => {
  if (isSovietEra(year, month)) {
    return 0.1;
  }
  if (year >= 1914) {
    return 0.25;
  }
  if (year >= 1880) {
    return 0.1;
  }
  if (year >= 1878) {
    return 0.05;
  }
  return 0;
};

/** 按分段超额累进计算年度所得税 */
export const calculateProgressiveIncomeTax = (annualIncome: number): number => {
  const income = Math.max(0, annualIncome);
  let tax = 0;
  let prevCap = 0;
  for (const bracket of INCOME_TAX_BRACKETS) {
    if (income <= prevCap) {
      break;
    }
    const slice = Math.min(income, bracket.upTo) - prevCap;
    tax += slice * bracket.rate;
    prevCap = bracket.upTo;
  }
  return Math.round(tax);
};

/** 计算年度多套房产税（免征主居所，其余房产按估值升序依次适用 0.5% 与 1.0%） */
export const calculatePropertyTax = (
  properties: ReadonlyArray<{ currentValue?: number; purchasePrice?: number; isPrimaryResidence?: boolean }>,
): number => {
  const nonPrimary = properties
    .filter((p) => !p.isPrimaryResidence)
    .map((p) => Math.max(0, p.currentValue || p.purchasePrice || 0))
    .sort((a, b) => a - b);

  let total = 0;
  nonPrimary.forEach((value, idx) => {
    const rate = idx === 0 ? SECOND_PROPERTY_TAX_RATE : EXTRA_PROPERTY_TAX_RATE;
    total += Math.round(value * rate);
  });
  return total;
};

/** 估算下一年度税单（供税单界面预览，不修改状态） */
export const previewAnnualTax = (params: {
  classId: string;
  age: number;
  year: number;
  month: number;
  annualIncome: number;
  properties: ReadonlyArray<{ currentValue?: number; purchasePrice?: number; isPrimaryResidence?: boolean }>;
  arrears: number;
}) => {
  const exemptMinor = params.age < 16;
  const pollBase = exemptMinor ? 0 : (POLL_TAX_BY_CLASS[params.classId as ClassId] ?? POLL_TAX_BY_CLASS.commoner);
  const pollTax = adjustForCpi(pollBase, params.year, params.month);
  const incomeTax = params.classId === 'slave' ? 0 : calculateProgressiveIncomeTax(params.annualIncome);
  const propertyTax = params.classId === 'slave' ? 0 : calculatePropertyTax(params.properties);
  const surtaxRate = imperialSurtaxRate(params.year, params.month);
  const subtotal = pollTax + incomeTax + propertyTax;
  const surtax = Math.round(subtotal * surtaxRate);
  const penalty = params.arrears > 0 ? Math.round(params.arrears * TAX_ARREARS_PENALTY_RATE) : 0;
  const totalDue = subtotal + surtax + penalty;
  return { pollTax, incomeTax, propertyTax, surtaxRate, surtax, penalty, totalDue };
};

/** 从未清算银行账户依次划扣存款以补缴税款 */
const deductTaxFromDeposits = (
  accounts: BankAccounts,
  needed: number,
  year: number,
  month: number,
): { accounts: BankAccounts; paid: number } => {
  let remaining = Math.max(0, needed);
  if (remaining <= 0) {
    return { accounts, paid: 0 };
  }
  const time = `${year}.${month < 10 ? `0${month}` : month}`;
  let paid = 0;
  const next: BankAccounts = { ...accounts };

  for (const bank of BANK_LIST) {
    if (remaining <= 0) {
      break;
    }
    const acc = next[bank.id];
    if (!acc || !acc.opened || acc.closed || isBankLiquidated(bank.id, year, month) || acc.deposit <= 0) {
      continue;
    }
    const take = Math.min(acc.deposit, remaining);
    remaining -= take;
    paid += take;
    next[bank.id] = {
      ...acc,
      deposit: acc.deposit - take,
      transactions: [
        {
          id: `tax_${bank.id}_${time}_${take}`,
          type: 'withdraw' as const,
          title: '帝国税务划扣',
          amount: -take,
          time,
        },
        ...acc.transactions,
      ].slice(0, 200),
    };
  }
  return { accounts: paid > 0 ? next : accounts, paid };
};

/** 年度税款结算结果 */
export interface TaxSettlementResult {
  state: TaxState;
  bankAccounts: BankAccounts;
  cashPaid: number;
  depositPaid: number;
  repDelta: number;
  bill: TaxBill | null;
}

/**
 * 推进单月税务记账：每月累计应税收入；每年 1 月结算上一年度税单，优先扣现金再扣存款，不足部分转为欠税。
 */
export const settleMonthlyTax = (input: {
  taxState: TaxState;
  monthlyTaxableIncome: number;
  classId: string;
  age: number;
  year: number;
  month: number;
  cash: number;
  bankAccounts: BankAccounts;
  properties: ReadonlyArray<{ currentValue?: number; purchasePrice?: number; isPrimaryResidence?: boolean }>;
}): TaxSettlementResult => {
  const accumulatedIncome = input.taxState.ytdIncome + Math.max(0, Math.round(input.monthlyTaxableIncome));

  // 非 1 月只累计收入并追踪现有欠税拖欠月数
  if (input.month !== 1) {
    return {
      state: {
        ...input.taxState,
        ytdIncome: accumulatedIncome,
        arrearsMonths: input.taxState.arrears > 0 ? input.taxState.arrearsMonths + 1 : 0,
      },
      bankAccounts: input.bankAccounts,
      cashPaid: 0,
      depositPaid: 0,
      repDelta: 0,
      bill: null,
    };
  }

  const calc = previewAnnualTax({
    classId: input.classId,
    age: input.age,
    year: input.year,
    month: input.month,
    annualIncome: accumulatedIncome,
    properties: input.properties,
    arrears: input.taxState.arrears,
  });

  const dueWithArrears = calc.totalDue + input.taxState.arrears;
  if (dueWithArrears <= 0) {
    return {
      state: {
        ...input.taxState,
        ytdIncome: 0,
        arrears: 0,
        arrearsMonths: 0,
      },
      bankAccounts: input.bankAccounts,
      cashPaid: 0,
      depositPaid: 0,
      repDelta: 0,
      bill: null,
    };
  }

  const availableCash = Math.max(0, input.cash);
  const paidFromCash = Math.min(availableCash, dueWithArrears);
  const afterCash = dueWithArrears - paidFromCash;
  const depositDeduction = deductTaxFromDeposits(input.bankAccounts, afterCash, input.year, input.month);
  const remainingUnpaid = Math.max(0, afterCash - depositDeduction.paid);
  const unpaidAdded = Math.max(0, remainingUnpaid - input.taxState.arrears);

  const bill: TaxBill = {
    year: input.year,
    taxableIncome: accumulatedIncome,
    pollTax: calc.pollTax,
    incomeTax: calc.incomeTax,
    propertyTax: calc.propertyTax,
    surtaxRate: calc.surtaxRate,
    surtax: calc.surtax,
    penalty: calc.penalty,
    totalDue: calc.totalDue,
    paidFromCash,
    paidFromDeposit: depositDeduction.paid,
    unpaidAdded,
  };

  const nextHistory = [bill, ...input.taxState.history].slice(0, 12);
  return {
    state: {
      ytdIncome: 0,
      arrears: remainingUnpaid,
      arrearsMonths: remainingUnpaid > 0 ? input.taxState.arrearsMonths + 1 : 0,
      lastBill: bill,
      history: nextHistory,
    },
    bankAccounts: depositDeduction.accounts,
    cashPaid: paidFromCash,
    depositPaid: depositDeduction.paid,
    repDelta: remainingUnpaid > 0 ? TAX_ARREARS_REP_PENALTY : 0,
    bill,
  };
};

/** 玩家在税单界面手动补缴欠税 */
export const payTaxArrears = (
  state: TaxState,
  amount: number,
): { state: TaxState; paid: number } => {
  const paid = Math.max(0, Math.min(state.arrears, Math.floor(amount)));
  if (paid <= 0) {
    return { state, paid: 0 };
  }
  const nextArrears = state.arrears - paid;
  return {
    paid,
    state: {
      ...state,
      arrears: nextArrears,
      arrearsMonths: nextArrears > 0 ? state.arrearsMonths : 0,
    },
  };
};
