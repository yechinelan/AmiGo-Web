// 玩家自身奴籍与债奴系统：管理奴隶出身或欠债抵奴时的主人抽成、攒钱赎身、冒险逃亡与 1920.02 时代解放。

import { BANK_LIST, BankAccounts, currentRateEvent, totalsOf } from './bank';
import { adjustForCpi } from './cpi';
import { isSovietEra } from './historicalEvents';
import { loadStored, saveStored } from './storage';
import { SLAVE_PRICE } from './vehicles';

/** 自身奴籍与债务违约状态本地存档键 */
export const SLAVE_STATUS_KEY = 'amigo_slave_status';

/** 奴籍角色打工或做童工时被主人抽取的收入比例（保留 35% 作私房钱） */
export const SLAVE_MASTER_CUT = 0.65;

/** 逃亡基础成功率与动乱年份成功率 */
export const SELF_ESCAPE_CHANCE = 0.35;
export const SELF_ESCAPE_CHANCE_EVENT = 0.65;
/** 逃亡失败所受鞭刑健康损耗与冷却月数 */
export const SELF_ESCAPE_FAIL_HEALTH = 15;
export const SELF_ESCAPE_COOLDOWN_MONTHS = 6;
/** 逃亡成功后留下的逃奴前科年限 */
export const SELF_ESCAPE_RECORD_YEARS = 5;

/** 欠债/欠税持续无力偿还达到该月数后判处债奴 */
export const DEBT_SLAVERY_MONTHS = 12;
/** 仅欠税时触发债奴违约计数的最低欠税门槛，避免小额人头税导致百倍赎身债额 */
export const DEBT_SLAVERY_MIN_TAX_ARREARS = 2_000;
/** 债奴赎身债额上下限 */
export const MIN_REDEMPTION_PRICE = SLAVE_PRICE;
export const MAX_REDEMPTION_PRICE = 200_000;

export const CRIME_FUGITIVE_SLAVE = '逃奴脱籍';

/** 持久化的奴籍与违约计数状态 */
export interface SlaveStatus {
  /** 1870 基准赎身价（实际赎身随 CPI 折算） */
  redemptionPrice: number;
  /** 奴籍来源 */
  reason: 'birth' | 'debt';
  /** 逃亡失败后的冷却月数 */
  escapeCooldownMonths: number;
  /** 非奴籍时的连续资不抵债违约月数 */
  debtDefaultMonths: number;
}

export const DEFAULT_SLAVE_STATUS: SlaveStatus = {
  redemptionPrice: MIN_REDEMPTION_PRICE,
  reason: 'birth',
  escapeCooldownMonths: 0,
  debtDefaultMonths: 0,
};

/** 规范化奴籍状态存档 */
export const sanitizeSlaveStatus = (raw: unknown): SlaveStatus => {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SLAVE_STATUS };
  }
  const obj = raw as Partial<SlaveStatus>;
  const redemptionPrice =
    typeof obj.redemptionPrice === 'number' && Number.isFinite(obj.redemptionPrice) && obj.redemptionPrice >= MIN_REDEMPTION_PRICE
      ? Math.min(MAX_REDEMPTION_PRICE, Math.round(obj.redemptionPrice))
      : MIN_REDEMPTION_PRICE;
  return {
    redemptionPrice,
    reason: obj.reason === 'debt' ? 'debt' : 'birth',
    escapeCooldownMonths:
      typeof obj.escapeCooldownMonths === 'number' && obj.escapeCooldownMonths > 0 ? Math.floor(obj.escapeCooldownMonths) : 0,
    debtDefaultMonths:
      typeof obj.debtDefaultMonths === 'number' && obj.debtDefaultMonths > 0 ? Math.floor(obj.debtDefaultMonths) : 0,
  };
};

export const loadSlaveStatus = (): SlaveStatus => sanitizeSlaveStatus(loadStored<unknown>(SLAVE_STATUS_KEY, DEFAULT_SLAVE_STATUS));

export const saveSlaveStatus = (status: SlaveStatus): void => saveStored(SLAVE_STATUS_KEY, sanitizeSlaveStatus(status));

/** 计算奴籍角色被主人抽成后实际到手的月收入（至少保留 1 ₽） */
export const applySlaveWageCut = (grossWage: number): { netWage: number; masterCut: number } => {
  const gross = Math.max(0, Math.round(grossWage));
  if (gross <= 0) {
    return { netWage: 0, masterCut: 0 };
  }
  const masterCut = Math.floor(gross * SLAVE_MASTER_CUT);
  return { netWage: Math.max(1, gross - masterCut), masterCut };
};

/** 计算当前年份实际需要支付的赎身金额（按物价指数折算） */
export const currentRedemptionCost = (status: SlaveStatus, year: number, month = 1): number =>
  adjustForCpi(status.redemptionPrice, year, month);

/** 计算当前年份的逃亡成功率（动乱年份大幅提高） */
export const selfEscapeChance = (year: number): number =>
  currentRateEvent(year) ? SELF_ESCAPE_CHANCE_EVENT : SELF_ESCAPE_CHANCE;

/** 尝试逃亡的结果 */
export type SelfEscapeResult =
  | { ok: false; reason: 'cooldown'; cooldownMonths: number }
  | { ok: true; escaped: true; chance: number }
  | { ok: true; escaped: false; chance: number; healthLoss: number; nextStatus: SlaveStatus };

