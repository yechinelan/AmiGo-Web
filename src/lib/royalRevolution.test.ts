import { beforeEach, describe, expect, it } from 'vitest';
import { buildDefaultAccounts } from './bank';
import { INITIAL_FAMILY_STATE, getHeirlooms, renounceTitleForRevolution } from './family';
import { RENOUNCE_1920_MERIT_REP } from './historicalEvents';
import { resolveLifeLogText } from './lifeLog';
import { advanceMonth, type MonthInput } from './monthTick';
import {
  ACHIEVEMENT_RED_DAWN_HEIR,
  BROKEN_SIGNET_HEIRLOOM_ID,
  EMPTY_ROYAL_REV_STATE,
  ROYAL_REV_AWAKENING_ID,
  ROYAL_REV_CLAN_PURGE_ID,
  ROYAL_REV_FOUNDER_BONUS_REP,
  ROYAL_REV_GARRISON_MUTINY_ID,
  ROYAL_REV_KEY,
  ROYAL_REV_VANGUARD_BONUS_REP,
  applyRoyalRevolutionChoice,
  isRoyalRevolutionEventId,
  recordRoyalRenunciation,
  rollRoyalRevolutionEvent,
  royalRevCompletedActs,
  royalRevMutinySuccessChance,
  sanitizeRoyalRevolution,
  settleRoyalRevolution1920,
} from './royalRevolution';
import { isSyncableSaveKey } from './saveSchema';
import { loadMarket } from './stockMarket';
import { EMPTY_RETAINERS } from './retainers';
import { EMPTY_TAX_STATE } from './tax';
import i18n, { DEFAULT_LANGUAGE, changeLanguage } from '../i18n';

const QUIET = () => 0.99;

const makeInput = (overrides: Partial<MonthInput> = {}): MonthInput => ({
  year: 1920,
  month: 1,
  nextYear: 1920,
  nextMonth: 2,
  isRegistered: true,
  birthRegisteredYear: 1878,
  currentAge: 50,
  playerName: '米哈伊尔·纳海',
  gender: '男',
  playerOccupation: '',
  playerTraits: [],
  appearance: null,
  godMode: false,
  playerLifespan: 85,
  coins: 50_000,
  health: 80,
  reputation: 40,
  family: {
    ...INITIAL_FAMILY_STATE,
    origin: { classId: 'royal', classLabel: '皇族', surname: '纳海', isValentine: false, members: [] },
  },
  disease: null,
  antibodies: [],
  guardianship: null,
  hasAuction: false,
  pendingSimEventIds: [],
  simRecent: {},
  bankAccounts: buildDefaultAccounts(20_000, 0),
  market: loadMarket(),
  properties: [],
  rental: null,
  vehicles: [],
  licenses: [],
  coachman: null,
  prison: null,
  job: null,
  childJob: null,
  retainers: { ...EMPTY_RETAINERS },
  taxState: { ...EMPTY_TAX_STATE },
  ...overrides,
});

beforeEach(async () => {
  localStorage.clear();
  await changeLanguage(DEFAULT_LANGUAGE);
});

