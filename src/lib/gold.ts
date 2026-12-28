// 实物黄金储藏与贵金属柜台：
// - 玩家可在银行购入或变现实物黄金（金币、标准金条、大金砖），零利息但随 CPI 通胀与动荡期避险溢价保值
// - 跨时代换币（1920.02 帝国 -> 苏维埃、1992.06 苏维埃 -> 联邦）时，纸币受单户兑换上限约束，实物黄金按原克重完整保留
// - 买卖双向存在 4% 铸造与回收点差，防止同月短线无风险套利；代际传承完整继承，出生登记与重置人生清空

import { NOB_POUND_START_YEAR, currencyForDate, eraForDate } from '../data/seasons';
import { cpiMultiplier } from './cpi';
import { ERA_PROFILES, isPrivateBusinessOpenAt, transitionRuleBetween } from './eraProfile';

/** 实物黄金持仓本地与云端存档键（满足 amigo_ 白名单前缀） */
export const GOLD_KEY = 'amigo_gold_holdings';

/** 1870 年基准黄金中间价（100 ₽ / 克：10g 金币约 1,000 ₽，100g 金条约 10,000 ₽，1kg 大金砖约 100,000 ₽） */
export const GOLD_BASE_PRICE_PER_GRAM = 100;

/** 银行金柜买入溢价（铸造与成色检验费 +4%） */
export const GOLD_BUY_SPREAD = 0.04;

/** 银行金柜回收折价（熔炼与手续折价 -4%） */
export const GOLD_SELL_SPREAD = 0.04;

/** 黄金流水最多保留条数 */
export const GOLD_MAX_HISTORY = 50;

/** 单次交易达到该克重时写入人生大事日志 */
export const GOLD_LOG_THRESHOLD_GRAMS = 100;

/** 联邦时期诺镑黄金年均温和通胀漂移率 */
export const GOLD_FEDERAL_ANNUAL_DRIFT = 0.01;

/** 标准实物黄金规格预设 */
export interface GoldBarPreset {
  id: 'coin_10g' | 'bar_100g' | 'ingot_1kg';
  grams: number;
}

export const GOLD_BAR_PRESETS: readonly GoldBarPreset[] = [
  { id: 'coin_10g', grams: 10 },
  { id: 'bar_100g', grams: 100 },
  { id: 'ingot_1kg', grams: 1_000 },
];

export type GoldTxKind = 'buy' | 'sell';

/** 单笔实物黄金交易流水 */
export interface GoldTransaction {
  id: string;
  kind: GoldTxKind;
  grams: number;
  unitPrice: number;
  totalAmount: number;
  year: number;
  month: number;
}

/** 家族实物黄金持仓存档结构 */
export interface GoldHoldings {
  /** 持有标准足金总克重（整数克，不低于 0） */
  grams: number;
  /** 持仓累计买入成本（按当期流通币计价，卖出时按克重比例结转） */
  totalCost: number;
  /** 最近交易记录（按时间倒序） */
  transactions: GoldTransaction[];
}

export const EMPTY_GOLD_HOLDINGS: GoldHoldings = {
  grams: 0,
  totalCost: 0,
  transactions: [],
};

/** 不同历史阶段的银行黄金柜台交易准入状态 */
export type GoldTradeMode = 'open' | 'nep_limited' | 'sell_only_state';

export interface GoldTradePolicy {
  canBuy: boolean;
  canSell: boolean;
  mode: GoldTradeMode;
}

export type GoldTradeError = 'buy_suspended' | 'sell_suspended' | 'invalid_grams' | 'insufficient_cash' | 'insufficient_gold';

export type GoldBuyResult =
  | { ok: true; holdings: GoldHoldings; cost: number; unitPrice: number }
  | { ok: false; reason: GoldTradeError };

export type GoldSellResult =
  | { ok: true; holdings: GoldHoldings; proceeds: number; unitPrice: number; realizedPnl: number }
  | { ok: false; reason: GoldTradeError };

const SOVIET_GOLD_BASE = transitionRuleBetween('imperial', 'soviet')?.goldTargetPricePerGram ?? 25;
const FEDERAL_GOLD_BASE = transitionRuleBetween('soviet', 'federal')?.goldTargetPricePerGram ?? 11;

