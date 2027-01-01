import { afterEach, describe, expect, it } from 'vitest';
import { CURRENCIES } from '../data/currencies';
import {
  ALL_SEASONS,
  CURRENCY,
  PLANNED_SEASONS,
  SEASONS,
  currencyForDate,
  currentSeason,
  eraForDate,
  isSeasonReleased,
  pastSeasons,
  seasonById,
} from '../data/seasons';
import { DEFAULT_LANGUAGE, changeLanguage, seasonText } from '../i18n';
import {
  ERA_PROFILES,
  activeEraProfile,
  convertTransitionAssets,
  convertTransitionCash,
  eraProfileForDate,
  eraProfileForEra,
  eraProfileForSeason,
  isPrivateBusinessOpenAt,
  isPrivatizationWindowAt,
  transitionRuleBetween,
} from './eraProfile';
import { isSyncableSaveKey } from './saveSchema';

afterEach(async () => {
  await changeLanguage(DEFAULT_LANGUAGE);
});

describe('赛季预留与 S1 运行隔离', () => {
  it('预留 S2 与 S3 后当前生效赛季、货币与历史赛季列表保持 S1 不变', () => {
    expect(SEASONS.map((season) => season.id)).toEqual(['S1']);
    expect(currentSeason().id).toBe('S1');
    expect(CURRENCY.id).toBe('imperial_ruble');
    expect(pastSeasons()).toEqual([]);
    expect(PLANNED_SEASONS.map((season) => season.id)).toEqual(['S2', 'S3']);
    expect(isSeasonReleased('S1')).toBe(true);
    expect(isSeasonReleased('S2')).toBe(false);
    expect(isSeasonReleased('S3')).toBe(false);
  });

  it('全部赛季均指向已登记货币并具备无中文泄漏的英文文案', async () => {
    await changeLanguage('en');
    const cjk = /[\u4e00-\u9fff]/;
    for (const season of ALL_SEASONS) {
      expect(CURRENCIES[season.currency]).toBeDefined();
      expect(seasonById(season.id)?.era).toBe(season.era);
      const text = seasonText(season);
      expect(text.name.length).toBeGreaterThan(0);
      expect(text.desc.length).toBeGreaterThan(0);
      expect(text.name).not.toMatch(cjk);
      expect(text.desc).not.toMatch(cjk);
    }
  });
});

describe('三赛季时代策略配置分派', () => {
  it('按赛季解析对应时代配置，未知赛季安全回退到当前运行时代', () => {
    expect(activeEraProfile().era).toBe('imperial');
    expect(eraProfileForSeason('S1').currency).toBe('imperial_ruble');
    expect(eraProfileForSeason('S2').currency).toBe('soviet_ruble');
    expect(eraProfileForSeason('S3').currency).toBe('nob_pound');
    expect(eraProfileForSeason('S99').era).toBe(activeEraProfile().era);
  });

  it('S2 与 S3 预留的专属存档键满足云存档同步白名单要求', () => {
    for (const profile of Object.values(ERA_PROFILES)) {
      if (profile.saveStorageKey !== null) {
        expect(isSyncableSaveKey(profile.saveStorageKey)).toBe(true);
      }
    }
  });

  it('私营企业准入在 S2 仅限新经济政策窗口开放，S1 与 S3 保持常开', () => {
    const imperial = eraProfileForEra('imperial');
    const soviet = eraProfileForEra('soviet');
    const federal = eraProfileForEra('federal');

    expect(isPrivateBusinessOpenAt(imperial, 1890, 6)).toBe(true);
    expect(isPrivateBusinessOpenAt(soviet, 1921, 2)).toBe(false);
    expect(isPrivateBusinessOpenAt(soviet, 1921, 3)).toBe(true);
    expect(isPrivateBusinessOpenAt(soviet, 1928, 12)).toBe(true);
    expect(isPrivateBusinessOpenAt(soviet, 1929, 1)).toBe(false);
    expect(isPrivateBusinessOpenAt(federal, 2005, 4)).toBe(true);
  });

  it('私有化券认购窗口仅在 S3 的 1992.06 至 1995.12 期间生效', () => {
    const soviet = eraProfileForEra('soviet');
    const federal = eraProfileForEra('federal');

    expect(isPrivatizationWindowAt(soviet, 1993, 1)).toBe(false);
    expect(isPrivatizationWindowAt(federal, 1992, 5)).toBe(false);
    expect(isPrivatizationWindowAt(federal, 1992, 6)).toBe(true);
    expect(isPrivatizationWindowAt(federal, 1995, 12)).toBe(true);
    expect(isPrivatizationWindowAt(federal, 1996, 1)).toBe(false);
  });
});

