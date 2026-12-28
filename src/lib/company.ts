// 企业事务系统（undefined.md 第 67.3 题）：
// 支持创办手工作坊、厅和港商行与蒸汽纺织工厂，联动自由工/奴工用工模式、家人管事、罢工与战时订单、企业所得税及 1920.02 国有化。

import { CURRENCY } from '../data/seasons';
import i18n from '../i18n';
import { currentRateEvent } from './bank';
import { adjustForCpi } from './cpi';
import { isSovietEra } from './historicalEvents';
import type { ClassId } from './lineage';
import type { LifeLogI18n } from './lifeLog';
import { loadStored, saveStored } from './storage';

/** 家族名下企业本地存档键（随家族传承保留，重置人生清空） */
export const COMPANIES_KEY = 'amigo_companies';

export type CompanyTypeId = 'workshop' | 'trading_house' | 'textile_mill';
export type LaborMode = 'free' | 'slave';

export const COMPANY_MIN_AGE = 18;
/** 企业倒闭清算残值比例 */
export const COMPANY_LIQUIDATION_RATIO = 0.3;
/** 主动盘出转让估值比例 */
export const COMPANY_SELL_RATIO = 0.7;
/** 1920.02 大中型私营工商企业国有化象征赎买比例 */
export const SOVIET_NATIONALIZATION_COMP = 0.1;
/** 蓄奴工坊相较自由雇工的月净利加成与声望代价 */
export const SLAVE_LABOR_PROFIT_BONUS = 0.2;
export const SLAVE_LABOR_REP_PENALTY = -3;
/** 动乱年份蓄奴企业月度奴工暴动概率（私兵 ≥ 5 人可自动镇压） */
export const SLAVE_REVOLT_CHANCE = 0.04;
/** 委派在世成年家人任管事带来的年化收益率加成 */
export const MANAGER_ANNUAL_YIELD_BONUS = 0.02;
/** 帝国总商会成员名下企业分红加成 */
export const CHAMBER_PROFIT_BONUS = 0.05;
/** 罢工年份与停产月数 */
export const STRIKE_YEARS = new Set([1878, 1905]);
export const STRIKE_SHUTDOWN_MONTHS = 3;

export interface CompanyDef {
  id: CompanyTypeId;
  name: string;
  /** 1870 基准开办资本（按当月 CPI 折算） */
  baseCapital: number;
  maxCount: number;
  /** 和平时期基准年化净收益率 */
  annualYield: number;
  /** 年均倒闭风险 */
  annualFailureChance: number;
  /** 1914–1916 战时军需订单利润加成 */
  warBonus: number;
  /** 是否受 1878 / 1905 工人罢工停产影响 */
  strikeAffected: boolean;
  /** 1878–1919 沙俄边贸重税造成的年化收益率扣减 */
  russianTaxPenalty: number;
  /** 1920.02 帝国覆亡时是否被新政权国有化没收 */
  nationalizedIn1920: boolean;
  desc: string;
}

export interface OwnedCompany {
  uid: string;
  typeId: CompanyTypeId;
  name: string;
  foundedYear: number;
  foundedMonth: number;
  investedCapital: number;
  laborMode: LaborMode;
  managerId?: string;
  managerName?: string;
  shutdownMonths: number;
  totalProfit: number;
}

export const COMPANY_DEFS: readonly CompanyDef[] = [
  {
    id: 'workshop',
    name: '手工作坊（地毯·铜器）',
    baseCapital: 35_000,
    maxCount: 3,
    annualYield: 0.11,
    annualFailureChance: 0.04,
    warBonus: 0.15,
    strikeAffected: false,
    russianTaxPenalty: 0,
    nationalizedIn1920: false,
    desc: '织造卡罗尼亚地毯与錾刻铜器，投入门槛亲民，战时兼接军需缝补订单，1920 年后可转为手工业合作社。',
  },
  {
    id: 'trading_house',
    name: '厅和港商行',
    baseCapital: 220_000,
    maxCount: 2,
    annualYield: 0.14,
    annualFailureChance: 0.03,
    warBonus: 0,
    strikeAffected: false,
    russianTaxPenalty: 0.035,
    nationalizedIn1920: true,
    desc: '经营厅和港至里海商路转运，回报较高但 1878 年起受俄国重税挤压；在编私兵达 5 人可护卫商队令倒闭风险减半。',
  },
  {
    id: 'textile_mill',
    name: '蒸汽纺织工厂',
    baseCapital: 1_200_000,
    maxCount: 2,
    annualYield: 0.125,
    annualFailureChance: 0.025,
    warBonus: 0.25,
    strikeAffected: true,
    russianTaxPenalty: 0,
    nationalizedIn1920: true,
    desc: '重资本蒸汽织布大厂，经营稳健且一战军服订单利润丰厚，但在 1878、1905 年易遇罢工停产。',
  },
];

