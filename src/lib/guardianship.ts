import { CURRENCY } from '../data/seasons';
import i18n from '../i18n';
import type { OwnedProperty } from './housing';

// 未成年继承的监护：
// - 继承人未满 18 岁：现金与银行存款的一半交由监护人托管
// - 有在世个人监护人（配偶或成年亲属）时，继承房产一并由监护人代管至 18 岁交接；无个人监护人时继承房产直接归继承人名下
// - 年满 18 岁：托管资金与房产一次性返还；此后每月上缴返还资金的 1% 赡养监护人，持续 5 年或直到监护人去世

export const GUARDIANSHIP_KEY = 'amigo_guardianship';
export const ADULT_AGE = 18;
export const SUPPORT_RATE = 0.01;
export const SUPPORT_MONTHS = 60;
export const ORPHANAGE_NAME = '帝国育婴堂';

export interface Guardianship {
  guardianName: string;
  /** 托管金额 */
  held: number;
  /** 由个人监护人代管的继承房产，年满 18 岁后移交 */
  heldProperties?: OwnedProperty[];
  phase: 'holding' | 'supporting';
  supportPerMonth: number;
  supportMonthsLeft: number;
}

/** 判断是否存在自然人监护人（排除无亲属时的帝国育婴堂托付） */
export const hasPersonalGuardian = (guardianName: string): boolean =>
  Boolean(guardianName) && guardianName !== ORPHANAGE_NAME;

/** 按是否存在个人监护人拆分继承房产：有监护人时全部暂存托管，无监护人时直接归继承人所有 */
export const takePropertyCustody = (
  properties: OwnedProperty[],
  guardianName: string,
): { keptProperties: OwnedProperty[]; heldProperties: OwnedProperty[] } => {
  if (!hasPersonalGuardian(guardianName) || properties.length === 0) {
    return { keptProperties: properties, heldProperties: [] };
  }
  return {
    keptProperties: [],
    heldProperties: properties.map((p) => ({ ...p, isPrimaryResidence: false })),
  };
};

/** 计算当前处于监护代管中的现金与存款金额，进入赡养期后已返还不再重复计入 */
export const heldCashValue = (g: Guardianship | null | undefined): number => {
  if (!g || g.phase !== 'holding') {
    return 0;
  }
  return Math.max(0, g.held);
};

/** 计算房产列表净估值（扣除居家开销欠费） */
export const propertiesNetValue = (
  properties: ReadonlyArray<Pick<OwnedProperty, 'currentValue' | 'purchasePrice' | 'upkeepArrears'>>,
): number =>
  Math.max(
    0,
    properties.reduce((sum, p) => sum + (p.currentValue || p.purchasePrice || 0) - (p.upkeepArrears || 0), 0),
  );

/** 计算当前处于监护代管中的继承房产净估值（扣除欠费），用于家族资产统计 */
export const heldPropertiesValue = (g: Guardianship | null | undefined): number => {
  if (!g || g.phase !== 'holding' || !Array.isArray(g.heldProperties)) {
    return 0;
  }
  return propertiesNetValue(g.heldProperties);
};

/** 把现金与各银行存款各取一半交由托管 */
export const takeCustody = <A extends { opened: boolean; deposit: number }>(
  cash: number,
  accounts: Record<string, A>,
): { cashLeft: number; accounts: Record<string, A>; held: number } => {
  const cashHeld = Math.floor(Math.max(0, cash) / 2);
  let depositHeld = 0;
  const next: Record<string, A> = {};
  for (const [id, acc] of Object.entries(accounts)) {
    if (!acc.opened || acc.deposit <= 0) {
      next[id] = acc;
      continue;
    }
    const half = Math.floor(acc.deposit / 2);
    depositHeld += half;
    next[id] = { ...acc, deposit: acc.deposit - half };
  }
  return { cashLeft: cash - cashHeld, accounts: next, held: cashHeld + depositHeld };
};

export type GuardianshipNoteKind =
  | 'returned'
  | 'returnedWithProperties'
  | 'propertiesOnly'
  | 'guardianDeceasedProperties'
  | 'supportEnded'
  | null;

export interface GuardianshipStep {
  guardianship: Guardianship | null;
  /** 本月返还给继承人的金额 */
  returned: number;
  /** 本月移交给继承人的托管房产 */
  returnedProperties: OwnedProperty[];
  /** 本月上缴给监护人的赡养费 */
  support: number;
  note: string | null;
  noteKind: GuardianshipNoteKind;
}

export const monthlyGuardianship = (g: Guardianship | null, heirAge: number, guardianAlive: boolean, cash: number): GuardianshipStep => {
  if (!g) {
    return { guardianship: null, returned: 0, returnedProperties: [], support: 0, note: null, noteKind: null };
  }
  const guardian = g.guardianName === ORPHANAGE_NAME ? i18n.t('family:orphanage') : g.guardianName;
  if (g.phase === 'holding') {
    const heldProps = Array.isArray(g.heldProperties) ? g.heldProperties : [];
    if (heirAge < ADULT_AGE) {
      if (!guardianAlive && heldProps.length > 0) {
        return {
          guardianship: g.held > 0 ? { ...g, heldProperties: [] } : null,
          returned: 0,
          returnedProperties: heldProps,
          support: 0,
          note: i18n.t('family:guardianshipNotes.guardianDeceasedProperties', { guardian, count: heldProps.length }),
          noteKind: 'guardianDeceasedProperties',
        };
      }
      return { guardianship: g, returned: 0, returnedProperties: [], support: 0, note: null, noteKind: null };
    }
    const per = Math.round(g.held * SUPPORT_RATE);
    const nextGuardianship: Guardianship | null =
      per > 0 && guardianAlive
        ? {
            guardianName: g.guardianName,
            held: g.held,
            phase: 'supporting',
            supportPerMonth: per,
            supportMonthsLeft: SUPPORT_MONTHS,
          }
        : null;
    if (g.held > 0 && heldProps.length > 0) {
      return {
        guardianship: nextGuardianship,
        returned: g.held,
        returnedProperties: heldProps,
        support: 0,
        note: i18n.t('family:guardianshipNotes.returnedWithProperties', {
          guardian,
          amount: g.held.toLocaleString(),
          symbol: CURRENCY.symbol,
          count: heldProps.length,
        }),
        noteKind: 'returnedWithProperties',
      };
    }
    if (g.held <= 0 && heldProps.length > 0) {
      return {
        guardianship: nextGuardianship,
        returned: 0,
        returnedProperties: heldProps,
        support: 0,
        note: i18n.t('family:guardianshipNotes.propertiesOnly', { guardian, count: heldProps.length }),
        noteKind: 'propertiesOnly',
      };
    }
    return {
      guardianship: nextGuardianship,
      returned: g.held,
      returnedProperties: [],
      support: 0,
      note: i18n.t('family:guardianshipNotes.returned', { guardian, amount: g.held.toLocaleString(), symbol: CURRENCY.symbol }),
      noteKind: 'returned',
    };
  }
  if (!guardianAlive || g.supportMonthsLeft <= 0) {
    return {
      guardianship: null,
      returned: 0,
      returnedProperties: [],
      support: 0,
      note: i18n.t('family:guardianshipNotes.supportEnded', { guardian }),
      noteKind: 'supportEnded',
    };
  }
  const support = Math.min(Math.max(0, cash), g.supportPerMonth);
  const left = g.supportMonthsLeft - 1;
  return {
    guardianship: left > 0 ? { ...g, supportMonthsLeft: left } : null,
    returned: 0,
    returnedProperties: [],
    support,
    note: null,
    noteKind: null,
  };
};
