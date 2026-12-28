import type { CurrencyId } from '../data/currencies';
import { currentSeason, eraForDate, seasonById, type EraId, type SeasonId } from '../data/seasons';

/** 物价形成机制：单轨市场、官价与黑市双轨配给、大宗商品周期市场 */
export type MarketPricingMode = 'single_market' | 'dual_track_ration' | 'commodity_cycle';

/** 税制模型：帝国人头与附加税、苏维埃工资调节与无子女税、联邦累进与资本税 */
export type TaxRegime = 'imperial_feudal' | 'soviet_payroll' | 'federal_progressive';

/** 社会保障模式：教会救济、国家单位保障、现代社保与低保 */
export type WelfareRegime = 'church_relief' | 'state_guaranteed' | 'modern_social_security';

/** 住房制度：自由买卖、单位排队分配与合作社、首付按揭市场 */
export type HousingRegime = 'free_market' | 'state_allocation' | 'mortgage_market';

/** 教育学制：帝国三级学制、苏维埃扫盲与高等体系、联邦 6+3+3 义务教育 */
export type EducationSystem = 'three_tier_333' | 'soviet_literacy_and_higher' | 'compulsory_633';

/** 政治制度：君主制与秘密结社、苏维埃干部档案制、联邦多党两院国会制 */
export type PoliticsRegime = 'monarchy_secret_org' | 'single_party_cadre' | 'multiparty_inoga';

/** 联邦时期执政路线标识，用于驱动每 4 年预算案的税率与福利参数 */
export type FederalCoalitionId = 'federal_democratic' | 'left_coalition' | 'social_democratic';

/** 联邦时期四大支柱产业板块标识 */
export type FederalPillarSectorId = 'oil_gas' | 'shipping_ports' | 'tourism' | 'private_agri_sme';

/** 闭区间年月时间窗口，用于界定新经济政策或私有化等阶段性开放规则 */
export interface YearMonthWindow {
  startYear: number;
  startMonth: number;
  endYear: number;
  endMonth: number;
}

/** 时代金融与商业准入配置 */
export interface EraFinanceFeatures {
  stockExchangeEnabled: boolean;
  commercialBankingEnabled: boolean;
  singleStateSavingsBank: boolean;
  mortgageLendingEnabled: boolean;
  indexFundsEnabled: boolean;
  privateCompanyEnabled: boolean;
  nepWindow?: YearMonthWindow;
  privatizationWindow?: YearMonthWindow;
  pillarSectors?: readonly FederalPillarSectorId[];
}

/** 时代核心资源与身份约束配置 */
export interface EraResourceRules {
  pricingMode: MarketPricingMode;
  slaveryAllowed: boolean;
  privateRetainersAllowed: boolean;
  rationCouponsEnabled: boolean;
  blatEnabled: boolean;
  voucherAllocationEnabled: boolean;
}

/** 时代税收、福利、教育与政治治理配置 */
export interface EraGovernanceRules {
  taxRegime: TaxRegime;
  welfareRegime: WelfareRegime;
  housingRegime: HousingRegime;
  educationSystem: EducationSystem;
  politicsRegime: PoliticsRegime;
  electionCycleYears: number | null;
  supportsPlayerCampaign: boolean;
  supportsFederalTributeStory: boolean;
}

/** 单档跨时代现金兑换梯度：maxSourceAmount 为 null 表示超出前档后的最高适用档 */
export interface CashConversionTier {
  maxSourceAmount: number | null;
  sourcePerTarget: number;
}

/** 跨时代切换时的资产与货币结转规则 */
export interface EraTransitionRule {
  fromEra: EraId;
  toEra: EraId;
  triggerYear: number;
  triggerMonth: number;
  cashConversionTiers: readonly CashConversionTier[];
  cashCapTarget: number;
  /** 实物黄金是否免受纸币单户换币上限约束，原克重跨时代保留 */
  goldPreserved: boolean;
  /** 实物黄金在目标时代流通货币下的换币基准单价（每克） */
  goldTargetPricePerGram: number;
  grantsPrivatizationVoucher: boolean;
  grantsDistributedFarmland: boolean;
}

/** 跨时代现金折算结果：convertedCash 为直接到账现金，bondOverflow 为超额转存债券面值 */
export interface TransitionCashSettlement {
  convertedCash: number;
  bondOverflow: number;
}

/** 跨时代现金与实物黄金合并结转结果：实物黄金按原克重保留，不受现金单户上限截断 */
export interface TransitionAssetSettlement extends TransitionCashSettlement {
  preservedGoldGrams: number;
  goldValueInTarget: number;
}