describe('皇族与贵族五幕革命剧本流转', () => {
  it('存档键满足云存档同步白名单且非皇贵阶层不会触发第一幕密谈', () => {
    expect(isSyncableSaveKey(ROYAL_REV_KEY)).toBe(true);
    expect(isRoyalRevolutionEventId(ROYAL_REV_AWAKENING_ID)).toBe(true);
    expect(sanitizeRoyalRevolution(null)).toEqual(EMPTY_ROYAL_REV_STATE);

    const commonerRoll = rollRoyalRevolutionEvent(
      {
        state: EMPTY_ROYAL_REV_STATE,
        classId: 'commoner',
        age: 24,
        year: 1878,
        month: 4,
        pendingSimEventIds: [],
      },
      () => 0.01,
    );
    expect(commonerRoll).toBeNull();

    const sovietRoll = rollRoyalRevolutionEvent(
      {
        state: EMPTY_ROYAL_REV_STATE,
        classId: 'royal',
        age: 24,
        year: 1920,
        month: 2,
        pendingSimEventIds: [],
      },
      () => 0.01,
    );
    expect(sovietRoll).toBeNull();
  });

  it('按第一幕密谈 -> 第二幕弃爵 -> 第三幕除籍 -> 第四幕卫戍策反顺序推进并计算功勋与传家宝', () => {
    let rev = { ...EMPTY_ROYAL_REV_STATE };

    // 第一幕：1878 年皇族触发宫廷密谈
    const act1 = rollRoyalRevolutionEvent(
      {
        state: rev,
        classId: 'royal',
        age: 20,
        year: 1878,
        month: 3,
        pendingSimEventIds: [],
      },
      () => 0.05,
    );
    expect(act1?.defId).toBe(ROYAL_REV_AWAKENING_ID);
    const eff1 = applyRoyalRevolutionChoice({
      defId: ROYAL_REV_AWAKENING_ID,
      optionIndex: 1,
      succeeded: true,
      state: rev,
      year: 1878,
      month: 3,
    });
    rev = eff1.state;
    expect(rev.awakened).toBe(true);
    expect(eff1.grantSecretSociety).toBe(true);
    expect(eff1.repDelta).toBe(8);

    // 第二幕：1880.04 皇族率 12 名私兵弃爵投义
    const royalFam = makeInput().family;
    const renouncedFam = renounceTitleForRevolution(royalFam, 1880, 4, 12, 'eagle_uprising_1880').state;
    rev = recordRoyalRenunciation(rev, 'royal', 12);
    expect(rev.renounced).toBe(true);
    expect(royalRevCompletedActs(rev, true)).toBe(2);

    // 弃爵未满 3 个月不触发第三幕
    const tooEarlyAct3 = rollRoyalRevolutionEvent(
      {
        state: rev,
        classId: 'commoner',
        age: 22,
        year: 1880,
        month: 6,
        renouncedTitle: renouncedFam.renouncedTitle,
        pendingSimEventIds: [],
      },
      () => 0.01,
    );
    expect(tooEarlyAct3).toBeNull();

    // 满 3 个月后触发第三幕宗室除籍
    const act3 = rollRoyalRevolutionEvent(
      {
        state: rev,
        classId: 'commoner',
        age: 22,
        year: 1880,
        month: 7,
        renouncedTitle: renouncedFam.renouncedTitle,
        pendingSimEventIds: [],
      },
      () => 0.05,
    );
    expect(act3?.defId).toBe(ROYAL_REV_CLAN_PURGE_ID);
    const eff3 = applyRoyalRevolutionChoice({
      defId: ROYAL_REV_CLAN_PURGE_ID,
      optionIndex: 1,
      succeeded: true,
      state: rev,
      year: 1880,
      month: 7,
    });
    rev = eff3.state;
    expect(rev.clanPurgeDone).toBe(true);
    expect(eff3.conservativeAffinityDelta).toBeLessThan(0);

    // 第四幕卫戍策反：1882 年后且距第三幕满 6 个月触发，私兵 ≥ 10 令胜率提升至 80%
    expect(royalRevMutinySuccessChance(renouncedFam.renouncedTitle, null)).toBe(0.8);
    expect(royalRevMutinySuccessChance({ ...renouncedFam.renouncedTitle!, troopsCommitted: 3 }, null)).toBe(0.65);
    expect(royalRevMutinySuccessChance({ ...renouncedFam.renouncedTitle!, troopsCommitted: 3 }, 'bolshevik')).toBe(0.8);

    const act4 = rollRoyalRevolutionEvent(
      {
        state: rev,
        classId: 'commoner',
        age: 25,
        year: 1883,
        month: 2,
        renouncedTitle: renouncedFam.renouncedTitle,
        pendingSimEventIds: [],
      },
      () => 0.05,
    );
    expect(act4?.defId).toBe(ROYAL_REV_GARRISON_MUTINY_ID);
    const eff4 = applyRoyalRevolutionChoice({
      defId: ROYAL_REV_GARRISON_MUTINY_ID,
      optionIndex: 1,
      succeeded: true,
      state: rev,
      year: 1883,
      month: 2,
    });
    rev = eff4.state;
    expect(rev.mutinyDone).toBe(true);
    expect(eff4.grantHeirloomId).toBe(BROKEN_SIGNET_HEIRLOOM_ID);
    expect(royalRevCompletedActs(rev, true)).toBe(4);
  });

  it('1920.02 终章按累计功勋评定三档结局，并在月结中授予断纹王印、成就与英文化日志', async () => {
    const renouncedRecord = {
      fromClassId: 'royal' as const,
      year: 1880,
      month: 4,
      troopsCommitted: 15,
      source: 'eagle_uprising_1880' as const,
    };

    const low = settleRoyalRevolution1920(
      { ...EMPTY_ROYAL_REV_STATE, renounced: true, merit: 15 },
      { ...renouncedRecord, fromClassId: 'noble', troopsCommitted: 2 },
      false,
    );
    expect(low.ending).toBe('repentant_aristocrat');
    expect(low.bonusRep).toBe(0);

    const mid = settleRoyalRevolution1920(
      { ...EMPTY_ROYAL_REV_STATE, renounced: true, clanPurgeDone: true, merit: 30 },
      { ...renouncedRecord, fromClassId: 'noble', troopsCommitted: 5 },
      false,
    );
    expect(mid.ending).toBe('vanguard_reformer');
    expect(mid.bonusRep).toBe(ROYAL_REV_VANGUARD_BONUS_REP);

    // 完整皇族开国功勋结局走 advanceMonth(1920.02)
    const royalFam = renounceTitleForRevolution(makeInput().family, 1880, 4, 15, 'eagle_uprising_1880').state;
    const highState = {
      ...EMPTY_ROYAL_REV_STATE,
      awakened: true,
      renounced: true,
      clanPurgeDone: true,
      mutinyDone: true,
      merit: 75,
    };
    const res = advanceMonth(
      makeInput({
        family: royalFam,
        royalRevState: highState,
      }),
      QUIET,
    );

    expect(res.royalRevState?.ending).toBe('red_prince_founder');
    expect(res.achievements).toContain(ACHIEVEMENT_RED_DAWN_HEIR);
    expect(res.repDelta).toBeGreaterThanOrEqual(RENOUNCE_1920_MERIT_REP + ROYAL_REV_FOUNDER_BONUS_REP);
    expect(getHeirlooms(res.family).some((h) => h.id === BROKEN_SIGNET_HEIRLOOM_ID)).toBe(true);

    const endingLog = res.logs.find((entry) => entry[4]?.key === 'royalRevEnding');
    expect(endingLog).toBeDefined();

    await changeLanguage('en');
    const cjk = /[\u4e00-\u9fff]/;
    const localized = resolveLifeLogText(
      {
        title: endingLog![1],
        desc: endingLog![2],
        i18n: endingLog![4],
      },
      i18n.getFixedT('en', 'log'),
    );
    expect(localized.title).not.toMatch(cjk);
    expect(localized.desc).not.toMatch(cjk);
    expect(localized.title).toContain('Founding Hero');
  });
});
