import { beforeEach, describe, expect, it } from 'vitest';
import { currentSeason } from '../data/seasons';
import {
  ACHIEVEMENTS_KEY,
  AchievementRecord,
  CREDITS_SEEN_KEY,
  GIFTS_GIVEN_KEY,
  activeAchievementsForSeason,
  seasonTrackedAchievements,
} from './achievements';
import {
  ACHIEVEMENT_POINTS,
  CLASS_POINTS,
  completionMs,
  ensureSeason,
  isSeasonCheat,
  isSeasonLazy,
  markSeasonCheat,
  markSeasonLazy,
  readSeasonSimPoints,
  addSeasonSimPoints,
  SEASON_ARCHIVE_PREFIX,
  SEASON_ID_KEY,
  seasonAchievements,
  seasonScore,
} from './season';
import { classRank } from './lineage';

const START = Date.parse(currentSeason().startAt);
const HOUR = 60 * 60 * 1000;

const ACTIVE = activeAchievementsForSeason();

/** 当前赛季生效的全部成就都在赛季开始后的某个时间解锁 */
const allUnlockedAt = (time: number): AchievementRecord => Object.fromEntries(ACTIVE.map((a) => [a.id, time]));

beforeEach(() => localStorage.clear());

describe('本赛季成就与方案 B 榜单分期', () => {
  it('赛季开始前解锁的成就不算本赛季，且 S2 专属成就 eighty 不计入 S1', () => {
    const [before, after] = ACTIVE;
    const ids = seasonAchievements({ [before.id]: START - 1, [after.id]: START, eighty: START });
    expect(ids).toEqual([after.id]);
  });

  it('S2 榜单仅追踪 S2 新增开放的成就，老玩家旧成就时间戳不阻断 S2 积分与速通', () => {
    const s2Tracked = seasonTrackedAchievements('S2');
    expect(s2Tracked.map((a) => a.id)).toEqual(['eighty']);

    const s2StartIso = '2027-06-01T00:00:00+08:00';
    const s2StartMs = Date.parse(s2StartIso);
    const veteranRecord: AchievementRecord = {
      ...allUnlockedAt(START + HOUR),
      eighty: s2StartMs + 4 * HOUR,
    };

    expect(seasonAchievements(veteranRecord, 'S2', s2StartIso)).toEqual(['eighty']);
    expect(seasonScore(veteranRecord, 50, 'commoner', 'S2', s2StartIso)).toBe(
      ACHIEVEMENT_POINTS + 50 + classRank('commoner') * CLASS_POINTS,
    );
    expect(completionMs(veteranRecord, s2StartMs + HOUR, 'S2', s2StartIso)).toBe(3 * HOUR);
  });

  it('尚未配置新增成就的未来赛季（S3）速通用时返回 null', () => {
    expect(seasonTrackedAchievements('S3')).toEqual([]);
    const record = allUnlockedAt(START + HOUR);
    expect(completionMs(record, START, 'S3', '2028-01-01T00:00:00+08:00')).toBeNull();
  });
});

describe('全成就用时', () => {
  it('未集齐时为 null', () => {
    const record = allUnlockedAt(START + HOUR);
    delete record[ACTIVE[0].id];
    expect(completionMs(record, START)).toBeNull();
  });

  it('从加入时间算到最后一项成就的解锁时间', () => {
    const record = allUnlockedAt(START + HOUR);
    record[ACTIVE[0].id] = START + 3 * HOUR;
    expect(completionMs(record, START + HOUR)).toBe(2 * HOUR);
  });
});

describe('进入赛季（连续存档与成就保留）', () => {
  it('首次记录赛季时，加入时间取最早一项本赛季成就的解锁时间', () => {
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify({ [ACTIVE[0].id]: START + 5 * HOUR, [ACTIVE[1].id]: START + 2 * HOUR }));
    expect(ensureSeason(START + 10 * HOUR)).toBe(START + 2 * HOUR);
  });

  it('换赛季时留存上一赛季快照并永久保留成就墙、致谢与累计赠礼，仅重置当季积分、偷懒与测试码标记', () => {
    const old = JSON.stringify(allUnlockedAt(START));
    localStorage.setItem(SEASON_ID_KEY, 'S0');
    localStorage.setItem(ACHIEVEMENTS_KEY, old);
    localStorage.setItem(CREDITS_SEEN_KEY, 'true');
    localStorage.setItem(GIFTS_GIVEN_KEY, '42');
    addSeasonSimPoints(50);
    markSeasonLazy();
    markSeasonCheat();

    ensureSeason(START + HOUR);

    expect(localStorage.getItem(SEASON_ARCHIVE_PREFIX + 'S0')).toBe(old);
    expect(localStorage.getItem(ACHIEVEMENTS_KEY)).toBe(old);
    expect(localStorage.getItem(CREDITS_SEEN_KEY)).toBe('true');
    expect(localStorage.getItem(GIFTS_GIVEN_KEY)).toBe('42');
    expect(readSeasonSimPoints()).toBe(0);
    expect(isSeasonLazy()).toBe(false);
    expect(isSeasonCheat()).toBe(false);
    expect(localStorage.getItem(SEASON_ID_KEY)).toBe(currentSeason().id);
  });

  it('同一赛季内再次进入不会清空进度', () => {
    ensureSeason(START + HOUR);
    addSeasonSimPoints(30);
    markSeasonLazy();
    ensureSeason(START + 2 * HOUR);
    expect(readSeasonSimPoints()).toBe(30);
    expect(isSeasonLazy()).toBe(true);
  });
});
