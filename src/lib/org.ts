// 社团政党系统（undefined.md 第 67.8 题）：
// 帝国时期可择一加入帝国总商会、北城格致学会、阿米诺斯神鹰会、启明者同盟或布尔什维克阿米诺斯支部，
// 联动交易所内部消息、学识成长、历史大事件冒险成功率、死士招募资格与 1920.02 时代变局。

import i18n from '../i18n';
import { adjustForCpi } from './cpi';
import { levelRank, type EducationState } from './education';
import { isSovietEra } from './historicalEvents';
import type { ClassId } from './lineage';
import type { LifeLogI18n } from './lifeLog';
import { consumeSwornGuard, type RetainerState } from './retainers';
import { seededRng } from './appearance';
import { stockText, type StockItem } from './stockMarket';
import { loadStored, saveStored } from './storage';

/** 个人所属社团/政党本地存档键（个人属性：传承清空，重置人生清空） */
export const ORG_KEY = 'amigo_org';

export type OrgId = 'chamber' | 'society' | 'eagle_society' | 'enlightenment_league' | 'bolshevik';

export const CRIME_SECRET_SOCIETY = '参与秘密结社';
export const ORG_ARREST_MONTHS = 3;
export const SECRET_ORG_HISTORICAL_BONUS = 0.2;
export const BOLSHEVIK_1917_BONUS_REP = 10;
export const BOLSHEVIK_1920_MERIT_REP = 8;
export const SOCIETY_HIGHER_TUITION_DISCOUNT = 0.1;
/** 秘密结社与政党自愿捐款档位（1870 基准额，按当月 CPI 折算） */
export const ORG_DONATE_TIERS: ReadonlyArray<{ baseAmount: number; repGain: number }> = [
  { baseAmount: 2_000, repGain: 1 },
  { baseAmount: 10_000, repGain: 2 },
];

export interface OrgDef {
  id: OrgId;
  name: string;
  minYear: number;
  minAge: number;
  /** 1870 基准月会费（0 表示自愿捐款或免会费） */
  baseMonthlyDues: number;
  voluntaryDonation: boolean;
  /** 1920.02 帝国覆亡后是否解散 */
  empireOnly: boolean;
  /** 帝国时期月度遭宪兵查捕概率 */
  monthlyArrestChance: number;
  desc: string;
  perks: string;
}

export interface OrgState {
  orgId: OrgId | null;
  joinedYear: number;
  joinedMonth: number;
  totalDonated: number;
  unpaidMonths: number;
  /** 最近一次获得自愿捐款声望的游戏年月编码（year * 12 + month） */
  lastDonateMonth?: number;
}

export const EMPTY_ORG_STATE: OrgState = {
  orgId: null,
  joinedYear: 0,
  joinedMonth: 0,
  totalDonated: 0,
  unpaidMonths: 0,
};

export const ORGS: readonly OrgDef[] = [
  {
    id: 'chamber',
    name: '帝国总商会',
    minYear: 1870,
    minAge: 18,
    baseMonthlyDues: 1_200,
    voluntaryDonation: false,
    empireOnly: true,
    monthlyArrestChance: 0,
    desc: '由北城与厅和港巨贾联手组成的商界同业总会，把持航运商路与资本讯息。',
    perks: '每年 1 月声望 +2；名下企业分红 +5%；交易所显示本月商会内部情报。',
  },
  {
    id: 'society',
    name: '北城格致学会',
    minYear: 1870,
    minAge: 16,
    baseMonthlyDues: 250,
    voluntaryDonation: false,
    empireOnly: false,
    monthlyArrestChance: 0,
    desc: '集结学者、医士与工程师的学术团体，定期举办译书沙龙与近代科学讲演。',
    perks: '每年 1 月学识 +2；攻读高等学府学费享九折。',
  },
  {
    id: 'eagle_society',
    name: '阿米诺斯神鹰会',
    minYear: 1878,
    minAge: 16,
    baseMonthlyDues: 0,
    voluntaryDonation: true,
    empireOnly: true,
    monthlyArrestChance: 0.01,
    desc: '活跃于东方诸省的秘密反俄结社，曾策动神鹰军起义，获 1878 引荐资格可免声望直接入会。',
    perks: '历史大事件反俄冒险成功率 +20%；解锁中产招募死士资格；每月 1% 遭宪兵查捕风险。',
  },
  {
    id: 'enlightenment_league',
    name: '启明者同盟',
    minYear: 1878,
    minAge: 16,
    baseMonthlyDues: 0,
    voluntaryDonation: true,
    empireOnly: true,
    monthlyArrestChance: 0.01,
    desc: '依托西部阿米诺寺与经学院网络的地下爱国结社，由神职人员与开明商绅共同维系。',
    perks: '历史大事件反俄冒险成功率 +20%；解锁中产招募死士资格；每月 1% 遭宪兵查捕风险。',
  },
  {
    id: 'bolshevik',
    name: '布尔什维克阿米诺斯支部',
    minYear: 1917,
    minAge: 16,
    baseMonthlyDues: 0,
    voluntaryDonation: true,
    empireOnly: false,
    monthlyArrestChance: 0.01,
    desc: '1917 年动荡之际由工人代表与革命者组建的地下支部，主张推翻旧帝国建立人民苏维埃。',
    perks: '1917 年选「支持工人苏维埃」额外声望 +10；1920.02 建政获革命功勋声望 +8 且合法免捕。',
  },
];

