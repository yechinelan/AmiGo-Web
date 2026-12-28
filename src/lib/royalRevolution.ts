import { isSovietEra } from './historicalEvents';
import type { RenouncedTitleRecord } from './family';
import { isSecretSocietyMember, type OrgId } from './org';
import type { SimEventInstance } from './simEvents';
import { loadStored, saveStored } from './storage';

/** 皇族与贵族五幕革命剧本本地存档键（随家族传承保留，重置人生清空） */
export const ROYAL_REV_KEY = 'amigo_royal_revolution';

/** 三幕专属交互推演事件 ID（第二幕由历史大事件或布尔什维克支部触发，第五幕在 1920.02 终章结算） */
export const ROYAL_REV_AWAKENING_ID = 'royal_rev_awakening';
export const ROYAL_REV_CLAN_PURGE_ID = 'royal_rev_clan_purge';
export const ROYAL_REV_GARRISON_MUTINY_ID = 'royal_rev_garrison_mutiny';

/** 革命剧本专属史诗传家宝与成就 ID */
export const BROKEN_SIGNET_HEIRLOOM_ID = 'broken_signet';
export const ACHIEVEMENT_REBEL_PRINCE = 'rebel_prince';
export const ACHIEVEMENT_RED_DAWN_HEIR = 'red_dawn_heir';

export const ROYAL_REV_AWAKENING_MIN_YEAR = 1876;
export const ROYAL_REV_AWAKENING_CHANCE = 0.25;
export const ROYAL_REV_CLAN_PURGE_DELAY_MONTHS = 3;
export const ROYAL_REV_CLAN_PURGE_CHANCE = 0.35;
export const ROYAL_REV_MUTINY_MIN_YEAR = 1882;
export const ROYAL_REV_MUTINY_DELAY_MONTHS = 6;
export const ROYAL_REV_MUTINY_CHANCE = 0.3;

export const ROYAL_REV_FOUNDER_BONUS_REP = 12;
export const ROYAL_REV_VANGUARD_BONUS_REP = 6;

export type RoyalRevEndingId = 'red_prince_founder' | 'vanguard_reformer' | 'repentant_aristocrat';

/** 皇族与贵族革命剧本进度档案 */
export interface RoyalRevolutionState {
  awakened: boolean;
  awakeningChoice?: 'aid_exiles' | 'denounce_treaty';
  renounced: boolean;
  clanPurgeDone: boolean;
  clanPurgeYear?: number;
  clanPurgeMonth?: number;
  clanPurgeChoice?: 'burn_patent' | 'turn_retainers';
  mutinyDone: boolean;
  mutinyChoice?: 'peaceful_surrender' | 'lead_mutiny';
  merit: number;
  ending?: RoyalRevEndingId;
}

export const EMPTY_ROYAL_REV_STATE: RoyalRevolutionState = {
  awakened: false,
  renounced: false,
  clanPurgeDone: false,
  mutinyDone: false,
  merit: 0,
};

const monthOrdinal = (year: number, month: number): number => year * 12 + (month - 1);