describe('跨时代现金阶梯换币与上限结转', () => {
  it('S2 切入 S3 时按三档比例累进折算，超出单户上限转存国债', () => {
    const rule = transitionRuleBetween('soviet', 'federal');
    expect(rule).toBeDefined();
    if (!rule) {
      return;
    }

    expect(convertTransitionCash(0, rule)).toEqual({ convertedCash: 0, bondOverflow: 0 });
    expect(convertTransitionCash(-500, rule)).toEqual({ convertedCash: 0, bondOverflow: 0 });
    expect(convertTransitionCash(Number.NaN, rule)).toEqual({ convertedCash: 0, bondOverflow: 0 });
    expect(convertTransitionCash(10_000, rule)).toEqual({ convertedCash: 200, bondOverflow: 0 });
    expect(convertTransitionCash(50_000, rule)).toEqual({ convertedCash: 600, bondOverflow: 0 });
    expect(convertTransitionCash(450_000, rule)).toEqual({ convertedCash: 2_000, bondOverflow: 200 });
  });

  it('按存档游戏年月动态分派时代、流通货币与时代策略（支持连续存档无缝跨代）', () => {
    expect(eraForDate(1870, 1)).toBe('imperial');
    expect(eraForDate(1920, 1)).toBe('imperial');
    expect(eraForDate(1920, 2)).toBe('soviet');
    expect(eraForDate(1991, 5)).toBe('soviet');
    expect(eraForDate(1991, 6)).toBe('federal');
    expect(eraForDate(2025, 1)).toBe('federal');

    expect(currencyForDate(1920, 1).id).toBe('imperial_ruble');
    expect(currencyForDate(1920, 2).id).toBe('soviet_ruble');
    expect(currencyForDate(1992, 5).id).toBe('soviet_ruble');
    expect(currencyForDate(1992, 6).id).toBe('nob_pound');

    expect(eraProfileForDate(1900, 6).era).toBe('imperial');
    expect(eraProfileForDate(1955, 8).era).toBe('soviet');
    expect(eraProfileForDate(1995, 10).era).toBe('federal');
  });

  it('S1 切入 S2 时按统一比例折算并截断超额现金至国家建设公债，实物黄金完整豁免上限', () => {
    const rule = transitionRuleBetween('imperial', 'soviet');
    expect(rule).toBeDefined();
    if (!rule) {
      return;
    }

    expect(convertTransitionCash(120_000, rule)).toEqual({ convertedCash: 12_000, bondOverflow: 0 });
    expect(convertTransitionCash(900_000, rule)).toEqual({ convertedCash: 50_000, bondOverflow: 40_000 });

    const withGold = convertTransitionAssets({ sourceCash: 500_000, goldGrams: 1_500 }, rule);
    expect(withGold).toEqual({
      convertedCash: 50_000,
      bondOverflow: 0,
      preservedGoldGrams: 1_500,
      goldValueInTarget: 37_500,
    });
  });

  it('S2 切入 S3 时实物黄金按原克重完整保留，规避 2,000 诺镑单户纸币上限', () => {
    const rule = transitionRuleBetween('soviet', 'federal');
    expect(rule).toBeDefined();
    if (!rule) {
      return;
    }

    const withGold = convertTransitionAssets({ sourceCash: 450_000, goldGrams: 1_000 }, rule);
    expect(withGold).toEqual({
      convertedCash: 2_000,
      bondOverflow: 200,
      preservedGoldGrams: 1_000,
      goldValueInTarget: 11_000,
    });
  });
});
