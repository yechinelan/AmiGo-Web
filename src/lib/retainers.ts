// 府邸奴仆与私装系统：管理家奴、自由仆从、马场/庄园奴工、私兵与死士的招募、月度供养、风控与 1920.02 强制解放缴械。

import i18n from '../i18n';
import { CURRENCY } from '../data/seasons';
import { currentRateEvent } from './bank';
import { adjustForCpi } from './cpi';
import { isSovietEra } from './historicalEvents';
import type { ClassId } from './lineage';
import type { LifeLogI18n } from './lifeLog';
import { loadStored, saveStored } from './storage';
import {
  FREE_SLAVE_REPUTATION,
  SLAVE_ESCAPE_CHANCE,
  SLAVE_ESCAPE_CHANCE_EVENT,
  SLAVE_ESCAPE_CHANCE_UNFED,
  SLAVE_FOOD,
  SLAVE_REPUTATION,
} from './vehicles';

/** 家族奴仆与私装本地存档键（随家族传承保留，重置人生清空） */
export const RETAINERS_KEY = 'amigo_retainers';

/** 家族当前蓄养与雇佣的奴仆、奴工与武装人员数量 */
export interface RetainerState {
  domesticSlaves: number;
  hiredServants: number;
  estateSlaves: number;
  privateTroops: number;
  swornGuards: number;
  /** 最近一次购买家奴或庄园奴工的月份索引（年 × 12 + 月），同月立即释放不奖励声望以防零声望刷分 */
  lastSlaveBuyMonth?: number;
}

export const EMPTY_RETAINERS: RetainerState = {
  domesticSlaves: 0,
  hiredServants: 0,
  estateSlaves: 0,
  privateTroops: 0,
  swornGuards: 0,
};

/** 家奴身价与按阶层蓄养上限 */
export const DOMESTIC_SLAVE_PRICE = 10_000;
export const DOMESTIC_SLAVE_CAP: Record<ClassId, number> = {
  slave: 0,
  beggar: 0,
  commoner: 0,
  modest: 0,
  middle: 1,
  merchant: 2,
  noble: 3,
  royal: 4,
};

/** 雇佣自由仆从月薪与上限（中产及以上可雇） */
export const HIRED_SERVANT_WAGE = 1_200;
export const HIRED_SERVANT_CAP: Record<ClassId, number> = {
  slave: 0,
  beggar: 0,
  commoner: 0,
  modest: 0,
  middle: 1,
  merchant: 2,
  noble: 3,
  royal: 3,
};

/** 马场/庄园奴工身价、上限及收益参数 */
export const ESTATE_SLAVE_PRICE = 12_000;
export const ESTATE_SLAVE_CAP = 3;
export const ESTATE_SLAVE_RANCH_BONUS = 0.12;
export const ESTATE_SLAVE_UPKEEP_DISCOUNT = 0.15;

/** 私兵招募费（1900 年前旧式武装 / 1900 年起洋枪装备）、月饷与各阶层上限 */
export const PRIVATE_TROOP_PRICE = 6_000;
export const PRIVATE_TROOP_PRICE_MODERN = 10_000;
export const PRIVATE_TROOP_MODERN_YEAR = 1900;
export const PRIVATE_TROOP_WAGE = 1_500;
export const PRIVATE_TROOP_SUSPICION_THRESHOLD = 10;
export const PRIVATE_TROOP_GARRISON_BRIBE = 500;
export const PRIVATE_TROOP_CAP: Record<ClassId, number> = {
  slave: 0,
  beggar: 0,
  commoner: 0,
  modest: 0,
  middle: 0,
  merchant: 5,
  noble: 15,
  royal: 30,
};

/** 死士招募费、月供、买入声望代价与动乱走漏封口费 */
export const SWORN_GUARD_PRICE = 30_000;
export const SWORN_GUARD_WAGE = 2_500;
export const SWORN_GUARD_REPUTATION = -5;
export const SWORN_GUARD_EXPOSURE_CHANCE = 0.01;
export const SWORN_GUARD_EXPOSURE_CRISIS = 0.03;
export const SWORN_GUARD_HUSH_MONEY = 8_000;

/** 动乱年份蓄奴引发奴工反抗/失窃的月度概率 */
export const SLAVE_REVOLT_CHANCE_EVENT = 0.03;
/** 私兵欠饷哗变比例 */
export const TROOP_MUTINY_RATIO = 0.35;