export const companyDefById = (id: string): CompanyDef | undefined =>
  COMPANY_DEFS.find((d) => d.id === id);

/** 计算在指定年月创办某类产业所需的实际投入资本（按 CPI 折算） */
export const companyCapitalAt = (def: CompanyDef, year: number, month = 1): number =>
  adjustForCpi(def.baseCapital, year, month);

const isValidType = (v: unknown): v is CompanyTypeId =>
  v === 'workshop' || v === 'trading_house' || v === 'textile_mill';

/** 规范化存档中的企业数组 */
export const sanitizeCompanies = (raw: unknown): OwnedCompany[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is Partial<OwnedCompany> => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.uid === 'string' && isValidType(item.typeId))
    .map((item) => {
      const def = companyDefById(item.typeId!)!;
      return {
        uid: item.uid!,
        typeId: item.typeId!,
        name: typeof item.name === 'string' && item.name.trim() ? item.name : def.name,
        foundedYear: typeof item.foundedYear === 'number' ? item.foundedYear : 1870,
        foundedMonth: typeof item.foundedMonth === 'number' ? item.foundedMonth : 1,
        investedCapital:
          typeof item.investedCapital === 'number' && item.investedCapital > 0
            ? Math.round(item.investedCapital)
            : def.baseCapital,
        laborMode: item.laborMode === 'slave' ? 'slave' : 'free',
        ...(typeof item.managerId === 'string' && item.managerId ? { managerId: item.managerId } : {}),
        ...(typeof item.managerName === 'string' && item.managerName ? { managerName: item.managerName } : {}),
        shutdownMonths: typeof item.shutdownMonths === 'number' && item.shutdownMonths > 0 ? Math.floor(item.shutdownMonths) : 0,
        totalProfit: typeof item.totalProfit === 'number' && Number.isFinite(item.totalProfit) ? Math.round(item.totalProfit) : 0,
      };
    });
};

export const loadCompanies = (): OwnedCompany[] =>
  sanitizeCompanies(loadStored<unknown>(COMPANIES_KEY, []));

export const saveCompanies = (companies: OwnedCompany[]): void => saveStored(COMPANIES_KEY, companies);

/** 汇总家族名下企业的净变现估值（计入家族资产净值） */
export const companiesValue = (companies: readonly OwnedCompany[]): number =>
  companies.reduce((sum, c) => sum + Math.round(c.investedCapital * COMPANY_SELL_RATIO), 0);

export interface FoundCompanyContext {
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  coins: number;
  year: number;
  month: number;
  inPrison: boolean;
  inMilitaryService: boolean;
}

export type FoundCompanyCheck =
  | { ok: true; capital: number }
  | {
      ok: false;
      reason:
        | 'unregistered'
        | 'underage'
        | 'enslaved'
        | 'in_prison'
        | 'in_military'
        | 'soviet_banned'
        | 'cap_reached'
        | 'insufficient_cash';
      needed?: number;
    };