/** 三赛季统一策略配置接口，供月度结算与各模块按时代分派规则，隔离跨赛季逻辑耦合 */
export interface EraProfile {
  era: EraId;
  seasonId: SeasonId;
  currency: CurrencyId;
  /** 时代专属持久化存档键（S1 沿用既有分散存档键，值为 null） */
  saveStorageKey: string | null;
  finance: EraFinanceFeatures;
  resources: EraResourceRules;
  governance: EraGovernanceRules;
  currencyReformYears: readonly number[];
}

/** 三赛季静态策略配置表 */
export const ERA_PROFILES: Readonly<Record<EraId, EraProfile>> = {
  imperial: {
    era: 'imperial',
    seasonId: 'S1',
    currency: 'imperial_ruble',
    saveStorageKey: null,
    finance: {
      stockExchangeEnabled: true,
      commercialBankingEnabled: true,
      singleStateSavingsBank: false,
      mortgageLendingEnabled: false,
      indexFundsEnabled: false,
      privateCompanyEnabled: true,
    },
    resources: {
      pricingMode: 'single_market',
      slaveryAllowed: true,
      privateRetainersAllowed: true,
      rationCouponsEnabled: false,
      blatEnabled: false,
      voucherAllocationEnabled: false,
    },
    governance: {
      taxRegime: 'imperial_feudal',
      welfareRegime: 'church_relief',
      housingRegime: 'free_market',
      educationSystem: 'three_tier_333',
      politicsRegime: 'monarchy_secret_org',
      electionCycleYears: null,
      supportsPlayerCampaign: false,
      supportsFederalTributeStory: false,
    },
    currencyReformYears: [],
  },
  soviet: {
    era: 'soviet',
    seasonId: 'S2',
    currency: 'soviet_ruble',
    saveStorageKey: 'amigo_soviet_economy',
    finance: {
      stockExchangeEnabled: false,
      commercialBankingEnabled: false,
      singleStateSavingsBank: true,
      mortgageLendingEnabled: false,
      indexFundsEnabled: false,
      privateCompanyEnabled: false,
      nepWindow: { startYear: 1921, startMonth: 3, endYear: 1928, endMonth: 12 },
    },
    resources: {
      pricingMode: 'dual_track_ration',
      slaveryAllowed: false,
      privateRetainersAllowed: false,
      rationCouponsEnabled: true,
      blatEnabled: true,
      voucherAllocationEnabled: false,
    },
    governance: {
      taxRegime: 'soviet_payroll',
      welfareRegime: 'state_guaranteed',
      housingRegime: 'state_allocation',
      educationSystem: 'soviet_literacy_and_higher',
      politicsRegime: 'single_party_cadre',
      electionCycleYears: null,
      supportsPlayerCampaign: false,
      supportsFederalTributeStory: false,
    },
    currencyReformYears: [1947, 1961, 1991],
  },
  federal: {
    era: 'federal',
    seasonId: 'S3',
    currency: 'nob_pound',
    saveStorageKey: 'amigo_federal_economy',
    finance: {
      stockExchangeEnabled: true,
      commercialBankingEnabled: true,
      singleStateSavingsBank: false,
      mortgageLendingEnabled: true,
      indexFundsEnabled: true,
      privateCompanyEnabled: true,
      privatizationWindow: { startYear: 1992, startMonth: 6, endYear: 1995, endMonth: 12 },
      pillarSectors: ['oil_gas', 'shipping_ports', 'tourism', 'private_agri_sme'],
    },
    resources: {
      pricingMode: 'commodity_cycle',
      slaveryAllowed: false,
      privateRetainersAllowed: false,
      rationCouponsEnabled: false,
      blatEnabled: false,
      voucherAllocationEnabled: true,
    },
    governance: {
      taxRegime: 'federal_progressive',
      welfareRegime: 'modern_social_security',
      housingRegime: 'mortgage_market',
      educationSystem: 'compulsory_633',
      politicsRegime: 'multiparty_inoga',
      electionCycleYears: 4,
      supportsPlayerCampaign: true,
      supportsFederalTributeStory: true,
    },
    currencyReformYears: [1992],
  },
};

