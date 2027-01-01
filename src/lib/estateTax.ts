// 世代遗产印花税与非继承人成年子女分产：避免多代累积导致货币无限膨胀。

import { BANK_LIST, BankAccounts, isBankLiquidated } from './bank';

/** 遗产印花税超额累进档位（按现金与可用存款合计净值分段征收） */
export const ESTATE_TAX_BRACKETS: ReadonlyArray<{ upTo: number; rate: number }> = [
  { upTo: 50_000, rate: 0 },
  { upTo: 500_000, rate: 0.05 },
  { upTo: 5_000_000, rate: 0.1 },
  { upTo: Infinity, rate: 0.15 },
];

/** 每位非继承人成年子女分得的流动家产比例与合计上限 */
export const NON_HEIR_CHILD_SHARE = 0.05;
export const NON_HEIR_SPLIT_CAP = 0.25;

/** 计算分段累进遗产印花税 */
export const calculateEstateStampDuty = (liquidWealth: number): number => {
  const wealth = Math.max(0, liquidWealth);
  let tax = 0;
  let prev = 0;
  for (const bracket of ESTATE_TAX_BRACKETS) {
    if (wealth <= prev) {
      break;
    }
    const slice = Math.min(wealth, bracket.upTo) - prev;
    tax += slice * bracket.rate;
    prev = bracket.upTo;
  }
  return Math.round(tax);
};

/** 遗产结算结果 */
export interface EstateSettlement {
  stampDuty: number;
  siblingSplit: number;
  totalDeducted: number;
  cashLeft: number;
  accounts: BankAccounts;
}

/** 汇总所有未停业、未清算活跃账户中的可支配存款，确保税基与实际可扣账户一致 */
const activeDepositTotal = (accounts: BankAccounts, year: number, month: number): number => {
  let sum = 0;
  for (const bank of BANK_LIST) {
    const acc = accounts[bank.id];
    if (!acc || !acc.opened || acc.closed || isBankLiquidated(bank.id, year, month) || acc.deposit <= 0) {
      continue;
    }
    sum += acc.deposit;
  }
  return sum;
};

/**
 * 传承交接时扣除遗产印花税与非继承人成年子女分产（优先从现金扣，不足部分从活跃银行存款依次扣除）。
 */
export const settleEstateSuccession = (params: {
  cash: number;
  accounts: BankAccounts;
  otherAdultChildrenCount: number;
  year: number;
  month: number;
}): EstateSettlement => {
  const cash = Math.max(0, Math.round(params.cash));
  const depositTotal = activeDepositTotal(params.accounts, params.year, params.month);
  const liquidWealth = cash + depositTotal;
  const stampDuty = calculateEstateStampDuty(liquidWealth);
  const afterDuty = Math.max(0, liquidWealth - stampDuty);
  const splitRate = Math.min(NON_HEIR_SPLIT_CAP, Math.max(0, params.otherAdultChildrenCount) * NON_HEIR_CHILD_SHARE);
  const siblingSplit = Math.round(afterDuty * splitRate);
  const totalDeducted = Math.min(liquidWealth, stampDuty + siblingSplit);

  if (totalDeducted <= 0) {
    return {
      stampDuty: 0,
      siblingSplit: 0,
      totalDeducted: 0,
      cashLeft: cash,
      accounts: params.accounts,
    };
  }

  const fromCash = Math.min(cash, totalDeducted);
  let remaining = totalDeducted - fromCash;
  const time = `${params.year}.${params.month < 10 ? `0${params.month}` : params.month}`;
  const nextAccounts: BankAccounts = { ...params.accounts };

  for (const bank of BANK_LIST) {
    if (remaining <= 0) {
      break;
    }
    const acc = nextAccounts[bank.id];
    if (!acc || !acc.opened || acc.closed || isBankLiquidated(bank.id, params.year, params.month) || acc.deposit <= 0) {
      continue;
    }
    const take = Math.min(acc.deposit, remaining);
    remaining -= take;
    nextAccounts[bank.id] = {
      ...acc,
      deposit: acc.deposit - take,
      transactions: [
        {
          id: `estate_${bank.id}_${time}_${take}`,
          type: 'withdraw' as const,
          title: '遗产印花税与家产析产',
          amount: -take,
          time,
        },
        ...acc.transactions,
      ].slice(0, 200),
    };
  }

  return {
    stampDuty,
    siblingSplit,
    totalDeducted,
    cashLeft: cash - fromCash,
    accounts: nextAccounts,
  };
};