/** 结算一次冒险逃亡 */
export const resolveSelfEscape = (
  status: SlaveStatus,
  year: number,
  rng: () => number = Math.random,
): SelfEscapeResult => {
  if (status.escapeCooldownMonths > 0) {
    return { ok: false, reason: 'cooldown', cooldownMonths: status.escapeCooldownMonths };
  }
  const chance = selfEscapeChance(year);
  if (rng() < chance) {
    return { ok: true, escaped: true, chance };
  }
  return {
    ok: true,
    escaped: false,
    chance,
    healthLoss: SELF_ESCAPE_FAIL_HEALTH,
    nextStatus: {
      ...status,
      escapeCooldownMonths: SELF_ESCAPE_COOLDOWN_MONTHS,
    },
  };
};

/** 清零全部银行贷款（贬为债奴抵债时调用） */
const clearAllBankLoans = (accounts: BankAccounts, year: number, month: number): { accounts: BankAccounts; cleared: number } => {
  let cleared = 0;
  const time = `${year}.${month < 10 ? `0${month}` : month}`;
  const next: BankAccounts = { ...accounts };
  for (const bank of BANK_LIST) {
    const acc = next[bank.id];
    if (!acc || acc.loan <= 0) {
      continue;
    }
    cleared += acc.loan;
    next[bank.id] = {
      ...acc,
      loan: 0,
      transactions: [
        {
          id: `debtslave_${bank.id}_${time}`,
          type: 'repay' as const,
          title: '抵债为奴核销欠款',
          amount: 0,
          time,
        },
        ...acc.transactions,
      ].slice(0, 200),
    };
  }
  return { accounts: cleared > 0 ? next : accounts, cleared };
};

/** 债务违约与债奴月度检查结果 */
export interface DebtSlaveryCheckResult {
  status: SlaveStatus;
  enslaved: boolean;
  bankAccounts: BankAccounts;
  clearedLoan: number;
  clearedTaxArrears: number;
}

/**
 * 每月推进奴籍逃亡冷却，并在帝国时期（1920.02 前）检查普通成年人是否因长期资不抵债沦为债奴。
 * 贵族与皇族免疫债奴惩罚。
 */
export const stepSlaveAndDebtStatus = (input: {
  status: SlaveStatus;
  classId: string;
  age: number;
  year: number;
  month: number;
  cash: number;
  bankAccounts: BankAccounts;
  hasOwnedProperties: boolean;
  capitalizedInterest: number;
  taxArrears: number;
}): DebtSlaveryCheckResult => {
  if (input.classId === 'slave') {
    const nextCooldown = Math.max(0, input.status.escapeCooldownMonths - 1);
    return {
      status: {
        ...input.status,
        escapeCooldownMonths: nextCooldown,
        debtDefaultMonths: 0,
      },
      enslaved: false,
      bankAccounts: input.bankAccounts,
      clearedLoan: 0,
      clearedTaxArrears: 0,
    };
  }

  // 1920.02 后废除债奴；未成年、贵族与皇族免疫债奴
  if (isSovietEra(input.year, input.month) || input.age < 18 || input.classId === 'noble' || input.classId === 'royal') {
    return {
      status: input.status.debtDefaultMonths > 0 ? { ...input.status, debtDefaultMonths: 0 } : input.status,
      enslaved: false,
      bankAccounts: input.bankAccounts,
      clearedLoan: 0,
      clearedTaxArrears: 0,
    };
  }

  const bankTotals = totalsOf(input.bankAccounts);
  const insolvent =
    input.cash <= 0 &&
    bankTotals.deposit <= 0 &&
    !input.hasOwnedProperties &&
    (input.capitalizedInterest > 0 || input.taxArrears >= DEBT_SLAVERY_MIN_TAX_ARREARS);

  if (!insolvent) {
    return {
      status: input.status.debtDefaultMonths > 0 ? { ...input.status, debtDefaultMonths: 0 } : input.status,
      enslaved: false,
      bankAccounts: input.bankAccounts,
      clearedLoan: 0,
      clearedTaxArrears: 0,
    };
  }

  const nextMonths = input.status.debtDefaultMonths + 1;
  if (nextMonths < DEBT_SLAVERY_MONTHS) {
    return {
      status: { ...input.status, debtDefaultMonths: nextMonths },
      enslaved: false,
      bankAccounts: input.bankAccounts,
      clearedLoan: 0,
      clearedTaxArrears: 0,
    };
  }

  const clearedLoans = clearAllBankLoans(input.bankAccounts, input.year, input.month);
  const totalDebt = clearedLoans.cleared + input.taxArrears;
  const redemptionPrice = Math.max(
    MIN_REDEMPTION_PRICE,
    Math.min(MAX_REDEMPTION_PRICE, Math.round(totalDebt * 0.5)),
  );

  return {
    status: {
      redemptionPrice,
      reason: 'debt',
      escapeCooldownMonths: 0,
      debtDefaultMonths: 0,
    },
    enslaved: true,
    bankAccounts: clearedLoans.accounts,
    clearedLoan: clearedLoans.cleared,
    clearedTaxArrears: input.taxArrears,
  };
};