/** 规范化存档数据，避免非法负数或缺失字段 */
export const sanitizeRetainers = (raw: unknown): RetainerState => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_RETAINERS };
  }
  const obj = raw as Partial<RetainerState>;
  const clampCount = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const lastBuy =
    typeof obj.lastSlaveBuyMonth === 'number' && Number.isFinite(obj.lastSlaveBuyMonth) && obj.lastSlaveBuyMonth > 0
      ? Math.floor(obj.lastSlaveBuyMonth)
      : undefined;
  return {
    domesticSlaves: clampCount(obj.domesticSlaves),
    hiredServants: clampCount(obj.hiredServants),
    estateSlaves: clampCount(obj.estateSlaves),
    privateTroops: clampCount(obj.privateTroops),
    swornGuards: clampCount(obj.swornGuards),
    ...(lastBuy !== undefined ? { lastSlaveBuyMonth: lastBuy } : {}),
  };
};

export const loadRetainers = (): RetainerState => sanitizeRetainers(loadStored<unknown>(RETAINERS_KEY, EMPTY_RETAINERS));

export const saveRetainers = (state: RetainerState): void => saveStored(RETAINERS_KEY, sanitizeRetainers(state));

/** 按年代计算单名私兵招募成本（1900 年起换装洋枪） */
export const privateTroopPrice = (year: number): number =>
  year >= PRIVATE_TROOP_MODERN_YEAR ? PRIVATE_TROOP_PRICE_MODERN : PRIVATE_TROOP_PRICE;

/** 计算当前阶层与结社资格允许持有的死士人数上限 */
export const swornGuardCap = (classId: string, secretSocietyInvited: boolean): number => {
  if (classId === 'royal') {
    return 3;
  }
  if (classId === 'noble') {
    return 2;
  }
  if (classId === 'merchant') {
    return 1;
  }
  if (classId === 'middle' && secretSocietyInvited) {
    return 1;
  }
  return 0;
};

/** 计算私兵提供的家族排行榜影响力加成（每 5 人 +3，上限 +15） */
export const privateTroopInfluenceBonus = (privateTroops: number): number =>
  Math.min(15, Math.floor(Math.max(0, privateTroops) / 5) * 3);

/** 计算家奴、自由仆从、奴工、私兵与死士当月应缴总供养费（按 CPI 折算） */
export const monthlyRetainerCosts = (state: RetainerState, year: number, month = 1) => {
  const foodPerSlave = adjustForCpi(SLAVE_FOOD, year, month);
  const domesticFood = state.domesticSlaves * foodPerSlave;
  const estateFood = state.estateSlaves * foodPerSlave;
  const servantWages = state.hiredServants * adjustForCpi(HIRED_SERVANT_WAGE, year, month);
  const troopPay = state.privateTroops * adjustForCpi(PRIVATE_TROOP_WAGE, year, month);
  const excessTroops = Math.max(0, state.privateTroops - PRIVATE_TROOP_SUSPICION_THRESHOLD);
  const garrisonBribe = excessTroops > 0 ? excessTroops * adjustForCpi(PRIVATE_TROOP_GARRISON_BRIBE, year, month) : 0;
  const guardStipend = state.swornGuards * adjustForCpi(SWORN_GUARD_WAGE, year, month);
  return {
    foodPerSlave,
    domesticFood,
    estateFood,
    servantWages,
    troopPay,
    garrisonBribe,
    guardStipend,
    total: domesticFood + estateFood + servantWages + troopPay + garrisonBribe + guardStipend,
  };
};

/** 各类招募/购入资格校验上下文 */
export interface RetainerActionContext {
  isRegistered: boolean;
  classId: string;
  coins: number;
  year: number;
  month: number;
  retainers: RetainerState;
  hasRanchOrEstate: boolean;
  secretSocietyInvited: boolean;
}

export type RetainerKind = 'domesticSlave' | 'hiredServant' | 'estateSlave' | 'privateTroop' | 'swornGuard';