/** 规范化存档中的革命剧本状态 */
export const sanitizeRoyalRevolution = (raw: unknown): RoyalRevolutionState => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_ROYAL_REV_STATE };
  }
  const obj = raw as Partial<RoyalRevolutionState>;
  const validEnding =
    obj.ending === 'red_prince_founder' || obj.ending === 'vanguard_reformer' || obj.ending === 'repentant_aristocrat'
      ? obj.ending
      : undefined;
  return {
    awakened: Boolean(obj.awakened),
    ...(obj.awakeningChoice === 'aid_exiles' || obj.awakeningChoice === 'denounce_treaty'
      ? { awakeningChoice: obj.awakeningChoice }
      : {}),
    renounced: Boolean(obj.renounced),
    clanPurgeDone: Boolean(obj.clanPurgeDone),
    ...(typeof obj.clanPurgeYear === 'number' && Number.isFinite(obj.clanPurgeYear)
      ? { clanPurgeYear: Math.floor(obj.clanPurgeYear) }
      : {}),
    ...(typeof obj.clanPurgeMonth === 'number' && Number.isFinite(obj.clanPurgeMonth)
      ? { clanPurgeMonth: Math.max(1, Math.min(12, Math.floor(obj.clanPurgeMonth))) }
      : {}),
    ...(obj.clanPurgeChoice === 'burn_patent' || obj.clanPurgeChoice === 'turn_retainers'
      ? { clanPurgeChoice: obj.clanPurgeChoice }
      : {}),
    mutinyDone: Boolean(obj.mutinyDone),
    ...(obj.mutinyChoice === 'peaceful_surrender' || obj.mutinyChoice === 'lead_mutiny'
      ? { mutinyChoice: obj.mutinyChoice }
      : {}),
    merit: typeof obj.merit === 'number' && Number.isFinite(obj.merit) && obj.merit > 0 ? Math.floor(obj.merit) : 0,
    ...(validEnding ? { ending: validEnding } : {}),
  };
};

export const loadRoyalRevolution = (): RoyalRevolutionState =>
  sanitizeRoyalRevolution(loadStored<unknown>(ROYAL_REV_KEY, EMPTY_ROYAL_REV_STATE));

export const saveRoyalRevolution = (state: RoyalRevolutionState): void => {
  saveStored(ROYAL_REV_KEY, sanitizeRoyalRevolution(state));
};

/** 判断推演事件定义 ID 是否属于皇子革命剧本链 */
export const isRoyalRevolutionEventId = (defId: string): boolean =>
  defId === ROYAL_REV_AWAKENING_ID || defId === ROYAL_REV_CLAN_PURGE_ID || defId === ROYAL_REV_GARRISON_MUTINY_ID;

/** 第二幕「断爵举义」触发时记录状态并累加起始革命功勋 */
export const recordRoyalRenunciation = (
  state: RoyalRevolutionState,
  fromClassId: 'noble' | 'royal',
  troopsCommitted: number,
): RoyalRevolutionState => {
  const baseMerit = fromClassId === 'royal' ? 20 : 12;
  const troopMerit = Math.min(15, Math.max(0, Math.floor(troopsCommitted)));
  return {
    ...state,
    renounced: true,
    merit: state.renounced ? state.merit : state.merit + baseMerit + troopMerit,
  };
};

/** 统计五幕革命剧本当前已完成幕数（0–5），供公民运动面板展示进度 */
export const royalRevCompletedActs = (state: RoyalRevolutionState, hasRenounced: boolean): number => {
  let done = 0;
  if (state.awakened) {
    done += 1;
  }
  if (state.renounced || hasRenounced) {
    done += 1;
  }
  if (state.clanPurgeDone) {
    done += 1;
  }
  if (state.mutinyDone) {
    done += 1;
  }
  if (state.ending) {
    done += 1;
  }
  return done;
};

export interface RoyalRevRollContext {
  state: RoyalRevolutionState;
  classId: string;
  age: number;
  year: number;
  month: number;
  renouncedTitle?: RenouncedTitleRecord;
  pendingSimEventIds: readonly string[];
}