/** 跨时代切换结转规则表（S1 -> S2 与 S2 -> S3） */
export const ERA_TRANSITIONS: readonly EraTransitionRule[] = [
  {
    fromEra: 'imperial',
    toEra: 'soviet',
    triggerYear: 1920,
    triggerMonth: 2,
    cashConversionTiers: [{ maxSourceAmount: null, sourcePerTarget: 10 }],
    cashCapTarget: 50_000,
    goldPreserved: true,
    goldTargetPricePerGram: 25,
    grantsPrivatizationVoucher: false,
    grantsDistributedFarmland: false,
  },
  {
    fromEra: 'soviet',
    toEra: 'federal',
    triggerYear: 1992,
    triggerMonth: 6,
    cashConversionTiers: [
      { maxSourceAmount: 10_000, sourcePerTarget: 50 },
      { maxSourceAmount: 50_000, sourcePerTarget: 100 },
      { maxSourceAmount: null, sourcePerTarget: 250 },
    ],
    cashCapTarget: 2_000,
    goldPreserved: true,
    goldTargetPricePerGram: 11,
    grantsPrivatizationVoucher: true,
    grantsDistributedFarmland: true,
  },
];

const toMonthIndex = (year: number, month: number): number => year * 12 + (month - 1);

const isWithinWindow = (window: YearMonthWindow | undefined, year: number, month: number): boolean => {
  if (!window) {
    return false;
  }
  const current = toMonthIndex(year, month);
  return current >= toMonthIndex(window.startYear, window.startMonth) && current <= toMonthIndex(window.endYear, window.endMonth);
};

/** 按时代标识获取对应的策略配置 */
export const eraProfileForEra = (era: EraId): EraProfile => ERA_PROFILES[era];

/** 按存档所处游戏年月解析对应的时代策略配置（连续存档动态分派） */
export const eraProfileForDate = (year: number, month = 1): EraProfile => eraProfileForEra(eraForDate(year, month));

/** 按赛季标识解析策略配置；未知赛季回退至当前生效赛季对应时代 */
export const eraProfileForSeason = (seasonId: string = currentSeason().id): EraProfile => {
  const season = seasonById(seasonId);
  const era = season ? season.era : currentSeason().era;
  return ERA_PROFILES[era];
};

/** 获取当前正在运行赛季对应的时代策略配置 */
export const activeEraProfile = (): EraProfile => eraProfileForSeason(currentSeason().id);

/** 判断指定时代在给定年月是否允许私人企业或个体作坊经营 */
export const isPrivateBusinessOpenAt = (profile: EraProfile, year: number, month: number): boolean => {
  if (profile.finance.privateCompanyEnabled) {
    return true;
  }
  return isWithinWindow(profile.finance.nepWindow, year, month);
};

/** 判断指定时代在给定年月是否处于私有化券认购窗口 */
export const isPrivatizationWindowAt = (profile: EraProfile, year: number, month: number): boolean =>
  isWithinWindow(profile.finance.privatizationWindow, year, month);

/** 查找两个相邻时代之间的资产结转规则 */
export const transitionRuleBetween = (fromEra: EraId, toEra: EraId): EraTransitionRule | undefined =>
  ERA_TRANSITIONS.find((rule) => rule.fromEra === fromEra && rule.toEra === toEra);

/** 按阶梯比例与单户上限计算跨时代换币结果，超出上限部分转为国债面值 */
export const convertTransitionCash = (sourceAmount: number, rule: EraTransitionRule): TransitionCashSettlement => {
  if (!Number.isFinite(sourceAmount) || sourceAmount <= 0) {
    return { convertedCash: 0, bondOverflow: 0 };
  }

  let consumed = 0;
  let totalTarget = 0;
  for (const tier of rule.cashConversionTiers) {
    if (consumed >= sourceAmount) {
      break;
    }
    const upperBound = tier.maxSourceAmount === null ? sourceAmount : Math.min(sourceAmount, tier.maxSourceAmount);
    const slice = Math.max(0, upperBound - consumed);
    if (slice > 0 && tier.sourcePerTarget > 0) {
      totalTarget += slice / tier.sourcePerTarget;
      consumed += slice;
    }
  }

  const flooredTarget = Math.floor(totalTarget);
  const convertedCash = Math.min(flooredTarget, rule.cashCapTarget);
  const bondOverflow = Math.max(0, flooredTarget - convertedCash);
  return { convertedCash, bondOverflow };
};

/** 合并结算跨时代纸币与实物黄金：纸币适用阶梯比例与单户上限，实物黄金按原克重完整跨时代保留 */
export const convertTransitionAssets = (
  assets: { sourceCash: number; goldGrams: number },
  rule: EraTransitionRule,
): TransitionAssetSettlement => {
  const cashSettlement = convertTransitionCash(assets.sourceCash, rule);
  const validGrams =
    rule.goldPreserved && Number.isFinite(assets.goldGrams) && assets.goldGrams > 0
      ? Math.floor(assets.goldGrams)
      : 0;
  return {
    ...cashSettlement,
    preservedGoldGrams: validGrams,
    goldValueInTarget: Math.round(validGrams * rule.goldTargetPricePerGram),
  };
};