/** 规范化读取到的黄金存档对象，防范异常字段或非法负数 */
export const sanitizeGoldHoldings = (raw: unknown): GoldHoldings => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_GOLD_HOLDINGS, transactions: [] };
  }
  const obj = raw as Partial<GoldHoldings>;
  const grams = typeof obj.grams === 'number' && Number.isFinite(obj.grams) && obj.grams > 0 ? Math.floor(obj.grams) : 0;
  const totalCost =
    grams > 0 && typeof obj.totalCost === 'number' && Number.isFinite(obj.totalCost) && obj.totalCost >= 0
      ? Math.round(obj.totalCost)
      : 0;
  const transactions = Array.isArray(obj.transactions)
    ? obj.transactions
        .filter(
          (tx): tx is GoldTransaction =>
            Boolean(tx) &&
            typeof tx === 'object' &&
            (tx.kind === 'buy' || tx.kind === 'sell') &&
            typeof tx.grams === 'number' &&
            tx.grams > 0 &&
            typeof tx.unitPrice === 'number' &&
            tx.unitPrice > 0 &&
            typeof tx.totalAmount === 'number' &&
            tx.totalAmount >= 0 &&
            typeof tx.year === 'number' &&
            typeof tx.month === 'number',
        )
        .slice(0, GOLD_MAX_HISTORY)
    : [];
  return { grams, totalCost, transactions };
};

/** 从 localStorage 读取当前家族实物黄金持仓 */
export const loadGoldHoldings = (): GoldHoldings => {
  try {
    const raw = localStorage.getItem(GOLD_KEY);
    if (!raw) {
      return { ...EMPTY_GOLD_HOLDINGS, transactions: [] };
    }
    return sanitizeGoldHoldings(JSON.parse(raw));
  } catch (err) {
    console.warn('[黄金] 读取黄金持仓失败', err);
    return { ...EMPTY_GOLD_HOLDINGS, transactions: [] };
  }
};

/** 保存当前家族实物黄金持仓至 localStorage */
export const saveGoldHoldings = (holdings: GoldHoldings): GoldHoldings => {
  const clean = sanitizeGoldHoldings(holdings);
  try {
    localStorage.setItem(GOLD_KEY, JSON.stringify(clean));
  } catch (err) {
    console.warn('[黄金] 保存黄金持仓失败', err);
  }
  return clean;
};

/** 计算帝国时期历史战乱与动荡年份的黄金避险溢价倍数 */
export const goldCrisisPremium = (year: number, month = 1): number => {
  if (eraForDate(year, month) !== 'imperial') {
    return 1;
  }
  if (year >= 1917) {
    return 1.2;
  }
  if (year >= 1914) {
    return 1.12;
  }
  if ((year >= 1878 && year <= 1881) || (year >= 1905 && year <= 1906)) {
    return 1.06;
  }
  return 1;
};

/** 计算指定游戏年月的标准足金现货中间价（按当期流通币每克计价） */
export const goldSpotPricePerGram = (year: number, month = 1): number => {
  const currency = currencyForDate(year, month);
  if (currency.id === 'imperial_ruble') {
    return Math.max(1, Math.round(GOLD_BASE_PRICE_PER_GRAM * cpiMultiplier(year, month) * goldCrisisPremium(year, month)));
  }
  if (currency.id === 'soviet_ruble') {
    return SOVIET_GOLD_BASE;
  }
  const federalYears = Math.max(0, year - NOB_POUND_START_YEAR);
  return Math.max(1, Math.round(FEDERAL_GOLD_BASE * Math.pow(1 + GOLD_FEDERAL_ANNUAL_DRIFT, federalYears)));
};

/** 银行黄金柜台每克买入挂牌价（含铸造与检定溢价） */
export const goldBuyPricePerGram = (year: number, month = 1): number =>
  Math.max(1, Math.ceil(goldSpotPricePerGram(year, month) * (1 + GOLD_BUY_SPREAD)));

/** 银行黄金柜台每克回收挂牌价（扣除熔炼回收折价） */
export const goldSellPricePerGram = (year: number, month = 1): number =>
  Math.max(1, Math.floor(goldSpotPricePerGram(year, month) * (1 - GOLD_SELL_SPREAD)));

/** 判断指定游戏年月的银行黄金柜台交易准入政策 */
export const goldTradePolicyAt = (year: number, month = 1): GoldTradePolicy => {
  const era = eraForDate(year, month);
  if (era === 'imperial' || era === 'federal') {
    return { canBuy: true, canSell: true, mode: 'open' };
  }
  if (isPrivateBusinessOpenAt(ERA_PROFILES.soviet, year, month)) {
    return { canBuy: true, canSell: true, mode: 'nep_limited' };
  }
  return { canBuy: false, canSell: true, mode: 'sell_only_state' };
};

