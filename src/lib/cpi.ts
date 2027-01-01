// 帝国物价指数（CPI）：1870 年为基准 1.00，随年代温和通胀并在战乱与政局动荡期跳涨。
// 用于生活开销、口粮、军饷、税收起征与股市锚定价的跨年代校准。

import { isSovietEra } from './historicalEvents';

/** 基准年份（1870 年物价指数 = 100） */
export const CPI_BASE_YEAR = 1870;

/** 和平时期年均物价漂移率（1.0%/年） */
export const CPI_ANNUAL_DRIFT = 0.01;

/** 名义工资对通胀的传导系数（滞后于物价，战乱期形成实际购买力挤压） */
export const WAGE_CPI_PASSTHROUGH = 0.65;

/** 单个历史动荡阶段的物价冲击区间 */
export type CpiShockKey = 'gnatis' | 'eagle' | 'rev1905' | 'ww1' | 'collapse';

export interface CpiShock {
  fromYear: number;
  toYear: number;
  multiplier: number;
  labelKey: CpiShockKey;
}

/** 1870–1920 卡罗尼亚帝国物价跳涨节点 */
export const CPI_SHOCKS: readonly CpiShock[] = [
  { fromYear: 1878, toYear: 1879, multiplier: 1.06, labelKey: 'gnatis' },
  { fromYear: 1880, toYear: 1881, multiplier: 1.12, labelKey: 'eagle' },
  { fromYear: 1905, toYear: 1906, multiplier: 1.1, labelKey: 'rev1905' },
  { fromYear: 1914, toYear: 1916, multiplier: 1.25, labelKey: 'ww1' },
  { fromYear: 1917, toYear: 1919, multiplier: 1.5, labelKey: 'collapse' },
];

/** 1920.02 进入阿苏初期后的过渡物价冲击倍数 */
export const SOVIET_TRANSITION_CPI_MULTIPLIER = 1.4;

/** 返回指定年份命中的动荡物价冲击；无冲击时返回 null */
export const activeCpiShock = (year: number): CpiShock | null =>
  CPI_SHOCKS.find((s) => year >= s.fromYear && year <= s.toYear) ?? null;

/** 计算指定年月的帝国物价倍数（1870 年 = 1.00） */
export const cpiMultiplier = (year: number, month = 1): number => {
  const yearsElapsed = Math.max(0, year - CPI_BASE_YEAR);
  const secular = Math.pow(1 + CPI_ANNUAL_DRIFT, yearsElapsed);
  const shock = isSovietEra(year, month)
    ? SOVIET_TRANSITION_CPI_MULTIPLIER
    : (activeCpiShock(year)?.multiplier ?? 1);
  return Math.round(secular * shock * 100) / 100;
};

/** 返回以 100 为基准的物价指数整数（1870 年 = 100） */
export const cpiIndex = (year: number, month = 1): number => Math.round(cpiMultiplier(year, month) * 100);

/** 按当前物价指数折算基础金额（四舍五入，不低于 0） */
export const adjustForCpi = (baseAmount: number, year: number, month = 1): number => {
  if (baseAmount <= 0) {
    return 0;
  }
  return Math.max(1, Math.round(baseAmount * cpiMultiplier(year, month)));
};

/** 计算名义工资随物价的滞后调整系数（物价大涨时实际工资下降） */
export const wageCpiMultiplier = (year: number, month = 1): number => {
  const cpi = cpiMultiplier(year, month);
  return Math.round((1 + (cpi - 1) * WAGE_CPI_PASSTHROUGH) * 100) / 100;
};

/** 历史时间点上的物价指数采样点 */
export interface CpiPoint {
  year: number;
  index: number;
  multiplier: number;
  shockKey: string | null;
}

/** 生成指定年份区间（含首尾）的年度物价指数曲线，用于物价界面展示 */
export const buildCpiSeries = (fromYear = CPI_BASE_YEAR, toYear = 1920): CpiPoint[] => {
  const points: CpiPoint[] = [];
  for (let y = fromYear; y <= toYear; y++) {
    const month = y >= 1920 ? 2 : 1;
    const shock = isSovietEra(y, month) ? 'soviet' : (activeCpiShock(y)?.labelKey ?? null);
    const multiplier = cpiMultiplier(y, month);
    points.push({
      year: y,
      index: Math.round(multiplier * 100),
      multiplier,
      shockKey: shock,
    });
  }
  return points;
};