export const orgById = (id: string | null | undefined): OrgDef | undefined =>
  id ? ORGS.find((o) => o.id === id) : undefined;

const isValidOrgId = (v: unknown): v is OrgId =>
  v === 'chamber' || v === 'society' || v === 'eagle_society' || v === 'enlightenment_league' || v === 'bolshevik';

export const sanitizeOrg = (raw: unknown): OrgState => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_ORG_STATE };
  }
  const obj = raw as Partial<OrgState>;
  const orgId = isValidOrgId(obj.orgId) ? obj.orgId : null;
  if (!orgId) {
    return { ...EMPTY_ORG_STATE };
  }
  return {
    orgId,
    joinedYear: typeof obj.joinedYear === 'number' ? obj.joinedYear : 1870,
    joinedMonth: typeof obj.joinedMonth === 'number' ? obj.joinedMonth : 1,
    totalDonated: typeof obj.totalDonated === 'number' && obj.totalDonated >= 0 ? Math.round(obj.totalDonated) : 0,
    unpaidMonths: typeof obj.unpaidMonths === 'number' && obj.unpaidMonths >= 0 ? Math.floor(obj.unpaidMonths) : 0,
    ...(typeof obj.lastDonateMonth === 'number' && obj.lastDonateMonth > 0 ? { lastDonateMonth: Math.floor(obj.lastDonateMonth) } : {}),
  };
};

export const loadOrg = (): OrgState => sanitizeOrg(loadStored<unknown>(ORG_KEY, EMPTY_ORG_STATE));

export const saveOrg = (state: OrgState): void => saveStored(ORG_KEY, state);

/** 按当月 CPI 折算组织月会费 */
export const orgMonthlyDuesAt = (org: OrgDef, year: number, month = 1): number =>
  org.baseMonthlyDues > 0 ? adjustForCpi(org.baseMonthlyDues, year, month) : 0;

/** 是否属于反俄秘密结社（可享历史大事件冒险成功率 +20% 与中产死士招募资格） */
export const isSecretSocietyMember = (orgId: OrgId | null | undefined): boolean =>
  orgId === 'eagle_society' || orgId === 'enlightenment_league';

/** 返回组织对历史大事件反俄武装/抗争选项的成功率加成 */
export const orgHistoricalRiskBonus = (orgId: OrgId | null | undefined): number =>
  isSecretSocietyMember(orgId) ? SECRET_ORG_HISTORICAL_BONUS : 0;

export interface JoinOrgContext {
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  reputation: number;
  year: number;
  month: number;
  inPrison: boolean;
  secretSocietyInvited: boolean;
  education: EducationState;
}

export type JoinOrgCheck =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'unregistered'
        | 'already_member'
        | 'in_prison'
        | 'too_early'
        | 'too_young'
        | 'dissolved'
        | 'enslaved'
        | 'need_merchant'
        | 'need_secondary'
        | 'need_reputation_or_invite'
        | 'nobility_barred';
    };

/** 校验当前角色是否满足加入指定组织的条件 */
export const canJoinOrg = (
  orgId: OrgId,
  state: OrgState,
  ctx: JoinOrgContext,
): JoinOrgCheck => {
  const def = orgById(orgId);
  if (!def) {
    return { ok: false, reason: 'dissolved' };
  }
  if (!ctx.isRegistered) {
    return { ok: false, reason: 'unregistered' };
  }
  if (state.orgId) {
    return { ok: false, reason: 'already_member' };
  }
  if (ctx.inPrison) {
    return { ok: false, reason: 'in_prison' };
  }
  if (ctx.year < def.minYear) {
    return { ok: false, reason: 'too_early' };
  }
  if (ctx.age < def.minAge) {
    return { ok: false, reason: 'too_young' };
  }
  if (def.empireOnly && isSovietEra(ctx.year, ctx.month)) {
    return { ok: false, reason: 'dissolved' };
  }
  if (orgId === 'chamber') {
    if (ctx.classId !== 'merchant' && ctx.classId !== 'noble' && ctx.classId !== 'royal') {
      return { ok: false, reason: 'need_merchant' };
    }
  } else if (orgId === 'society') {
    if (ctx.classId === 'slave') {
      return { ok: false, reason: 'enslaved' };
    }
    if (levelRank(ctx.education.level) < levelRank('secondary') && ctx.education.knowledge < 35) {
      return { ok: false, reason: 'need_secondary' };
    }
  } else if (orgId === 'eagle_society') {
    if (!ctx.secretSocietyInvited && ctx.reputation < 15) {
      return { ok: false, reason: 'need_reputation_or_invite' };
    }
  } else if (orgId === 'enlightenment_league') {
    if (ctx.classId === 'slave') {
      return { ok: false, reason: 'enslaved' };
    }
  } else if (orgId === 'bolshevik') {
    if (ctx.classId === 'noble' || ctx.classId === 'royal') {
      return { ok: false, reason: 'nobility_barred' };
    }
  }
  return { ok: true };
};

