// 赛季（第 55 题）：大版本更新（更改底层逻辑、新增玩法、开放阿苏 / 联邦后续年代）时在末尾新增一个赛季。
// 新增赛季采用连续存档模式（方案 B）：老玩家既有存档与成就墙完整保留，新赛季榜单仅统计新赛季新增成就与积分。
// 货币既可按赛季配置读取（CURRENCY），也可按当前存档所处游戏年月通过 currencyForDate(year, month) 动态分派。

import { CURRENCIES, CurrencyDef, CurrencyId } from './currencies';

/** 阿米诺斯苏维埃时代起始年月（1920.02 帝国覆亡） */
export const SOVIET_ERA_START_YEAR = 1920;
export const SOVIET_ERA_START_MONTH = 2;

/** 阿米诺斯联邦共和国时代起始年月（1991.05.30《独立宪章》签署后次月起切入） */
export const FEDERAL_ERA_START_YEAR = 1991;
export const FEDERAL_ERA_START_MONTH = 6;

/** 联邦诺镑（ANP）正式发行换币年月（1991.06–1992.05 为独立过渡通胀年） */
export const NOB_POUND_START_YEAR = 1992;
export const NOB_POUND_START_MONTH = 6;

/** 游戏覆盖的三大历史时代标识，用于分派时代策略配置 */
export type EraId = 'imperial' | 'soviet' | 'federal';

/** 赛季唯一标识：S1 帝国、S2 阿米诺斯苏维埃、S3 阿米诺斯联邦共和国 */
export type SeasonId = 'S1' | 'S2' | 'S3';

/** 赛季发布状态：仅 active 与 archived 参与当前运行与排行，planned 仅作元数据预留 */
export type SeasonStatus = 'active' | 'planned' | 'archived';

/** 赛季元数据定义，描述时代归属、时间范围、截止节点与通行货币 */
export interface SeasonDef {
  id: SeasonId;
  name: string;
  era: EraId;
  status: SeasonStatus;
  /** 对应的游戏版本号（src/version.ts）；规划中赛季为空字符串 */
  version: string;
  /** 开始时间（ISO 字符串，现实时间）；规划中赛季为空字符串 */
  startAt: string;
  desc: string;
  /** 本赛季游戏内起始年份 */
  startGameYear: number;
  /** 本赛季游戏内起始月份（1–12） */
  startGameMonth: number;
  /** 本赛季推演到游戏内的哪一年（含）为止；之后要等下一赛季开放 */
  endGameYear?: number;
  /** 本赛季截止年份的最后可推进月份（1–12，缺省为 12） */
  endGameMonth?: number;
  /** 截止年份发生的历史事件（提示用） */
  endEvent?: string;
  /** 本赛季使用的货币 */
  currency: CurrencyId;
}

/** 已正式开放的赛季列表（最后一项为当前运行赛季） */
export const SEASONS: SeasonDef[] = [
  {
    id: 'S1',
    name: '第一赛季 · 卡罗尼亚帝国',
    era: 'imperial',
    status: 'active',
    version: 'dev-beta-2208',
    startAt: '2026-11-15T00:00:00+08:00',
    desc: '1870 年起的卡罗尼亚帝国时代。',
    startGameYear: 1870,
    startGameMonth: 1,
    currency: 'imperial_ruble',
    endGameYear: 1920,
    endGameMonth: 1,
    endEvent: '卡罗尼亚帝国覆亡（1920.02 起阿苏时代待第二赛季开放）',
  },
];

/** 尚未开放的未来赛季元数据预留（不进入 SEASONS，不影响当前 S1 运行与排行） */
export const PLANNED_SEASONS: readonly SeasonDef[] = [
  {
    id: 'S2',
    name: '第二赛季 · 阿米诺斯苏维埃',
    era: 'soviet',
    status: 'planned',
    version: '',
    startAt: '',
    desc: '1920 年 2 月至 1991 年 5 月的阿米诺斯苏维埃时期。',
    startGameYear: 1920,
    startGameMonth: 2,
    currency: 'soviet_ruble',
    endGameYear: 1991,
    endGameMonth: 5,
    endEvent: '1991 年 5 月《独立宪章》签署（联邦时代待第三赛季开放）',
  },
  {
    id: 'S3',
    name: '第三赛季 · 阿米诺斯联邦共和国',
    era: 'federal',
    status: 'planned',
    version: '',
    startAt: '',
    desc: '1991 年 5 月《独立宪章》签署起的阿米诺斯联邦共和国时期。',
    startGameYear: 1991,
    startGameMonth: 5,
    currency: 'nob_pound',
  },
];

/** 全部赛季定义（已开放赛季在前，规划中赛季在后） */
export const ALL_SEASONS: readonly SeasonDef[] = [...SEASONS, ...PLANNED_SEASONS];

/** 当前赛季：已开放赛季列表的最后一个 */
export const currentSeason = (): SeasonDef => SEASONS[SEASONS.length - 1];

/** 当前赛季的货币：界面上的金额符号、货币名称与图标都从这里读取 */
export const CURRENCY: CurrencyDef = CURRENCIES[currentSeason().currency];

/** 以往赛季：除当前赛季外，按时间倒序 */
export const pastSeasons = (): SeasonDef[] => SEASONS.slice(0, -1).reverse();

/** 按赛季 ID 查询元数据（含尚未开放的规划赛季） */
export const seasonById = (id: string): SeasonDef | undefined => ALL_SEASONS.find((season) => season.id === id);

/** 判断指定赛季是否已正式开放 */
export const isSeasonReleased = (id: string): boolean => SEASONS.some((season) => season.id === id);

const toYearMonthNumber = (year: number, month: number): number => year * 12 + (month - 1);

/** 按存档所处游戏年月判定所属历史时代（用于连续存档跨时代分派） */
export const eraForDate = (year: number, month = 1): EraId => {
  const current = toYearMonthNumber(year, month);
  if (current >= toYearMonthNumber(FEDERAL_ERA_START_YEAR, FEDERAL_ERA_START_MONTH)) {
    return 'federal';
  }
  if (current >= toYearMonthNumber(SOVIET_ERA_START_YEAR, SOVIET_ERA_START_MONTH)) {
    return 'soviet';
  }
  return 'imperial';
};

/** 按存档所处游戏年月判定法定流通货币（1991.06–1992.05 过渡年仍用苏维埃卢布，1992.06 起改用诺镑） */
export const currencyForDate = (year: number, month = 1): CurrencyDef => {
  const current = toYearMonthNumber(year, month);
  if (current >= toYearMonthNumber(NOB_POUND_START_YEAR, NOB_POUND_START_MONTH)) {
    return CURRENCIES.nob_pound;
  }
  if (current >= toYearMonthNumber(SOVIET_ERA_START_YEAR, SOVIET_ERA_START_MONTH)) {
    return CURRENCIES.soviet_ruble;
  }
  return CURRENCIES.imperial_ruble;
};