/** 返回不能招募/购入指定人员的原因；允许时返回 null */
export const retainerAddBlocked = (kind: RetainerKind, ctx: RetainerActionContext): string | null => {
  if (!ctx.isRegistered) {
    return i18n.t('retainers:blocked.notRegistered');
  }
  if (ctx.classId === 'slave') {
    return i18n.t('retainers:blocked.enslaved');
  }
  const soviet = isSovietEra(ctx.year, ctx.month);
  switch (kind) {
    case 'domesticSlave': {
      if (soviet) {
        return i18n.t('retainers:blocked.sovietSlavery');
      }
      const cap = DOMESTIC_SLAVE_CAP[ctx.classId as ClassId] ?? 0;
      if (cap <= 0) {
        return i18n.t('retainers:blocked.classTooLow');
      }
      if (ctx.retainers.domesticSlaves >= cap) {
        return i18n.t('retainers:blocked.atCap', { cap });
      }
      if (ctx.coins < DOMESTIC_SLAVE_PRICE) {
        return i18n.t('retainers:blocked.cashShort', { amount: DOMESTIC_SLAVE_PRICE.toLocaleString(), symbol: CURRENCY.symbol });
      }
      return null;
    }
    case 'hiredServant': {
      const cap = HIRED_SERVANT_CAP[ctx.classId as ClassId] ?? 0;
      if (cap <= 0) {
        return i18n.t('retainers:blocked.classTooLow');
      }
      if (ctx.retainers.hiredServants >= cap) {
        return i18n.t('retainers:blocked.atCap', { cap });
      }
      return null;
    }
    case 'estateSlave': {
      if (soviet) {
        return i18n.t('retainers:blocked.sovietSlavery');
      }
      if (!ctx.hasRanchOrEstate) {
        return i18n.t('retainers:blocked.needEstate');
      }
      if (ctx.retainers.estateSlaves >= ESTATE_SLAVE_CAP) {
        return i18n.t('retainers:blocked.atCap', { cap: ESTATE_SLAVE_CAP });
      }
      if (ctx.coins < ESTATE_SLAVE_PRICE) {
        return i18n.t('retainers:blocked.cashShort', { amount: ESTATE_SLAVE_PRICE.toLocaleString(), symbol: CURRENCY.symbol });
      }
      return null;
    }
    case 'privateTroop': {
      if (soviet) {
        return i18n.t('retainers:blocked.sovietArms');
      }
      const cap = PRIVATE_TROOP_CAP[ctx.classId as ClassId] ?? 0;
      if (cap <= 0) {
        return i18n.t('retainers:blocked.troopClass');
      }
      if (ctx.retainers.privateTroops >= cap) {
        return i18n.t('retainers:blocked.atCap', { cap });
      }
      const price = privateTroopPrice(ctx.year);
      if (ctx.coins < price) {
        return i18n.t('retainers:blocked.cashShort', { amount: price.toLocaleString(), symbol: CURRENCY.symbol });
      }
      return null;
    }
    case 'swornGuard': {
      if (soviet) {
        return i18n.t('retainers:blocked.sovietArms');
      }
      const cap = swornGuardCap(ctx.classId, ctx.secretSocietyInvited);
      if (cap <= 0) {
        return i18n.t('retainers:blocked.guardClass');
      }
      if (ctx.retainers.swornGuards >= cap) {
        return i18n.t('retainers:blocked.atCap', { cap });
      }
      if (ctx.coins < SWORN_GUARD_PRICE) {
        return i18n.t('retainers:blocked.cashShort', { amount: SWORN_GUARD_PRICE.toLocaleString(), symbol: CURRENCY.symbol });
      }
      return null;
    }
  }
};

/** 消耗 1 名死士替主挡灾；无死士可用时返回 null */
export const consumeSwornGuard = (state: RetainerState): RetainerState | null => {
  if (state.swornGuards <= 0) {
    return null;
  }
  return { ...state, swornGuards: state.swornGuards - 1 };
};

/** 1920.02 帝国覆亡时无偿强制解放全部家奴与庄园奴工，并强行缴械遣散全部私兵与死士 */
export const emancipateAndDisarm1920 = (
  state: RetainerState,
): {
  state: RetainerState;
  freedSlaves: number;
  disarmedTroops: number;
  dispersedGuards: number;
} => {
  const freedSlaves = state.domesticSlaves + state.estateSlaves;
  const disarmedTroops = state.privateTroops;
  const dispersedGuards = state.swornGuards;
  if (freedSlaves === 0 && disarmedTroops === 0 && dispersedGuards === 0) {
    return { state, freedSlaves: 0, disarmedTroops: 0, dispersedGuards: 0 };
  }
  return {
    state: {
      ...state,
      domesticSlaves: 0,
      estateSlaves: 0,
      privateTroops: 0,
      swornGuards: 0,
    },
    freedSlaves,
    disarmedTroops,
    dispersedGuards,
  };
};