/** 校验当前是否允许创办指定类型企业 */
export const canFoundCompany = (
  typeId: CompanyTypeId,
  owned: readonly OwnedCompany[],
  ctx: FoundCompanyContext,
): FoundCompanyCheck => {
  const def = companyDefById(typeId);
  if (!def) {
    return { ok: false, reason: 'cap_reached' };
  }
  if (!ctx.isRegistered) {
    return { ok: false, reason: 'unregistered' };
  }
  if (ctx.age < COMPANY_MIN_AGE) {
    return { ok: false, reason: 'underage' };
  }
  if (ctx.classId === 'slave') {
    return { ok: false, reason: 'enslaved' };
  }
  if (ctx.inPrison) {
    return { ok: false, reason: 'in_prison' };
  }
  if (ctx.inMilitaryService) {
    return { ok: false, reason: 'in_military' };
  }
  if (isSovietEra(ctx.year, ctx.month) && def.nationalizedIn1920) {
    return { ok: false, reason: 'soviet_banned' };
  }
  const sameCount = owned.filter((c) => c.typeId === typeId).length;
  if (sameCount >= def.maxCount) {
    return { ok: false, reason: 'cap_reached' };
  }
  const capital = companyCapitalAt(def, ctx.year, ctx.month);
  if (ctx.coins < capital) {
    return { ok: false, reason: 'insufficient_cash', needed: capital };
  }
  return { ok: true, capital };
};