/** 按当期银行回收挂牌价计算持仓实物黄金的即时可变现市值 */
export const goldMarketValue = (holdings: Pick<GoldHoldings, 'grams'>, year: number, month = 1): number => {
  if (!Number.isFinite(holdings.grams) || holdings.grams <= 0) {
    return 0;
  }
  return Math.floor(holdings.grams) * goldSellPricePerGram(year, month);
};

/** 计算当前持仓黄金的每克平均买入成本 */
export const goldAverageCostPerGram = (holdings: Pick<GoldHoldings, 'grams' | 'totalCost'>): number => {
  if (holdings.grams <= 0) {
    return 0;
  }
  return Math.round(holdings.totalCost / holdings.grams);
};

/** 计算当前持仓黄金的账面浮动盈亏（按当期回收估值减去累计成本） */
export const goldUnrealizedPnl = (
  holdings: Pick<GoldHoldings, 'grams' | 'totalCost'>,
  year: number,
  month = 1,
): number => {
  if (holdings.grams <= 0) {
    return 0;
  }
  return goldMarketValue(holdings, year, month) - holdings.totalCost;
};

/** 购入指定克重的实物黄金（纯函数，不直接操作存储） */
export const buyGold = (
  holdings: GoldHoldings,
  grams: number,
  availableCash: number,
  year: number,
  month: number,
): GoldBuyResult => {
  const policy = goldTradePolicyAt(year, month);
  if (!policy.canBuy) {
    return { ok: false, reason: 'buy_suspended' };
  }
  if (!Number.isInteger(grams) || grams <= 0) {
    return { ok: false, reason: 'invalid_grams' };
  }
  const unitPrice = goldBuyPricePerGram(year, month);
  const cost = grams * unitPrice;
  if (availableCash < cost) {
    return { ok: false, reason: 'insufficient_cash' };
  }

  const tx: GoldTransaction = {
    id: `gold_buy_${year}_${month}_${Date.now()}_${grams}`,
    kind: 'buy',
    grams,
    unitPrice,
    totalAmount: cost,
    year,
    month,
  };
  const next: GoldHoldings = {
    grams: holdings.grams + grams,
    totalCost: holdings.totalCost + cost,
    transactions: [tx, ...holdings.transactions].slice(0, GOLD_MAX_HISTORY),
  };
  return { ok: true, holdings: next, cost, unitPrice };
};

/** 变现指定克重的实物黄金（纯函数，不直接操作存储） */
export const sellGold = (
  holdings: GoldHoldings,
  grams: number,
  year: number,
  month: number,
): GoldSellResult => {
  const policy = goldTradePolicyAt(year, month);
  if (!policy.canSell) {
    return { ok: false, reason: 'sell_suspended' };
  }
  if (!Number.isInteger(grams) || grams <= 0) {
    return { ok: false, reason: 'invalid_grams' };
  }
  if (grams > holdings.grams) {
    return { ok: false, reason: 'insufficient_gold' };
  }

  const unitPrice = goldSellPricePerGram(year, month);
  const proceeds = grams * unitPrice;
  const remainingGrams = holdings.grams - grams;
  const remainingCost =
    remainingGrams === 0 ? 0 : Math.round((holdings.totalCost * remainingGrams) / holdings.grams);
  const soldCostBasis = holdings.totalCost - remainingCost;
  const realizedPnl = proceeds - soldCostBasis;

  const tx: GoldTransaction = {
    id: `gold_sell_${year}_${month}_${Date.now()}_${grams}`,
    kind: 'sell',
    grams,
    unitPrice,
    totalAmount: proceeds,
    year,
    month,
  };
  const next: GoldHoldings = {
    grams: remainingGrams,
    totalCost: remainingCost,
    transactions: [tx, ...holdings.transactions].slice(0, GOLD_MAX_HISTORY),
  };
  return { ok: true, holdings: next, proceeds, unitPrice, realizedPnl };
};

/** 开发测试工具专用：直接向家族金库注入指定克重实物黄金 */
export const grantGoldForTesting = (
  holdings: GoldHoldings,
  grams: number,
  year: number,
  month: number,
): GoldHoldings => {
  if (!Number.isInteger(grams) || grams <= 0) {
    return holdings;
  }
  const unitPrice = goldSpotPricePerGram(year, month);
  return {
    grams: holdings.grams + grams,
    totalCost: holdings.totalCost + grams * unitPrice,
    transactions: holdings.transactions,
  };
};