/** 月度奴仆与私装结算结果 */
export interface RetainerMonthSettlement {
  state: RetainerState;
  paid: number;
  lootedCash: number;
  repDelta: number;
  healthDamage: number;
  notes: string[];
  logs: Array<[string, string, LifeLogI18n?]>;
}

/** 每月结算家奴口粮、仆从工钱、私兵军饷与死士密俸，处理欠饷哗变、逃亡、动乱反抗与走漏风声 */
export const settleRetainers = (
  input: {
    retainers: RetainerState;
    cash: number;
    year: number;
    month: number;
  },
  rng: () => number = Math.random,
): RetainerMonthSettlement => {
  let state = { ...input.retainers };
  let available = Math.max(0, input.cash);
  let paid = 0;
  let lootedCash = 0;
  let repDelta = 0;
  let healthDamage = 0;
  const notes: string[] = [];
  const logs: Array<[string, string, LifeLogI18n?]> = [];
  const event = currentRateEvent(input.year);

  // 1920.02 之后同步强制解放与缴械（正常推进已在政权更迭节点执行）
  if (isSovietEra(input.year, input.month)) {
    const cleared = emancipateAndDisarm1920(state);
    state = cleared.state;
  }

  const costs = monthlyRetainerCosts(state, input.year, input.month);

  // 1. 优先支付死士密俸（死士不逃跑，但欠饷会引发走漏风险提高）
  let guardUnpaid = false;
  if (costs.guardStipend > 0) {
    if (available >= costs.guardStipend) {
      available -= costs.guardStipend;
      paid += costs.guardStipend;
    } else {
      guardUnpaid = true;
      notes.push(i18n.t('game:monthNotes.guardUnpaid'));
    }
  }

  // 2. 支付私兵军饷与超编驻军打点费；欠饷时哗变逃散并劫走现金
  if (costs.troopPay > 0) {
    if (available >= costs.troopPay) {
      available -= costs.troopPay;
      paid += costs.troopPay;
      if (costs.garrisonBribe > 0) {
        if (available >= costs.garrisonBribe) {
          available -= costs.garrisonBribe;
          paid += costs.garrisonBribe;
          notes.push(i18n.t('game:monthNotes.garrisonBribe', { amount: costs.garrisonBribe.toLocaleString() }));
        } else {
          repDelta -= 2;
          notes.push(i18n.t('game:monthNotes.garrisonSuspicion'));
        }
      }
    } else {
      const deserted = Math.max(1, Math.ceil(state.privateTroops * TROOP_MUTINY_RATIO));
      state = { ...state, privateTroops: Math.max(0, state.privateTroops - deserted) };
      const loot = Math.min(available, deserted * adjustForCpi(PRIVATE_TROOP_WAGE, input.year, input.month));
      available -= loot;
      lootedCash += loot;
      repDelta -= 3;
      notes.push(i18n.t('game:monthNotes.troopMutiny', { count: deserted, loot: loot.toLocaleString() }));
      logs.push([
        '私兵欠饷哗变',
        `无力发饷，${deserted} 名私兵哗变散去${loot > 0 ? `，并劫走现金 ${loot.toLocaleString()} ${CURRENCY.symbol}` : ''}，声望 -3。`,
        {
          key: 'troopMutiny',
          params: { count: deserted, loot: loot.toLocaleString(), symbol: CURRENCY.symbol },
        },
      ]);
    }
  }

  // 3. 支付自由仆从工钱；欠薪时辞工离开
  if (costs.servantWages > 0) {
    if (available >= costs.servantWages) {
      available -= costs.servantWages;
      paid += costs.servantWages;
    } else {
      const quit = state.hiredServants;
      state = { ...state, hiredServants: 0 };
      notes.push(i18n.t('game:monthNotes.servantsQuit', { count: quit }));
    }
  }

  // 4. 支付家奴与庄园奴工口粮
  const totalSlaveFood = costs.domesticFood + costs.estateFood;
  let slavesUnfed = false;
  if (totalSlaveFood > 0) {
    if (available >= totalSlaveFood) {
      available -= totalSlaveFood;
      paid += totalSlaveFood;
    } else {
      slavesUnfed = true;
      notes.push(i18n.t('game:monthNotes.slavesUnfed'));
    }
  }

  if (paid > 0) {
    notes.push(i18n.t('game:monthNotes.retainerUpkeep', { amount: paid.toLocaleString() }));
  }

  // 5. 家奴与庄园奴工月度逃跑判定（私兵在编时非断粮逃跑率减半）
  const baseEscape = slavesUnfed ? SLAVE_ESCAPE_CHANCE_UNFED : event ? SLAVE_ESCAPE_CHANCE_EVENT : SLAVE_ESCAPE_CHANCE;
  const escapeChance = !slavesUnfed && state.privateTroops > 0 ? baseEscape * 0.5 : baseEscape;
  let escapedDomestic = 0;
  for (let i = 0; i < state.domesticSlaves; i++) {
    if (rng() < escapeChance) {
      escapedDomestic++;
    }
  }
  let escapedEstate = 0;
  for (let i = 0; i < state.estateSlaves; i++) {
    if (rng() < escapeChance) {
      escapedEstate++;
    }
  }
  if (escapedDomestic > 0 || escapedEstate > 0) {
    state = {
      ...state,
      domesticSlaves: state.domesticSlaves - escapedDomestic,
      estateSlaves: state.estateSlaves - escapedEstate,
    };
    const totalEscaped = escapedDomestic + escapedEstate;
    notes.push(i18n.t('game:monthNotes.retainerSlavesEscaped', { count: totalEscaped }));
    logs.push([
      `${totalEscaped} 名奴仆逃亡`,
      slavesUnfed
        ? `断粮之际，家中 ${totalEscaped} 名奴仆趁夜逃散。`
        : event
          ? `趁${event.title}动乱，家中 ${totalEscaped} 名奴仆逃散。`
          : `家中 ${totalEscaped} 名奴仆趁夜逃走。`,
      { key: 'retainerSlavesEscaped', params: { count: totalEscaped } },
    ]);
  }

  // 6. 动乱年份蓄奴反抗/失窃风险：私兵人数不低于奴隶数时当场镇压，否则失财受伤
  const remainingSlaves = state.domesticSlaves + state.estateSlaves;
  if (event && remainingSlaves > 0 && rng() < SLAVE_REVOLT_CHANCE_EVENT) {
    if (state.privateTroops >= remainingSlaves) {
      notes.push(i18n.t('game:monthNotes.revoltSuppressed'));
    } else {
      const stolen = Math.min(available, remainingSlaves * 1_200);
      available -= stolen;
      lootedCash += stolen;
      healthDamage += 4;
      notes.push(i18n.t('game:monthNotes.slaveRevolt', { amount: stolen.toLocaleString() }));
      logs.push([
        '奴工动乱劫财',
        `趁时局动荡，家中奴工哗变劫走 ${stolen.toLocaleString()} ${CURRENCY.symbol}，冲突中你受了轻伤。`,
        { key: 'slaveRevolt', params: { amount: stolen.toLocaleString(), symbol: CURRENCY.symbol } },
      ]);
    }
  }

  // 7. 死士走漏风声风险：花封口费打点宪兵，否则声望大损
  if (state.swornGuards > 0) {
    const exposeChance = guardUnpaid
      ? SWORN_GUARD_EXPOSURE_CRISIS * 2
      : event
        ? SWORN_GUARD_EXPOSURE_CRISIS
        : SWORN_GUARD_EXPOSURE_CHANCE;
    if (rng() < exposeChance) {
      const hush = adjustForCpi(SWORN_GUARD_HUSH_MONEY, input.year, input.month);
      if (available >= hush) {
        available -= hush;
        paid += hush;
        notes.push(i18n.t('game:monthNotes.guardHushPaid', { amount: hush.toLocaleString() }));
        logs.push([
          '暗卫风声走漏',
          `沙俄宪兵疑心府中私养死士，紧急花 ${hush.toLocaleString()} ${CURRENCY.symbol} 打点封口。`,
          { key: 'guardHushPaid', params: { amount: hush.toLocaleString(), symbol: CURRENCY.symbol } },
        ]);
      } else {
        repDelta -= 5;
        notes.push(i18n.t('game:monthNotes.guardExposed'));
        logs.push([
          '私养死士遭弹劾',
          '无力打点宪兵，府中私养死士之事传开，声望 -5。',
          { key: 'guardExposed' },
        ]);
      }
    }
  }

  return { state, paid, lootedCash, repDelta, healthDamage, notes, logs };
};

export { SLAVE_REPUTATION, FREE_SLAVE_REPUTATION };