/** 按当前身份、年月与已推进幕次检定是否触发下一幕皇子革命事件 */
export const rollRoyalRevolutionEvent = (
  ctx: RoyalRevRollContext,
  rng: () => number = Math.random,
): SimEventInstance | null => {
  const { state, classId, age, year, month, renouncedTitle, pendingSimEventIds } = ctx;
  if (age < 16 || isSovietEra(year, month)) {
    return null;
  }

  // 第一幕：潜流萌动（1876 年起在位的皇族或贵族触发）
  const isTitled = classId === 'royal' || classId === 'noble';
  if (!state.awakened && !renouncedTitle && isTitled && year >= ROYAL_REV_AWAKENING_MIN_YEAR) {
    if (!pendingSimEventIds.includes(ROYAL_REV_AWAKENING_ID) && rng() < ROYAL_REV_AWAKENING_CHANCE) {
      return {
        uid: `${ROYAL_REV_AWAKENING_ID}_${year}_${month}`,
        defId: ROYAL_REV_AWAKENING_ID,
        year,
        month,
      };
    }
    return null;
  }

  if (!renouncedTitle) {
    return null;
  }

  const nowOrd = monthOrdinal(year, month);
  const renounceOrd = monthOrdinal(renouncedTitle.year, renouncedTitle.month);

  // 第三幕：宗室追责与除籍风波（弃爵满 3 个月后触发）
  if (
    !state.clanPurgeDone &&
    nowOrd - renounceOrd >= ROYAL_REV_CLAN_PURGE_DELAY_MONTHS &&
    !pendingSimEventIds.includes(ROYAL_REV_CLAN_PURGE_ID)
  ) {
    if (rng() < ROYAL_REV_CLAN_PURGE_CHANCE) {
      return {
        uid: `${ROYAL_REV_CLAN_PURGE_ID}_${year}_${month}`,
        defId: ROYAL_REV_CLAN_PURGE_ID,
        year,
        month,
      };
    }
    return null;
  }

  // 第四幕：前夜密电 · 策反卫戍旧部（第三幕结束满 6 个月且不早于 1882 年触发）
  if (
    state.clanPurgeDone &&
    !state.mutinyDone &&
    year >= ROYAL_REV_MUTINY_MIN_YEAR &&
    !pendingSimEventIds.includes(ROYAL_REV_GARRISON_MUTINY_ID)
  ) {
    const purgeOrd =
      state.clanPurgeYear !== undefined && state.clanPurgeMonth !== undefined
        ? monthOrdinal(state.clanPurgeYear, state.clanPurgeMonth)
        : renounceOrd;
    if (nowOrd - purgeOrd >= ROYAL_REV_MUTINY_DELAY_MONTHS && rng() < ROYAL_REV_MUTINY_CHANCE) {
      return {
        uid: `${ROYAL_REV_GARRISON_MUTINY_ID}_${year}_${month}`,
        defId: ROYAL_REV_GARRISON_MUTINY_ID,
        year,
        month,
      };
    }
  }

  return null;
};

/** 计算第四幕「亲赴兵营号令倒戈」按旧部私兵规模与革命组织资历加成后的成功率 */
export const royalRevMutinySuccessChance = (
  renouncedTitle?: RenouncedTitleRecord,
  orgId?: OrgId | null,
): number => {
  const hasStrongBacking =
    (renouncedTitle?.troopsCommitted ?? 0) >= 10 ||
    orgId === 'bolshevik' ||
    isSecretSocietyMember(orgId ?? null);
  return hasStrongBacking ? 0.8 : 0.65;
};

/** 革命剧本专属推演事件结算附加效果 */
export interface RoyalRevEventEffect {
  state: RoyalRevolutionState;
  repDelta: number;
  grantSecretSociety: boolean;
  grantHeirloomId?: string;
  conservativeAffinityDelta: number;
}