/** 校验贵族或皇族当前是否可通过「弃爵带兵投义」直接加入布尔什维克阿米诺斯支部 */
export const canRenounceToJoinBolshevik = (state: OrgState, ctx: JoinOrgContext): boolean => {
  const def = orgById('bolshevik');
  if (!def || !ctx.isRegistered || state.orgId || ctx.inPrison) {
    return false;
  }
  if (ctx.year < def.minYear || ctx.age < def.minAge) {
    return false;
  }
  return ctx.classId === 'noble' || ctx.classId === 'royal';
};

export const joinOrg = (orgId: OrgId, year: number, month: number): OrgState => ({
  orgId,
  joinedYear: year,
  joinedMonth: month,
  totalDonated: 0,
  unpaidMonths: 0,
});

export const leaveOrg = (): OrgState => ({ ...EMPTY_ORG_STATE });

/** 计算自愿捐款档位在当月物价指数下的实际金额 */
export const orgDonateCostAt = (baseAmount: number, year: number, month = 1): number =>
  adjustForCpi(baseAmount, year, month);

/** 向支持自愿捐款的组织捐款；每个游戏月仅首次捐款带来声望增长 */
export const donateToOrg = (
  state: OrgState,
  tierIndex: number,
  year: number,
  month: number,
): { state: OrgState; cost: number; repGain: number } => {
  const def = orgById(state.orgId);
  const tier = ORG_DONATE_TIERS[tierIndex];
  if (!def || !def.voluntaryDonation || !tier) {
    return { state, cost: 0, repGain: 0 };
  }
  const cost = orgDonateCostAt(tier.baseAmount, year, month);
  const monthKey = year * 12 + month;
  const repGain = state.lastDonateMonth === monthKey ? 0 : tier.repGain;
  return {
    state: {
      ...state,
      totalDonated: state.totalDonated + cost,
      lastDonateMonth: monthKey,
    },
    cost,
    repGain,
  };
};

/** 生成帝国总商会本月交易所内部情报（当月固定，指向一只估值偏低或动能最强的个股） */
export const chamberInsiderTip = (
  stocks: readonly StockItem[],
  year: number,
  month: number,
): { stockId: string; stockName: string; code: string; direction: 'up' | 'down' } | null => {
  if (stocks.length === 0) {
    return null;
  }
  const rng = seededRng(`chamber_tip_${year}_${month}`);
  const picked = stocks[Math.floor(rng() * stocks.length)];
  const recentBase = picked.history[0] || picked.price;
  const direction: 'up' | 'down' = picked.price <= recentBase ? 'up' : 'down';
  return {
    stockId: picked.id,
    stockName: stockText(picked).name,
    code: picked.code,
    direction,
  };
};

export interface MonthlyOrgInput {
  state: OrgState;
  year: number;
  month: number;
  cash: number;
  inPrison: boolean;
  isEmpireFallMonth: boolean;
  retainers: RetainerState;
}

export interface MonthlyOrgResult {
  state: OrgState;
  retainers: RetainerState;
  duesPaid: number;
  repDelta: number;
  knowledgeGain: number;
  arrested: { crime: string; months: number } | null;
  notes: string[];
  logs: Array<[string, string, LifeLogI18n]>;
}

