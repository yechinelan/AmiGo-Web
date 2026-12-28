// 赛季排名（第 55 题，方案 B：成就永久保留、榜单分期）：积分榜 + 本赛季速通榜。
// - 赛季积分 = 本赛季计分成就解锁数 × 10 + 本赛季获得的推演积分 + 家族阶层分（阶层序号 × 10，乞丐 0 … 皇族 60）
// - 速通用时：从「赛季开始」与「首次进入本赛季」中较晚的时间，到集齐本赛季计分成就的现实时间
// - 换赛季时保留既有成就墙、致谢播放记录与累计赠礼，仅重置本赛季推演积分、偷懒标记与测试码标记

import { currentSeason, seasonById } from '../data/seasons';
import { ACHIEVEMENTS_KEY, AchievementRecord, seasonTrackedAchievements } from './achievements';
import { classRank } from './lineage';
import i18n from '../i18n';

export const SEASON_ID_KEY = 'amigo_season_id';
export const SEASON_JOINED_KEY = 'amigo_season_joined_at';
export const SEASON_SIM_KEY = 'amigo_season_sim_points';
export const SEASON_LAZY_KEY = 'amigo_season_lazy';
export const SEASON_ARCHIVE_PREFIX = 'amigo_achievements_archive_';
/** 本赛季用过测试兑换码（第 57 题）：不上传赛季成绩 */
export const SEASON_CHEAT_KEY = 'amigo_season_cheat';

export const ACHIEVEMENT_POINTS = 10;
export const CLASS_POINTS = 10;

const readNum = (key: string, fallback: number) => {
  const n = Number(localStorage.getItem(key));
  return Number.isFinite(n) && localStorage.getItem(key) !== null ? n : fallback;
};

const resolveSeasonStartMs = (seasonId: string, startAtIso?: string): number => {
  if (startAtIso) {
    const parsed = Date.parse(startAtIso);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  const meta = seasonById(seasonId) ?? currentSeason();
  const parsed = Date.parse(meta.startAt);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * 进入游戏时调用：
 * - 第一次记录赛季：沿用已有成就；加入时间取「赛季开始」与「最早一项本赛季计分成就 / 现在」中较晚者
 * - 赛季已更换：留存上一赛季成就快照，完整保留成就墙、致谢播放与累计赠礼，仅重置本赛季推演积分、偷懒与测试码标记
 * 返回本赛季的加入时间（毫秒）
 */
export const ensureSeason = (now: number = Date.now()): number => {
  const season = currentSeason();
  const start = resolveSeasonStartMs(season.id, season.startAt);
  const stored = localStorage.getItem(SEASON_ID_KEY);
  if (stored === season.id) {
    return readNum(SEASON_JOINED_KEY, Math.max(start, now));
  }

  if (stored) {
    const old = localStorage.getItem(ACHIEVEMENTS_KEY);
    if (old) {
      localStorage.setItem(SEASON_ARCHIVE_PREFIX + stored, old);
    }
    localStorage.setItem(SEASON_JOINED_KEY, String(Math.max(start, now)));
  } else {
    let record: AchievementRecord = {};
    try {
      record = JSON.parse(localStorage.getItem(ACHIEVEMENTS_KEY) || '{}');
    } catch {
      record = {};
    }
    const trackedIds = new Set(seasonTrackedAchievements(season.id).map((a) => a.id));
    const inSeason = Object.entries(record)
      .filter(([id, t]) => trackedIds.has(id) && t >= start)
      .map(([, t]) => t);
    const earliest = inSeason.length > 0 ? Math.min(...inSeason) : now;
    localStorage.setItem(SEASON_JOINED_KEY, String(Math.max(start, Math.min(earliest, now))));
  }
  localStorage.setItem(SEASON_ID_KEY, season.id);
  localStorage.setItem(SEASON_SIM_KEY, '0');
  localStorage.removeItem(SEASON_LAZY_KEY);
  localStorage.removeItem(SEASON_CHEAT_KEY);
  return readNum(SEASON_JOINED_KEY, Math.max(start, now));
};

export const markSeasonCheat = () => localStorage.setItem(SEASON_CHEAT_KEY, 'true');
export const isSeasonCheat = () => localStorage.getItem(SEASON_CHEAT_KEY) === 'true';

/** 本赛季计入排名的已解锁成就（方案 B：S1 统计全部 S1 成就，S2+ 仅统计该赛季新增开放且不早于赛季起始时间解锁的成就） */
export const seasonAchievements = (
  record: AchievementRecord,
  seasonId: string = currentSeason().id,
  startAtIso?: string,
): string[] => {
  const start = resolveSeasonStartMs(seasonId, startAtIso);
  return seasonTrackedAchievements(seasonId)
    .filter((a) => (record[a.id] ?? 0) >= start)
    .map((a) => a.id);
};

export const addSeasonSimPoints = (delta: number) => {
  if (delta <= 0) {
    return;
  }
  localStorage.setItem(SEASON_SIM_KEY, String(readNum(SEASON_SIM_KEY, 0) + delta));
};
export const readSeasonSimPoints = () => readNum(SEASON_SIM_KEY, 0);

export const markSeasonLazy = () => localStorage.setItem(SEASON_LAZY_KEY, 'true');
export const isSeasonLazy = () => localStorage.getItem(SEASON_LAZY_KEY) === 'true';

export const seasonScore = (
  record: AchievementRecord,
  simPoints: number,
  classId: string,
  seasonId: string = currentSeason().id,
  startAtIso?: string,
): number =>
  seasonAchievements(record, seasonId, startAtIso).length * ACHIEVEMENT_POINTS +
  simPoints +
  Math.max(0, classRank(classId)) * CLASS_POINTS;

/** 本赛季全成就速通用时（毫秒）；本赛季未配置计分成就或尚未集齐时返回 null */
export const completionMs = (
  record: AchievementRecord,
  joinedAt: number,
  seasonId: string = currentSeason().id,
  startAtIso?: string,
): number | null => {
  const tracked = seasonTrackedAchievements(seasonId);
  if (tracked.length === 0) {
    return null;
  }
  const ids = seasonAchievements(record, seasonId, startAtIso);
  if (ids.length < tracked.length) {
    return null;
  }
  return Math.max(0, Math.max(...ids.map((id) => record[id])) - joinedAt);
};

/** 用时显示为「X 天 X 小时 X 分」 */
export const formatDuration = (ms: number): string => {
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return [d ? i18n.t('common:duration.day', { count: d }) : '', h ? i18n.t('common:duration.hour', { count: h }) : '', i18n.t('common:duration.minute', { count: m })].filter(Boolean).join(' ');
};