/** 创办一家新企业，返回新增实例与更新后的列表 */
export const foundCompany = (
  owned: readonly OwnedCompany[],
  typeId: CompanyTypeId,
  year: number,
  month: number,
  surname: string,
  rng: () => number = Math.random,
): { companies: OwnedCompany[]; created: OwnedCompany; cost: number } => {
  const def = companyDefById(typeId)!;
  const cost = companyCapitalAt(def, year, month);
  const seq = owned.filter((c) => c.typeId === typeId).length + 1;
  const baseLabel = companyDefText(def).name.split(/[（(]/)[0].trim();
  const created: OwnedCompany = {
    uid: `co_${typeId}_${year}_${month}_${Math.floor(rng() * 1e6)}`,
    typeId,
    name: `${surname} ${baseLabel} #${seq}`,
    foundedYear: year,
    foundedMonth: month,
    investedCapital: cost,
    laborMode: 'free',
    shutdownMonths: 0,
    totalProfit: 0,
  };
  return { companies: [...owned, created], created, cost };
};

/** 主动盘出企业，按投入资本的 70% 回收现金 */
export const sellCompany = (
  owned: readonly OwnedCompany[],
  uid: string,
): { companies: OwnedCompany[]; sold: OwnedCompany | null; proceeds: number } => {
  const target = owned.find((c) => c.uid === uid) ?? null;
  if (!target) {
    return { companies: [...owned], sold: null, proceeds: 0 };
  }
  const proceeds = Math.round(target.investedCapital * COMPANY_SELL_RATIO);
  return {
    companies: owned.filter((c) => c.uid !== uid),
    sold: target,
    proceeds,
  };
};

/** 切换企业用工模式（自由雇工 / 蓄奴工坊）；阿苏时期禁止切换蓄奴 */
export const setCompanyLaborMode = (
  owned: readonly OwnedCompany[],
  uid: string,
  mode: LaborMode,
  year: number,
  month = 1,
): { companies: OwnedCompany[]; changed: boolean; repDelta: number } => {
  if (mode === 'slave' && isSovietEra(year, month)) {
    return { companies: [...owned], changed: false, repDelta: 0 };
  }
  const target = owned.find((c) => c.uid === uid);
  if (!target || target.laborMode === mode) {
    return { companies: [...owned], changed: false, repDelta: 0 };
  }
  return {
    companies: owned.map((c) => (c.uid === uid ? { ...c, laborMode: mode } : c)),
    changed: true,
    repDelta: mode === 'slave' ? SLAVE_LABOR_REP_PENALTY : 0,
  };
};

/** 委派或撤换企业管事 */
export const assignCompanyManager = (
  owned: readonly OwnedCompany[],
  uid: string,
  managerId?: string,
  managerName?: string,
): OwnedCompany[] =>
  owned.map((c) => {
    if (c.uid !== uid) {
      return c;
    }
    const next: OwnedCompany = { ...c };
    if (managerId && managerName) {
      next.managerId = managerId;
      next.managerName = managerName;
    } else {
      delete next.managerId;
      delete next.managerName;
    }
    return next;
  });

/** 1920.02 帝国覆亡国有化清算：大型商行与纺织厂国有化（10% 赎买），手工作坊转为自由用工合作社 */
export const nationalizeCompanies1920 = (
  owned: readonly OwnedCompany[],
): { companies: OwnedCompany[]; nationalizedCount: number; compensation: number; convertedWorkshops: number } => {
  let nationalizedCount = 0;
  let compensation = 0;
  let convertedWorkshops = 0;
  const kept: OwnedCompany[] = [];
  for (const co of owned) {
    const def = companyDefById(co.typeId);
    if (def?.nationalizedIn1920) {
      nationalizedCount += 1;
      compensation += Math.round(co.investedCapital * SOVIET_NATIONALIZATION_COMP);
    } else {
      if (co.laborMode === 'slave') {
        convertedWorkshops += 1;
      }
      kept.push({ ...co, laborMode: 'free' });
    }
  }
  return { companies: kept, nationalizedCount, compensation, convertedWorkshops };
};

export interface MonthlyCompanyInput {
  companies: readonly OwnedCompany[];
  year: number;
  month: number;
  privateTroops: number;
  inChamber: boolean;
  /** 当前在世成年家人 ID 集合，用于校验管事是否仍在世 */
  livingAdultKinIds: ReadonlySet<string>;
  /** 自有农场是否直供棉花原料（令蒸汽纺织厂当月利润 +8%） */
  farmCottonSupply?: boolean;
  /** 自有农场是否直供羊毛原料（令手工作坊当月利润 +6%） */
  farmWoolSupply?: boolean;
}

export interface MonthlyCompanyResult {
  companies: OwnedCompany[];
  /** 净现金变化（含正分红、停产维持费与倒闭残值回收） */
  netCashDelta: number;
  /** 计入帝国年度税单的正向经营分红 */
  taxableProfit: number;
  healthDamage: number;
  /** 本月在岗管事的家人 ID（每人好感 +1） */
  activeManagerIds: string[];
  notes: string[];
  logs: Array<[string, string, LifeLogI18n]>;
}

/** 每月结算名下全部企业的经营盈亏、罢工停产、奴工骚动、管事加成与倒闭风险 */
export const settleMonthlyCompanies = (
  input: MonthlyCompanyInput,
  rng: () => number = Math.random,
): MonthlyCompanyResult => {
  const { companies, year, month, privateTroops, inChamber, livingAdultKinIds } = input;
  if (companies.length === 0) {
    return {
      companies: [],
      netCashDelta: 0,
      taxableProfit: 0,
      healthDamage: 0,
      activeManagerIds: [],
      notes: [],
      logs: [],
    };
  }

  const inTurmoil = currentRateEvent(year) !== null;
  const inWar = year >= 1914 && year <= 1916;
  const nextList: OwnedCompany[] = [];
  let netCashDelta = 0;
  let taxableProfit = 0;
  let healthDamage = 0;
  const activeManagerIds: string[] = [];
  const notes: string[] = [];
  const logs: Array<[string, string, LifeLogI18n]> = [];

  for (const rawCo of companies) {
    const def = companyDefById(rawCo.typeId);
    if (!def) {
      continue;
    }
    const co: OwnedCompany = { ...rawCo };
    if (co.managerId && !livingAdultKinIds.has(co.managerId)) {
      delete co.managerId;
      delete co.managerName;
    }
    if (isSovietEra(year, month) && co.laborMode === 'slave') {
      co.laborMode = 'free';
    }

    // 1. 罢工停产（1878 / 1905 年自由雇工纺织厂）
    if (def.strikeAffected && co.laborMode === 'free' && STRIKE_YEARS.has(year) && month === 5 && co.shutdownMonths === 0) {
      co.shutdownMonths = STRIKE_SHUTDOWN_MONTHS;
      notes.push(i18n.t('company:notes.strike', { name: co.name, months: STRIKE_SHUTDOWN_MONTHS }));
      logs.push([
        `产业罢工：${co.name}`,
        `受时局罢工潮波及，${co.name}停产 ${STRIKE_SHUTDOWN_MONTHS} 个月。`,
        { key: 'companyStrike', params: { name: co.name, months: STRIKE_SHUTDOWN_MONTHS } },
      ]);
    }

    // 2. 动乱期蓄奴工坊骚动（私兵 ≥ 5 人可自动镇压）
    if (co.laborMode === 'slave' && inTurmoil && co.shutdownMonths === 0 && rng() < SLAVE_REVOLT_CHANCE) {
      if (privateTroops >= 5) {
        notes.push(i18n.t('company:notes.revoltSuppressed', { name: co.name }));
      } else {
        co.shutdownMonths = 2;
        healthDamage += 3;
        notes.push(i18n.t('company:notes.slaveRevolt', { name: co.name }));
        logs.push([
          `奴工骚动：${co.name}`,
          `动乱年份${co.name}爆发奴工骚动，停产 2 个月并受损。`,
          { key: 'companySlaveRevolt', params: { name: co.name } },
        ]);
      }
    }

    // 3. 倒闭判定（商行有私兵护卫时风险减半）
    const baseFailMonthly = def.annualFailureChance / 12;
    const failChance = co.typeId === 'trading_house' && privateTroops >= 5 ? baseFailMonthly * 0.5 : baseFailMonthly;
    if (rng() < failChance) {
      const recovery = Math.round(co.investedCapital * COMPANY_LIQUIDATION_RATIO);
      netCashDelta += recovery;
      notes.push(i18n.t('company:notes.bankrupt', { name: co.name, recovery: recovery.toLocaleString() }));
      logs.push([
        `产业倒闭：${co.name}`,
        `经营难以为继，${co.name}宣告倒闭清算，收回残值 ${recovery.toLocaleString()} ${CURRENCY.symbol}。`,
        { key: 'companyBankrupt', params: { name: co.name, recovery: recovery.toLocaleString(), symbol: CURRENCY.symbol } },
      ]);
      continue;
    }

    // 4. 停产期仅扣维持费；正常经营计算月度利润
    if (co.shutdownMonths > 0) {
      const upkeep = Math.round(co.investedCapital * 0.0025);
      co.shutdownMonths -= 1;
      co.totalProfit -= upkeep;
      netCashDelta -= upkeep;
      nextList.push(co);
      continue;
    }

    let annualRate = def.annualYield;
    if (year >= 1878 && year <= 1919) {
      annualRate = Math.max(0.03, annualRate - def.russianTaxPenalty);
    }
    if (co.managerId) {
      annualRate += MANAGER_ANNUAL_YIELD_BONUS;
      activeManagerIds.push(co.managerId);
    }
    let monthlyRate = annualRate / 12;
    if (inWar && def.warBonus > 0) {
      monthlyRate *= 1 + def.warBonus;
    }
    if (co.laborMode === 'slave') {
      monthlyRate *= 1 + SLAVE_LABOR_PROFIT_BONUS;
    }
    if (inChamber) {
      monthlyRate *= 1 + CHAMBER_PROFIT_BONUS;
    }
    if (co.typeId === 'textile_mill' && input.farmCottonSupply) {
      monthlyRate *= 1.08;
    }
    if (co.typeId === 'workshop' && input.farmWoolSupply) {
      monthlyRate *= 1.06;
    }
    // 经营波动：0.70–1.30 倍
    const factor = 0.7 + rng() * 0.6;
    const profit = Math.round(co.investedCapital * monthlyRate * factor);
    co.totalProfit += profit;
    netCashDelta += profit;
    if (profit > 0) {
      taxableProfit += profit;
    }
    nextList.push(co);
  }

  if (taxableProfit > 0) {
    notes.push(i18n.t('company:notes.dividend', { amount: taxableProfit.toLocaleString() }));
  }

  return {
    companies: nextList,
    netCashDelta,
    taxableProfit,
    healthDamage,
    activeManagerIds,
    notes,
    logs,
  };
};

/** 返回当前语言下的企业类型名称与简介 */
export const companyDefText = (def: CompanyDef): { name: string; desc: string } => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return {
    name: tr(`company:types.${def.id}.name`, { defaultValue: def.name }),
    desc: tr(`company:types.${def.id}.desc`, { defaultValue: def.desc }),
  };
};