/** 每月结算组织会费、年度声望/学识收益、秘密结社被捕风险（死士可挡灾）与 1920.02 解散 */
export const settleMonthlyOrg = (
  input: MonthlyOrgInput,
  rng: () => number = Math.random,
): MonthlyOrgResult => {
  const { state, year, month, cash, inPrison, isEmpireFallMonth } = input;
  let nextRetainers = input.retainers;
  const notes: string[] = [];
  const logs: Array<[string, string, LifeLogI18n]> = [];
  if (!state.orgId) {
    return { state, retainers: nextRetainers, duesPaid: 0, repDelta: 0, knowledgeGain: 0, arrested: null, notes, logs };
  }
  const def = orgById(state.orgId);
  if (!def) {
    return { state: { ...EMPTY_ORG_STATE }, retainers: nextRetainers, duesPaid: 0, repDelta: 0, knowledgeGain: 0, arrested: null, notes, logs };
  }

  let next: OrgState = { ...state };
  let duesPaid = 0;
  let repDelta = 0;
  let knowledgeGain = 0;
  let arrested: { crime: string; months: number } | null = null;

  // 1920.02 帝国覆亡：旧帝国组织解散；布尔什维克支部成员获革命功勋声望
  if (isEmpireFallMonth) {
    if (def.empireOnly) {
      notes.push(i18n.t('org:notes.dissolved1920', { name: orgText(def).name }));
      logs.push([
        `组织解散：${def.name}`,
        `1920 年 2 月帝国覆亡，${def.name}随之解散。`,
        { key: 'orgDissolved1920', params: { orgId: def.id, name: def.name } },
      ]);
      return { state: { ...EMPTY_ORG_STATE }, retainers: nextRetainers, duesPaid: 0, repDelta: 0, knowledgeGain: 0, arrested: null, notes, logs };
    }
    if (def.id === 'bolshevik') {
      repDelta += BOLSHEVIK_1920_MERIT_REP;
      notes.push(i18n.t('org:notes.bolshevikMerit', { rep: BOLSHEVIK_1920_MERIT_REP }));
      logs.push([
        '革命功勋',
        `阿米诺斯苏维埃建立，你作为布尔什维克支部成员荣获表彰，声望 +${BOLSHEVIK_1920_MERIT_REP}。`,
        { key: 'orgBolshevikMerit', params: { rep: BOLSHEVIK_1920_MERIT_REP } },
      ]);
    }
  }

  // 月度会费
  const dues = orgMonthlyDuesAt(def, year, month);
  if (dues > 0) {
    if (cash >= dues) {
      duesPaid = dues;
      next.unpaidMonths = 0;
    } else {
      next.unpaidMonths += 1;
      if (next.unpaidMonths >= 2) {
        notes.push(i18n.t('org:notes.expelled', { name: orgText(def).name }));
        logs.push([
          `退会：${def.name}`,
          `连续拖欠会费，已被${def.name}除名。`,
          { key: 'orgExpelled', params: { orgId: def.id, name: def.name } },
        ]);
        return { state: { ...EMPTY_ORG_STATE }, retainers: nextRetainers, duesPaid: 0, repDelta, knowledgeGain: 0, arrested: null, notes, logs };
      }
      notes.push(i18n.t('org:notes.duesUnpaid', { name: orgText(def).name }));
    }
  }

  // 每年 1 月固定组织收益
  if (month === 1 && !inPrison) {
    if (def.id === 'chamber' && next.unpaidMonths === 0) {
      repDelta += 2;
      notes.push(i18n.t('org:notes.chamberRep'));
    } else if (def.id === 'society' && next.unpaidMonths === 0) {
      knowledgeGain += 2;
      notes.push(i18n.t('org:notes.societyKnowledge'));
    }
  }

  // 地下结社被捕风险（阿苏时期布尔什维克已合法，不再触发被捕）
  const arrestChance = def.id === 'bolshevik' && isSovietEra(year, month) ? 0 : def.monthlyArrestChance;
  if (arrestChance > 0 && !inPrison && rng() < arrestChance) {
    const afterGuard = consumeSwornGuard(nextRetainers);
    if (afterGuard) {
      nextRetainers = afterGuard;
      notes.push(i18n.t('org:notes.arrestGuardSaved'));
      logs.push([
        '死士掩护脱险',
        `宪兵突袭${def.name}联络点，忠心死士舍身断后掩护你成功脱身。`,
        { key: 'orgGuardSaved', params: { orgId: def.id, name: def.name } },
      ]);
    } else {
      arrested = { crime: CRIME_SECRET_SOCIETY, months: ORG_ARREST_MONTHS };
      notes.push(i18n.t('org:notes.arrested', { name: orgText(def).name, months: ORG_ARREST_MONTHS }));
      logs.push([
        '参与秘密结社被捕',
        `参与${def.name}地下活动遭宪兵查获，判处入狱 ${ORG_ARREST_MONTHS} 个月。`,
        { key: 'orgArrested', params: { orgId: def.id, name: def.name, months: ORG_ARREST_MONTHS } },
      ]);
    }
  }

  return { state: next, retainers: nextRetainers, duesPaid, repDelta, knowledgeGain, arrested, notes, logs };
};

/** 返回当前语言下的组织名称、简介与权益说明 */
export const orgText = (def: OrgDef): { name: string; desc: string; perks: string } => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return {
    name: tr(`org:orgs.${def.id}.name`, { defaultValue: def.name }),
    desc: tr(`org:orgs.${def.id}.desc`, { defaultValue: def.desc }),
    perks: tr(`org:orgs.${def.id}.perks`, { defaultValue: def.perks }),
  };
};