/** 结算皇子革命剧本三幕交互事件对进度、功勋、结社资格、传家宝与宗室好感的影响 */
export const applyRoyalRevolutionChoice = (params: {
  defId: string;
  optionIndex: number;
  succeeded: boolean | null;
  state: RoyalRevolutionState;
  year: number;
  month: number;
}): RoyalRevEventEffect => {
  const { defId, optionIndex, succeeded, state, year, month } = params;

  if (defId === ROYAL_REV_AWAKENING_ID) {
    if (optionIndex === 0) {
      return {
        state: {
          ...state,
          awakened: true,
          awakeningChoice: 'aid_exiles',
          merit: state.merit + 10,
        },
        repDelta: 2,
        grantSecretSociety: true,
        conservativeAffinityDelta: 0,
      };
    }
    return {
      state: {
        ...state,
        awakened: true,
        awakeningChoice: 'denounce_treaty',
        merit: state.merit + (succeeded ? 20 : 10),
      },
      repDelta: succeeded ? 8 : 2,
      grantSecretSociety: Boolean(succeeded),
      conservativeAffinityDelta: -4,
    };
  }

  if (defId === ROYAL_REV_CLAN_PURGE_ID) {
    if (optionIndex === 0) {
      return {
        state: {
          ...state,
          renounced: true,
          clanPurgeDone: true,
          clanPurgeYear: year,
          clanPurgeMonth: month,
          clanPurgeChoice: 'burn_patent',
          merit: state.merit + 15,
        },
        repDelta: 6,
        grantSecretSociety: false,
        conservativeAffinityDelta: -5,
      };
    }
    return {
      state: {
        ...state,
        renounced: true,
        clanPurgeDone: true,
        clanPurgeYear: year,
        clanPurgeMonth: month,
        clanPurgeChoice: 'turn_retainers',
        merit: state.merit + (succeeded ? 25 : 8),
      },
      repDelta: succeeded ? 8 : 0,
      grantSecretSociety: false,
      conservativeAffinityDelta: -8,
    };
  }

  if (defId === ROYAL_REV_GARRISON_MUTINY_ID) {
    if (optionIndex === 0) {
      return {
        state: {
          ...state,
          renounced: true,
          clanPurgeDone: true,
          mutinyDone: true,
          mutinyChoice: 'peaceful_surrender',
          merit: state.merit + 20,
        },
        repDelta: 8,
        grantSecretSociety: false,
        conservativeAffinityDelta: 0,
      };
    }
    return {
      state: {
        ...state,
        renounced: true,
        clanPurgeDone: true,
        mutinyDone: true,
        mutinyChoice: 'lead_mutiny',
        merit: state.merit + (succeeded ? 35 : 10),
      },
      repDelta: succeeded ? 15 : 0,
      grantSecretSociety: false,
      ...(succeeded ? { grantHeirloomId: BROKEN_SIGNET_HEIRLOOM_ID } : {}),
      conservativeAffinityDelta: 0,
    };
  }

  return {
    state,
    repDelta: 0,
    grantSecretSociety: false,
    conservativeAffinityDelta: 0,
  };
};

/** 第五幕 1920.02 终章定鼎结算结果 */
export interface RoyalRevEndingResult {
  state: RoyalRevolutionState;
  ending: RoyalRevEndingId;
  bonusRep: number;
  grantBrokenSignet: boolean;
  achievementId: string | null;
}

/** 1920.02 阿苏建政时按弃爵档案与累计革命功勋评定三档历史终章结局 */
export const settleRoyalRevolution1920 = (
  state: RoyalRevolutionState,
  renouncedTitle: RenouncedTitleRecord,
  isBolshevik: boolean,
): RoyalRevEndingResult => {
  const synced = state.renounced ? state : recordRoyalRenunciation(state, renouncedTitle.fromClassId, renouncedTitle.troopsCommitted);
  const totalMerit = synced.merit + (isBolshevik ? 10 : 0);

  let ending: RoyalRevEndingId;
  let bonusRep = 0;
  let grantBrokenSignet = false;
  let achievementId: string | null = null;

  if (
    (renouncedTitle.fromClassId === 'royal' && totalMerit >= 50) ||
    (totalMerit >= 60 && isBolshevik)
  ) {
    ending = 'red_prince_founder';
    bonusRep = ROYAL_REV_FOUNDER_BONUS_REP;
    grantBrokenSignet = true;
    achievementId = ACHIEVEMENT_RED_DAWN_HEIR;
  } else if (totalMerit >= 25 || synced.clanPurgeDone || synced.mutinyDone) {
    ending = 'vanguard_reformer';
    bonusRep = ROYAL_REV_VANGUARD_BONUS_REP;
  } else {
    ending = 'repentant_aristocrat';
  }

  return {
    state: {
      ...synced,
      merit: totalMerit,
      ending,
    },
    ending,
    bonusRep,
    grantBrokenSignet,
    achievementId,
  };
};
