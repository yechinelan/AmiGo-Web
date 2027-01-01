import i18n from '../i18n';
import { CURRENCY } from '../data/seasons';
import { currentRateEvent } from './bank';
import { adjustForCpi, cpiMultiplier } from './cpi';
import { isSovietEra } from './historicalEvents';
import type { ClassId } from './lineage';
import type { LifeLogI18n } from './lifeLog';
import type { SimEventInstance } from './simEvents';
import { loadStored, saveStored } from './storage';

/** 家族名下农场本地存档键（随家族传承保留，重置人生清空） */
export const FARMS_KEY = 'amigo_farms';
/** 农场时代改革与国营农场管理委员档案存档键（随家族传承保留，重置人生清空） */
export const FARM_META_KEY = 'amigo_farm_meta';

export type FarmTierId = 'homestead' | 'manor_farm' | 'great_estate';
export type CropId =
  | 'spring_wheat'
  | 'winter_wheat'
  | 'alfalfa'
  | 'cotton'
  | 'beet_potato'
  | 'vineyard'
  | 'sheep'
  | 'cattle';
export type CropCategory = 'grain' | 'forage' | 'cash_crop' | 'hardy' | 'perennial' | 'livestock';
export type FacilityId = 'irrigation' | 'granary' | 'wineryDryer' | 'steamTractors';
export type FarmSeasonStage = 'spring' | 'summer' | 'autumn' | 'winter';

export const MAX_FARMS_PER_FAMILY = 2;
export const FARM_MIN_AGE = 18;
export const FARM_SELL_LAND_RATIO = 0.75;
export const FARM_SELL_DEED_TAX = 0.04;
export const FARM_NET_WORTH_RATIO = 0.7;
export const FARM_FACILITY_NET_WORTH_RATIO = 0.5;
export const FARM_FACILITY_MONTHLY_DEPRECIATION = 0.005;
export const FARM_ROYAL_ESTATE_UPKEEP_DISCOUNT = 0.2;
export const ROYAL_ESTATE_PROPERTY_ID = 'prop_royal_estate';

export const INITIAL_PLOT_FERTILITY = 80;
export const WINTER_FALLOW_RECOVERY = 4;
export const MONOCULTURE_FERTILITY_PENALTY = 8;

export const GRAIN_LIVING_DISCOUNT_PER_PLOT = 0.08;
export const GRAIN_LIVING_COST_MAX_DISCOUNT = 0.25;
export const GRAIN_RATION_BUFF_MONTHS = 6;

export const ALFALFA_STABLE_DISCOUNT_PER_PLOT = 0.15;
export const ALFALFA_STABLE_MAX_DISCOUNT = 0.6;
export const ALFALFA_BUFF_MONTHS = 6;

export const COTTON_TEXTILE_PROFIT_BONUS = 0.08;
export const COTTON_SUPPLY_BUFF_MONTHS = 3;
export const WOOL_WORKSHOP_PROFIT_BONUS = 0.06;
export const WOOL_SUPPLY_BUFF_MONTHS = 6;

export const PERMANENT_WORKER_BASE_WAGE = 500;
export const SEASONAL_WORKER_BASE_WAGE = 550;
export const WW1_SEASONAL_WAGE_MULTIPLIER = 1.4;
export const MAX_FARM_HELPERS = 2;
export const MAX_STEAM_TRACTORS = 2;
export const STEAM_TRACTOR_MIN_YEAR = 1905;
export const STEAM_TRACTOR_LABOR = 3;
export const STEAM_TRACTOR_BASE_FUEL = 600;
export const MANAGER_TECH_YIELD_BONUS = 0.08;
export const IRRIGATION_YIELD_BONUS = 0.1;

export const GRANARY_MONTHLY_SHRINK = 0.015;
export const GRANARY_MAX_MONTHS = 9;
export const GRANARY_MAX_LOTS = 9;
export const GRANARY_FORCED_SALVAGE_RATIO = 0.85;
export const WINE_AGING_MONTHS = 6;
export const WINE_AGING_PREMIUM = 0.28;
export const COTTON_DRYER_PREMIUM = 0.15;

export const SPRING_FROST_CHANCE = 0.06;
export const VALLEY_DROUGHT_CHANCE = 0.08;
export const LOCUST_SWARM_CHANCE = 0.04;
export const BUMPER_HARVEST_CHANCE = 0.1;
export const WARTIME_REQUISITION_CHANCE = 0.35;
export const FARM_SLAVE_UNREST_CHANCE = 0.03;

export const LOCUST_BASE_DAMAGE = 0.45;
export const LOCUST_MITIGATED_DAMAGE = 0.15;
export const LOCUST_MITIGATION_BASE_COST = 1_200;

export const REFORM_MANOR_KEEP_PLOTS = 4;
export const REFORM_MANOR_COMP_RATIO = 0.15;
export const REFORM_ESTATE_COMP_RATIO = 0.1;
export const STATE_FARM_COMMITTEE_BASE_STIPEND = 2_500;

export const FARM_LOCUST_EVENT_ID = 'farm_locust_swarm';
export const FARM_REQUISITION_EVENT_ID = 'farm_wartime_requisition';

/** 农场规模档位元数据 */
export interface FarmTierDef {
  id: FarmTierId;
  name: string;
  basePrice: number;
  plotCount: number;
  /** 单地块相对自耕小农田的耕作面积倍率（同比例折算单块播种农资、畜牧养护与收获产值） */
  acreageScale: number;
  baseMonthlyUpkeep: number;
  canBuildWinery: boolean;
  allowsCottonWithoutIrrigation: boolean;
  reform1920Mode: 'keep' | 'trim_to_4' | 'nationalize';
  desc: string;
}

/** 作物与常年畜牧品种元数据 */
export interface CropDef {
  id: CropId;
  name: string;
  category: CropCategory;
  plantMonths: readonly number[];
  growMonths: number;
  harvestMonths?: readonly number[];
  baseInput: number;
  monthlyUpkeep?: number;
  quarterlyUpkeep?: number;
  baseYield: number;
  fertilityDelta: number;
  adjacentFertilityAnnual?: number;
  laborReduction?: number;
  requiresIrrigationOrManor?: boolean;
  perennial: boolean;
  storable: boolean;
  desc: string;
}

/** 农田设施元数据 */
export interface FacilityDef {
  id: FacilityId;
  name: string;
  baseCost: number;
  minYear?: number;
  requiresManorOrAbove?: boolean;
  desc: string;
}

/** 单块耕地或畜栏状态 */
export interface FarmPlot {
  index: number;
  cropId: CropId | null;
  lastCropId?: CropId | null;
  plantedYear: number;
  plantedMonth: number;
  monthsGrown: number;
  fertility: number;
  damagedRatio: number;
  locustApplied?: number;
}

/** 粮仓或酒窖暂存批次 */
export interface GranaryLot {
  id: string;
  cropId: CropId;
  valueAtBase: number;
  storedMonths: number;
  agedWine?: boolean;
}

/** 农场设施持有状态 */
export interface FarmFacilities {
  irrigation: boolean;
  granary: boolean;
  wineryDryer: boolean;
  steamTractors: number;
}

/** 家族持有的农场实例 */
export interface OwnedFarm {
  uid: string;
  tierId: FarmTierId;
  name: string;
  purchasedYear: number;
  purchasedMonth: number;
  baseLandValue: number;
  plots: FarmPlot[];
  granary: GranaryLot[];
  permanentWorkers: number;
  seasonalWorkers: number;
  useEstateSlaves: boolean;
  managerId?: string;
  managerName?: string;
  helperIds?: string[];
  autoSellHarvest?: boolean;
  facilities: FarmFacilities;
  grainRationMonths?: number;
  grainRationRate?: number;
  alfalfaMonths?: number;
  alfalfaRate?: number;
  cottonSupplyMonths?: number;
  woolSupplyMonths?: number;
  totalNetProfit?: number;
}

/** 1920 土地改革后续身份档案（为第二赛季集体农庄管理委员预留衔接） */
export interface FarmReformMeta {
  stateFarmCommittee: boolean;
  appointedYear?: number;
}

export const EMPTY_FARM_META: FarmReformMeta = {
  stateFarmCommittee: false,
};

/** 农场对生活费、马厩与企业的当月联动加成汇总 */
export interface FarmLinkageBuffs {
  grainLivingDiscountRate: number;
  alfalfaForageDiscountRate: number;
  cottonSupplyActive: boolean;
  woolSupplyActive: boolean;
}

/** 农场人力供需拆解 */
export interface FarmLaborSummary {
  required: number;
  supplied: number;
  deficit: number;
  yieldFactor: number;
}

export const FARM_TIERS: readonly FarmTierDef[] = [
  {
    id: 'homestead',
    name: '城郊自耕小农田',
    basePrice: 18_000,
    plotCount: 4,
    acreageScale: 1,
    baseMonthlyUpkeep: 90,
    canBuildWinery: false,
    allowsCottonWithoutIrrigation: false,
    reform1920Mode: 'keep',
    desc: '平民与小康起步份地，4 块耕地支持自耕补给口粮，1920 年土地改革完整保留。',
  },
  {
    id: 'manor_farm',
    name: '河谷乡绅田庄',
    basePrice: 140_000,
    plotCount: 8,
    acreageScale: 3,
    baseMonthlyUpkeep: 450,
    canBuildWinery: true,
    allowsCottonWithoutIrrigation: true,
    reform1920Mode: 'trim_to_4',
    desc: '中产与富商主力田庄，8 块耕地可直接种棉并修建酒窖烘干房，1920 年保留 4 块自留地。',
  },
  {
    id: 'great_estate',
    name: '领主大片农庄',
    basePrice: 680_000,
    plotCount: 14,
    acreageScale: 5,
    baseMonthlyUpkeep: 1_800,
    canBuildWinery: true,
    allowsCottonWithoutIrrigation: true,
    reform1920Mode: 'nationalize',
    desc: '贵族与富商规模化农牧庄园，14 块耕地可配全套设施，持有近郊私家庄园减免固定维护 20%。',
  },
];

const ALL_MONTHS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const FARM_CROPS: readonly CropDef[] = [
  {
    id: 'spring_wheat',
    name: '春小麦',
    category: 'grain',
    plantMonths: [3, 4],
    growMonths: 5,
    baseInput: 320,
    baseYield: 1_150,
    fertilityDelta: -8,
    perennial: false,
    storable: true,
    desc: '3–4 月播种，5 个月成熟；收获抵扣家庭生活费，战时军粮收购价上浮 35%。',
  },
  {
    id: 'winter_wheat',
    name: '冬小麦',
    category: 'grain',
    plantMonths: [10],
    growMonths: 8,
    baseInput: 360,
    baseYield: 1_380,
    fertilityDelta: -10,
    perennial: false,
    storable: true,
    desc: '10 月越冬播种、次年 6 月收割；避开春耕抢工且抗春旱能力较强。',
  },
  {
    id: 'alfalfa',
    name: '紫花苜蓿',
    category: 'forage',
    plantMonths: [3, 4, 5],
    growMonths: 4,
    baseInput: 180,
    baseYield: 520,
    fertilityDelta: 18,
    perennial: false,
    storable: false,
    desc: '豆科养地饲草，收获恢复地力 +18，每块抵扣马厩草料开销 15%（上限 60%）。',
  },
  {
    id: 'cotton',
    name: '绿洲长绒棉',
    category: 'cash_crop',
    plantMonths: [4],
    growMonths: 5,
    baseInput: 600,
    baseYield: 2_250,
    fertilityDelta: -20,
    requiresIrrigationOrManor: true,
    perennial: false,
    storable: true,
    desc: '高产值经济作物，需河谷田庄或砖石灌溉渠；直供自有纺织厂令其当季利润 +8%。',
  },
  {
    id: 'beet_potato',
    name: '甜菜与土豆',
    category: 'hardy',
    plantMonths: [4, 5],
    growMonths: 4,
    baseInput: 260,
    baseYield: 880,
    fertilityDelta: -10,
    perennial: false,
    storable: true,
    desc: '耐寒抗旱杂粮，遭遇春霜与旱灾时减产幅度减半，亦可补给家庭口粮。',
  },
  {
    id: 'vineyard',
    name: '坡地葡萄园',
    category: 'perennial',
    plantMonths: ALL_MONTHS,
    growMonths: 12,
    harvestMonths: [9],
    baseInput: 1_800,
    quarterlyUpkeep: 280,
    baseYield: 1_700,
    fertilityDelta: -5,
    perennial: true,
    storable: true,
    desc: '多年生果园，建园满 12 个月后每年 9 月采收；建酒窖陈酿 6 个月售价 +28%。',
  },
  {
    id: 'sheep',
    name: '草场绵羊群',
    category: 'livestock',
    plantMonths: ALL_MONTHS,
    growMonths: 0,
    harvestMonths: [5, 11],
    baseInput: 2_400,
    monthlyUpkeep: 120,
    baseYield: 2_200,
    fertilityDelta: 0,
    adjacentFertilityAnnual: 6,
    perennial: true,
    storable: false,
    desc: '常年畜牧，5 月剪毛直供自有手工作坊利润 +6%、11 月出栏，每年为相邻地块增肥 +6。',
  },
  {
    id: 'cattle',
    name: '乳牛与耕牛栏',
    category: 'livestock',
    plantMonths: ALL_MONTHS,
    growMonths: 0,
    harvestMonths: ALL_MONTHS,
    baseInput: 3_200,
    monthlyUpkeep: 180,
    baseYield: 340,
    fertilityDelta: 0,
    adjacentFertilityAnnual: 8,
    laborReduction: 1,
    perennial: true,
    storable: false,
    desc: '每月产奶稳定创收，每栏替代 1 单位田间人力，每年为相邻地块增肥 +8。',
  },
];

export const FARM_FACILITIES: readonly FacilityDef[] = [
  {
    id: 'irrigation',
    name: '砖石灌溉渠',
    baseCost: 12_000,
    desc: '全地块开放长绒棉种植，旱灾减产降至 15%，大田基础产量 +10%。',
  },
  {
    id: 'granary',
    name: '防潮大粮仓',
    baseCost: 10_000,
    desc: '暂存最多 3 季收获（月损耗 1.5%），可避开秋收低价并在冬春或战乱期择时出货。',
  },
  {
    id: 'wineryDryer',
    name: '酒窖与烘干房',
    baseCost: 18_000,
    requiresManorOrAbove: true,
    desc: '葡萄陈酿 6 个月售价 +28%，生棉去籽打包后收购价 +15%（需河谷田庄及以上）。',
  },
  {
    id: 'steamTractors',
    name: '蒸汽农机',
    baseCost: 45_000,
    minYear: STEAM_TRACTOR_MIN_YEAR,
    desc: '1905 年起解锁，每台替代 3 单位人力（月耗煤油 600 ₽ × CPI），对冲一战招工难与 1920 废奴。',
  },
];

export const farmTierById = (id: FarmTierId): FarmTierDef | undefined => FARM_TIERS.find((item) => item.id === id);

export const cropById = (id: CropId): CropDef | undefined => FARM_CROPS.find((item) => item.id === id);

export const facilityById = (id: FacilityId): FacilityDef | undefined => FARM_FACILITIES.find((item) => item.id === id);

/** 判断当前月份所属的四时农事阶段 */
export const farmSeasonStage = (month: number): FarmSeasonStage => {
  if (month >= 3 && month <= 5) {
    return 'spring';
  }
  if (month >= 6 && month <= 8) {
    return 'summer';
  }
  if (month >= 9 && month <= 11) {
    return 'autumn';
  }
  return 'winter';
};

/** 规范化单块农田存档结构 */
const sanitizePlot = (raw: unknown, index: number): FarmPlot => {
  if (!raw || typeof raw !== 'object') {
    return {
      index,
      cropId: null,
      plantedYear: 1870,
      plantedMonth: 1,
      monthsGrown: 0,
      fertility: INITIAL_PLOT_FERTILITY,
      damagedRatio: 0,
    };
  }
  const obj = raw as Partial<FarmPlot>;
  const validCrop = typeof obj.cropId === 'string' && cropById(obj.cropId as CropId) ? (obj.cropId as CropId) : null;
  const validLast =
    typeof obj.lastCropId === 'string' && cropById(obj.lastCropId as CropId) ? (obj.lastCropId as CropId) : null;
  const fertility =
    typeof obj.fertility === 'number' && Number.isFinite(obj.fertility)
      ? Math.max(0, Math.min(100, Math.round(obj.fertility)))
      : INITIAL_PLOT_FERTILITY;
  const damagedRatio =
    typeof obj.damagedRatio === 'number' && Number.isFinite(obj.damagedRatio)
      ? Math.max(0, Math.min(0.85, obj.damagedRatio))
      : 0;
  return {
    index,
    cropId: validCrop,
    ...(validLast ? { lastCropId: validLast } : {}),
    plantedYear: typeof obj.plantedYear === 'number' && Number.isFinite(obj.plantedYear) ? Math.floor(obj.plantedYear) : 1870,
    plantedMonth:
      typeof obj.plantedMonth === 'number' && Number.isFinite(obj.plantedMonth)
        ? Math.max(1, Math.min(12, Math.floor(obj.plantedMonth)))
        : 1,
    monthsGrown: typeof obj.monthsGrown === 'number' && Number.isFinite(obj.monthsGrown) && obj.monthsGrown > 0 ? Math.floor(obj.monthsGrown) : 0,
    fertility,
    damagedRatio,
    ...(typeof obj.locustApplied === 'number' && obj.locustApplied > 0 ? { locustApplied: obj.locustApplied } : {}),
  };
};

/** 规范化粮仓暂存批次 */
const sanitizeGranary = (raw: unknown): GranaryLot[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: GranaryLot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const obj = item as Partial<GranaryLot>;
    if (typeof obj.id !== 'string' || typeof obj.cropId !== 'string' || !cropById(obj.cropId as CropId)) {
      continue;
    }
    const val = typeof obj.valueAtBase === 'number' && Number.isFinite(obj.valueAtBase) && obj.valueAtBase > 0 ? Math.round(obj.valueAtBase) : 0;
    if (val <= 0) {
      continue;
    }
    out.push({
      id: obj.id,
      cropId: obj.cropId as CropId,
      valueAtBase: val,
      storedMonths: typeof obj.storedMonths === 'number' && Number.isFinite(obj.storedMonths) && obj.storedMonths > 0 ? Math.floor(obj.storedMonths) : 0,
      ...(obj.agedWine ? { agedWine: true } : {}),
    });
  }
  return out.slice(0, GRANARY_MAX_LOTS);
};

/** 规范化农场列表存档数据 */
export const sanitizeFarms = (raw: unknown): OwnedFarm[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: OwnedFarm[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const obj = item as Partial<OwnedFarm>;
    const tier = typeof obj.tierId === 'string' ? farmTierById(obj.tierId as FarmTierId) : undefined;
    if (!tier || typeof obj.uid !== 'string' || typeof obj.name !== 'string') {
      continue;
    }
    const rawPlots = Array.isArray(obj.plots) ? obj.plots : [];
    const targetCount = rawPlots.length > 0 ? Math.min(tier.plotCount, rawPlots.length) : tier.plotCount;
    const plots = Array.from({ length: targetCount }, (_, i) => sanitizePlot(rawPlots[i], i));
    const fac = obj.facilities && typeof obj.facilities === 'object' ? (obj.facilities as Partial<FarmFacilities>) : {};
    const clampNonNeg = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const clampRate = (v: unknown, cap: number) =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(cap, v) : 0;
    const helperIds = Array.isArray(obj.helperIds)
      ? obj.helperIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_FARM_HELPERS)
      : [];
    out.push({
      uid: obj.uid,
      tierId: tier.id,
      name: obj.name,
      purchasedYear: typeof obj.purchasedYear === 'number' ? Math.floor(obj.purchasedYear) : 1870,
      purchasedMonth: typeof obj.purchasedMonth === 'number' ? Math.max(1, Math.min(12, Math.floor(obj.purchasedMonth))) : 1,
      baseLandValue: typeof obj.baseLandValue === 'number' && obj.baseLandValue > 0 ? Math.round(obj.baseLandValue) : tier.basePrice,
      plots,
      granary: sanitizeGranary(obj.granary),
      permanentWorkers: clampNonNeg(obj.permanentWorkers),
      seasonalWorkers: clampNonNeg(obj.seasonalWorkers),
      useEstateSlaves: Boolean(obj.useEstateSlaves),
      ...(typeof obj.managerId === 'string' && obj.managerId ? { managerId: obj.managerId } : {}),
      ...(typeof obj.managerName === 'string' && obj.managerName ? { managerName: obj.managerName } : {}),
      ...(helperIds.length > 0 ? { helperIds } : {}),
      ...(obj.autoSellHarvest !== undefined ? { autoSellHarvest: Boolean(obj.autoSellHarvest) } : {}),
      facilities: {
        irrigation: Boolean(fac.irrigation),
        granary: Boolean(fac.granary),
        wineryDryer: Boolean(fac.wineryDryer),
        steamTractors: Math.min(MAX_STEAM_TRACTORS, clampNonNeg(fac.steamTractors)),
      },
      grainRationMonths: clampNonNeg(obj.grainRationMonths),
      grainRationRate: clampRate(obj.grainRationRate, GRAIN_LIVING_COST_MAX_DISCOUNT),
      alfalfaMonths: clampNonNeg(obj.alfalfaMonths),
      alfalfaRate: clampRate(obj.alfalfaRate, ALFALFA_STABLE_MAX_DISCOUNT),
      cottonSupplyMonths: clampNonNeg(obj.cottonSupplyMonths),
      woolSupplyMonths: clampNonNeg(obj.woolSupplyMonths),
      totalNetProfit: typeof obj.totalNetProfit === 'number' && Number.isFinite(obj.totalNetProfit) ? Math.round(obj.totalNetProfit) : 0,
    });
  }
  return out.slice(0, MAX_FARMS_PER_FAMILY);
};

export const loadFarms = (): OwnedFarm[] => sanitizeFarms(loadStored<unknown>(FARMS_KEY, []));

export const saveFarms = (farms: readonly OwnedFarm[]): void => {
  saveStored(FARMS_KEY, sanitizeFarms(farms));
};

export const loadFarmMeta = (): FarmReformMeta => {
  const raw = loadStored<unknown>(FARM_META_KEY, EMPTY_FARM_META);
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_FARM_META };
  }
  const obj = raw as Partial<FarmReformMeta>;
  return {
    stateFarmCommittee: Boolean(obj.stateFarmCommittee),
    ...(typeof obj.appointedYear === 'number' && Number.isFinite(obj.appointedYear)
      ? { appointedYear: Math.floor(obj.appointedYear) }
      : {}),
  };
};

export const saveFarmMeta = (meta: FarmReformMeta): void => {
  saveStored(FARM_META_KEY, meta);
};

/** 计算指定农场档位在当前年月的 CPI 折算地价 */
export const farmLandPriceAt = (tierId: FarmTierId, year = 1870, month = 1): number => {
  const def = farmTierById(tierId);
  return def ? adjustForCpi(def.basePrice, year, month) : 0;
};

/** 计算已持有农场按当前剩余地块比例折算的完整地价（兼容 1920 缩编后的田庄） */
export const ownedFarmLandPriceAt = (farm: OwnedFarm, year = 1870, month = 1): number => {
  const def = farmTierById(farm.tierId);
  if (!def) {
    return 0;
  }
  const plotRatio = farm.plots.length / Math.max(1, def.plotCount);
  return Math.round(adjustForCpi(farm.baseLandValue * plotRatio, year, month));
};

/** 计算单项农田设施在当前年月的建造成本 */
export const farmFacilityCostAt = (facilityId: FacilityId, year = 1870, month = 1): number => {
  const def = facilityById(facilityId);
  return def ? adjustForCpi(def.baseCost, year, month) : 0;
};

/** 计算已建农田设施的 CPI 折算造价总额 */
export const farmFacilitiesBaseCost = (facilities: FarmFacilities): number => {
  let total = 0;
  if (facilities.irrigation) {
    total += facilityById('irrigation')!.baseCost;
  }
  if (facilities.granary) {
    total += facilityById('granary')!.baseCost;
  }
  if (facilities.wineryDryer) {
    total += facilityById('wineryDryer')!.baseCost;
  }
  if (facilities.steamTractors > 0) {
    total += facilityById('steamTractors')!.baseCost * facilities.steamTractors;
  }
  return total;
};

/** 计算单地块播种或建栏在当前年月的农资投入（按农庄档位单块耕作面积倍率折算） */
export const farmCropInputCostAt = (cropId: CropId, year = 1870, month = 1, tierId?: FarmTierId): number => {
  const def = cropById(cropId);
  if (!def) {
    return 0;
  }
  const scale = tierId ? (farmTierById(tierId)?.acreageScale ?? 1) : 1;
  return adjustForCpi(Math.round(def.baseInput * scale), year, month);
};

/** 判断指定年份是否处于战乱或军事动荡期（1880–1881 或 1914–1919） */
export const isFarmWartimeYear = (year: number): boolean =>
  year === 1880 || year === 1881 || (year >= 1914 && year <= 1919);

/** 计算农产品现货季节价格系数（含冬春上行、秋收下探、丰年价跌与战乱分化） */
export const farmSeasonalPriceFactor = (
  cropId: CropId,
  year: number,
  month: number,
  bumperHarvest = false,
): number => {
  let factor = 1;
  if (month === 9 || month === 10) {
    factor = bumperHarvest ? 0.85 : 0.9;
  } else if (month >= 2 && month <= 4) {
    factor = 1.12;
  }
  if (isFarmWartimeYear(year)) {
    if (cropId === 'spring_wheat') {
      factor *= 1.35;
    } else if (cropId === 'winter_wheat' || cropId === 'beet_potato') {
      factor *= 1.25;
    } else if (cropId === 'cotton' || cropId === 'vineyard') {
      factor *= 0.85;
    }
  }
  return factor;
};

/** 计算单批粮仓存货在当前年月的即时售价（含陈酿溢价与季节波动） */
export const granaryLotValueAt = (lot: GranaryLot, year: number, month: number, bumperHarvest = false): number => {
  const baseCpi = lot.valueAtBase * cpiMultiplier(year, month);
  const seasonal = farmSeasonalPriceFactor(lot.cropId, year, month, bumperHarvest);
  const wineBonus = lot.cropId === 'vineyard' && lot.agedWine ? 1 + WINE_AGING_PREMIUM : 1;
  return Math.max(1, Math.round(baseCpi * seasonal * wineBonus));
};

/** 汇总单座农场粮仓当前可售总值 */
export const farmGranaryValueAt = (farm: OwnedFarm, year = 1870, month = 1): number =>
  farm.granary.reduce((sum, lot) => sum + granaryLotValueAt(lot, year, month), 0);

/** 计算出售农场的实得净款（按折算地价 75% 扣 4% 契税，并加回粮仓存货即时变现额） */
export const farmSellProceedsAt = (farm: OwnedFarm, year = 1870, month = 1): { landNet: number; granaryProceeds: number; total: number } => {
  const landGross = Math.round(ownedFarmLandPriceAt(farm, year, month) * FARM_SELL_LAND_RATIO);
  const landNet = Math.round(landGross * (1 - FARM_SELL_DEED_TAX));
  const granaryProceeds = farmGranaryValueAt(farm, year, month);
  return { landNet, granaryProceeds, total: landNet + granaryProceeds };
};

/** 计算全部农场计入家族资产净值的估值（地价 70% + 设施折算 50% + 粮仓库存现值） */
export const farmsValue = (farms: readonly OwnedFarm[], year = 1870, month = 1): number =>
  farms.reduce((sum, farm) => {
    const landVal = Math.round(ownedFarmLandPriceAt(farm, year, month) * FARM_NET_WORTH_RATIO);
    const facVal = Math.round(adjustForCpi(farmFacilitiesBaseCost(farm.facilities), year, month) * FARM_FACILITY_NET_WORTH_RATIO);
    const granaryVal = farmGranaryValueAt(farm, year, month);
    return sum + landVal + facVal + granaryVal;
  }, 0);

/** 判断名下房产列表是否包含「近郊私家庄园」 */
export const hasRoyalEstateProperty = (
  properties: ReadonlyArray<{ propertyId?: string; category?: string }> | null | undefined,
): boolean => {
  if (!properties || properties.length === 0) {
    return false;
  }
  return properties.some((p) => p.propertyId === ROYAL_ESTATE_PROPERTY_ID);
};

/** 根据地块地力值返回产出系数 */
export const fertilityYieldMultiplier = (fertility: number): number => {
  if (fertility >= 90) {
    return 1.08;
  }
  if (fertility >= 70) {
    return 1;
  }
  if (fertility >= 40) {
    return 0.85;
  }
  if (fertility >= 20) {
    return 0.65;
  }
  return 0.45;
};

/** 判断指定月份是否属于季节短工高峰期（3–4 月春播、9–10 月秋收） */
export const isSeasonalPeakMonth = (month: number): boolean =>
  month === 3 || month === 4 || month === 9 || month === 10;

/** 计算名下农场当前有效的跨模块联动加成（生活费、马厩草料与企业原料直供） */
export const activeFarmLinkages = (farms: readonly OwnedFarm[]): FarmLinkageBuffs => {
  let grainDiscount = 0;
  let alfalfaDiscount = 0;
  let cottonSupplyActive = false;
  let woolSupplyActive = false;

  for (const farm of farms) {
    if ((farm.grainRationMonths ?? 0) > 0 && (farm.grainRationRate ?? 0) > 0) {
      grainDiscount += farm.grainRationRate ?? 0;
    }
    if ((farm.alfalfaMonths ?? 0) > 0 && (farm.alfalfaRate ?? 0) > 0) {
      alfalfaDiscount += farm.alfalfaRate ?? 0;
    }
    if ((farm.cottonSupplyMonths ?? 0) > 0) {
      cottonSupplyActive = true;
    }
    if ((farm.woolSupplyMonths ?? 0) > 0) {
      woolSupplyActive = true;
    }
  }

  return {
    grainLivingDiscountRate: Math.min(GRAIN_LIVING_COST_MAX_DISCOUNT, grainDiscount),
    alfalfaForageDiscountRate: Math.min(ALFALFA_STABLE_MAX_DISCOUNT, alfalfaDiscount),
    cottonSupplyActive,
    woolSupplyActive,
  };
};

/** 计算单座农场的当月人力供需与产量衰减系数 */
export const farmLaborSummary = (
  farm: OwnedFarm,
  ctx: {
    month: number;
    playerLaborShare: number;
    hasLivingManager: boolean;
    livingHelperCount: number;
    estateSlaveShare: number;
  },
): FarmLaborSummary => {
  const activePlots = farm.plots.filter((p) => p.cropId !== null).length;
  const cattleBarns = farm.plots.filter((p) => p.cropId === 'cattle').length;
  const required = Math.max(0, activePlots * 0.5 - cattleBarns - farm.facilities.steamTractors * STEAM_TRACTOR_LABOR);
  const seasonalActive = isSeasonalPeakMonth(ctx.month) ? farm.seasonalWorkers : 0;
  const supplied =
    ctx.playerLaborShare +
    (ctx.hasLivingManager ? 1 : 0) +
    ctx.livingHelperCount * 0.5 +
    farm.permanentWorkers +
    seasonalActive +
    (farm.useEstateSlaves ? ctx.estateSlaveShare : 0);
  const deficit = Math.max(0, required - supplied);
  const yieldFactor = Math.max(0.3, 1 - deficit * 0.2);
  return {
    required: Math.round(required * 10) / 10,
    supplied: Math.round(supplied * 10) / 10,
    deficit: Math.round(deficit * 10) / 10,
    yieldFactor,
  };
};

export interface FarmActionContext {
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  coins: number;
  year: number;
  month: number;
  inPrison: boolean;
  inMilitaryService: boolean;
}

export type FarmBuyCheck =
  | { ok: true; cost: number }
  | {
      ok: false;
      reason:
        | 'not_registered'
        | 'too_young'
        | 'slave_barred'
        | 'in_prison'
        | 'in_military'
        | 'max_count'
        | 'soviet_restricted'
        | 'insufficient_cash';
      needed?: number;
    };

/** 校验当前角色是否满足购置指定规模农场的法定与资产条件 */
export const canBuyFarm = (tierId: FarmTierId, owned: readonly OwnedFarm[], ctx: FarmActionContext): FarmBuyCheck => {
  const tier = farmTierById(tierId);
  if (!tier || !ctx.isRegistered) {
    return { ok: false, reason: 'not_registered' };
  }
  if (ctx.age < FARM_MIN_AGE) {
    return { ok: false, reason: 'too_young' };
  }
  if (ctx.classId === 'slave') {
    return { ok: false, reason: 'slave_barred' };
  }
  if (ctx.inPrison) {
    return { ok: false, reason: 'in_prison' };
  }
  if (ctx.inMilitaryService) {
    return { ok: false, reason: 'in_military' };
  }
  if (isSovietEra(ctx.year, ctx.month) && tierId !== 'homestead') {
    return { ok: false, reason: 'soviet_restricted' };
  }
  if (owned.length >= MAX_FARMS_PER_FAMILY) {
    return { ok: false, reason: 'max_count' };
  }
  const cost = farmLandPriceAt(tierId, ctx.year, ctx.month);
  if (ctx.coins < cost) {
    return { ok: false, reason: 'insufficient_cash', needed: cost };
  }
  return { ok: true, cost };
};

/** 购置新农场并初始化全部耕地地力 */
export const buyFarm = (
  owned: readonly OwnedFarm[],
  tierId: FarmTierId,
  year: number,
  month: number,
  surname: string,
): { farms: OwnedFarm[]; created: OwnedFarm; cost: number } => {
  const tier = farmTierById(tierId)!;
  const cost = farmLandPriceAt(tierId, year, month);
  const index = owned.length + 1;
  const localizedTier = farmTierText(tier).name;
  const created: OwnedFarm = {
    uid: `farm_${tierId}_${year}_${month}_${index}_${Math.floor(Math.random() * 10_000)}`,
    tierId,
    name: surname ? `${surname}·${localizedTier}` : `${localizedTier} #${index}`,
    purchasedYear: year,
    purchasedMonth: month,
    baseLandValue: tier.basePrice,
    plots: Array.from({ length: tier.plotCount }, (_, i) => ({
      index: i,
      cropId: null,
      plantedYear: year,
      plantedMonth: month,
      monthsGrown: 0,
      fertility: INITIAL_PLOT_FERTILITY,
      damagedRatio: 0,
    })),
    granary: [],
    permanentWorkers: 0,
    seasonalWorkers: 0,
    useEstateSlaves: false,
    autoSellHarvest: false,
    facilities: {
      irrigation: false,
      granary: false,
      wineryDryer: false,
      steamTractors: 0,
    },
    grainRationMonths: 0,
    grainRationRate: 0,
    alfalfaMonths: 0,
    alfalfaRate: 0,
    cottonSupplyMonths: 0,
    woolSupplyMonths: 0,
    totalNetProfit: 0,
  };
  return {
    farms: [...owned, created],
    created,
    cost,
  };
};

/** 出售指定农场：按折算地价 75% 扣 4% 契税并清算粮仓现存货物，清空在田未收作物 */
export const sellFarm = (
  owned: readonly OwnedFarm[],
  uid: string,
  year: number,
  month: number,
): { farms: OwnedFarm[]; sold: OwnedFarm | null; proceeds: number } => {
  const target = owned.find((f) => f.uid === uid) ?? null;
  if (!target) {
    return { farms: [...owned], sold: null, proceeds: 0 };
  }
  const { total } = farmSellProceedsAt(target, year, month);
  return {
    farms: owned.filter((f) => f.uid !== uid),
    sold: target,
    proceeds: total,
  };
};

export type PlantCheck =
  | { ok: true; cost: number }
  | {
      ok: false;
      reason: 'plot_occupied' | 'wrong_season' | 'needs_irrigation' | 'insufficient_cash' | 'not_found';
      needed?: number;
    };

/** 校验指定农场的指定地块当前是否可播种或建栏 */
export const canPlantCrop = (
  farm: OwnedFarm,
  plotIndex: number,
  cropId: CropId,
  coins: number,
  year: number,
  month: number,
): PlantCheck => {
  const plot = farm.plots[plotIndex];
  const crop = cropById(cropId);
  const tier = farmTierById(farm.tierId);
  if (!plot || !crop || !tier) {
    return { ok: false, reason: 'not_found' };
  }
  if (plot.cropId !== null) {
    return { ok: false, reason: 'plot_occupied' };
  }
  if (!crop.plantMonths.includes(month)) {
    return { ok: false, reason: 'wrong_season' };
  }
  if (crop.requiresIrrigationOrManor && !tier.allowsCottonWithoutIrrigation && !farm.facilities.irrigation) {
    return { ok: false, reason: 'needs_irrigation' };
  }
  const cost = farmCropInputCostAt(cropId, year, month, farm.tierId);
  if (coins < cost) {
    return { ok: false, reason: 'insufficient_cash', needed: cost };
  }
  return { ok: true, cost };
};

/** 在指定地块播种或建造常年果园/畜栏 */
export const plantPlot = (
  owned: readonly OwnedFarm[],
  uid: string,
  plotIndex: number,
  cropId: CropId,
  year: number,
  month: number,
): { farms: OwnedFarm[]; cost: number; planted: boolean } => {
  const target = owned.find((f) => f.uid === uid);
  if (!target || !target.plots[plotIndex] || target.plots[plotIndex].cropId !== null) {
    return { farms: [...owned], cost: 0, planted: false };
  }
  const cost = farmCropInputCostAt(cropId, year, month, target.tierId);
  const farms = owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    return {
      ...f,
      plots: f.plots.map((p, idx) =>
        idx === plotIndex
          ? {
              ...p,
              cropId,
              plantedYear: year,
              plantedMonth: month,
              monthsGrown: 0,
              damagedRatio: 0,
              locustApplied: undefined,
            }
          : p,
      ),
    };
  });
  return { farms, cost, planted: true };
};

/** 清理或退耕指定地块（用于腾出多年生葡萄园、畜栏或受灾田块） */
export const clearPlot = (owned: readonly OwnedFarm[], uid: string, plotIndex: number): OwnedFarm[] =>
  owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    return {
      ...f,
      plots: f.plots.map((p, idx) =>
        idx === plotIndex
          ? {
              ...p,
              cropId: null,
              monthsGrown: 0,
              damagedRatio: 0,
              locustApplied: undefined,
            }
          : p,
      ),
    };
  });

export type FacilityCheck =
  | { ok: true; cost: number }
  | {
      ok: false;
      reason: 'already_built' | 'needs_manor' | 'year_locked' | 'max_tractors' | 'insufficient_cash' | 'not_found';
      needed?: number;
      minYear?: number;
    };

/** 校验指定农场能否修建或增购指定设施 */
export const canBuildFacility = (
  farm: OwnedFarm,
  facilityId: FacilityId,
  coins: number,
  year: number,
  month: number,
): FacilityCheck => {
  const def = facilityById(facilityId);
  const tier = farmTierById(farm.tierId);
  if (!def || !tier) {
    return { ok: false, reason: 'not_found' };
  }
  if (def.requiresManorOrAbove && !tier.canBuildWinery) {
    return { ok: false, reason: 'needs_manor' };
  }
  if (def.minYear && year < def.minYear) {
    return { ok: false, reason: 'year_locked', minYear: def.minYear };
  }
  if (facilityId === 'steamTractors') {
    if (farm.facilities.steamTractors >= MAX_STEAM_TRACTORS) {
      return { ok: false, reason: 'max_tractors' };
    }
  } else if (farm.facilities[facilityId]) {
    return { ok: false, reason: 'already_built' };
  }
  const cost = farmFacilityCostAt(facilityId, year, month);
  if (coins < cost) {
    return { ok: false, reason: 'insufficient_cash', needed: cost };
  }
  return { ok: true, cost };
};

/** 为指定农场修建农田设施或购入蒸汽农机 */
export const buildFacility = (
  owned: readonly OwnedFarm[],
  uid: string,
  facilityId: FacilityId,
  year: number,
  month: number,
): { farms: OwnedFarm[]; cost: number; built: boolean } => {
  const target = owned.find((f) => f.uid === uid);
  if (!target) {
    return { farms: [...owned], cost: 0, built: false };
  }
  const cost = farmFacilityCostAt(facilityId, year, month);
  const farms = owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    const nextFac: FarmFacilities = { ...f.facilities };
    if (facilityId === 'steamTractors') {
      nextFac.steamTractors = Math.min(MAX_STEAM_TRACTORS, nextFac.steamTractors + 1);
    } else {
      nextFac[facilityId] = true;
    }
    return { ...f, facilities: nextFac };
  });
  return { farms, cost, built: true };
};

/** 调整常雇长工数量（0 至地块数上限） */
export const setFarmPermanentWorkers = (owned: readonly OwnedFarm[], uid: string, count: number): OwnedFarm[] =>
  owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    const maxWorkers = Math.max(4, Math.ceil(f.plots.length * 0.75));
    const clamped = Math.max(0, Math.min(maxWorkers, Math.floor(count)));
    return { ...f, permanentWorkers: clamped };
  });

/** 调整季节短工人数（仅 3–4 月与 9–10 月可增雇，其余月份仅可清零） */
export const setFarmSeasonalWorkers = (
  owned: readonly OwnedFarm[],
  uid: string,
  count: number,
  month: number,
): OwnedFarm[] =>
  owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    if (!isSeasonalPeakMonth(month) && count > 0) {
      return f;
    }
    const maxSeasonal = Math.max(4, Math.ceil(f.plots.length * 0.75));
    const clamped = Math.max(0, Math.min(maxSeasonal, Math.floor(count)));
    return { ...f, seasonalWorkers: clamped };
  });

/** 切换是否调派府邸庄园奴工参与耕作（阿苏时期禁止启用奴工） */
export const setFarmUseEstateSlaves = (
  owned: readonly OwnedFarm[],
  uid: string,
  enabled: boolean,
  year: number,
  month: number,
): OwnedFarm[] => {
  if (enabled && isSovietEra(year, month)) {
    return [...owned];
  }
  return owned.map((f) => (f.uid === uid ? { ...f, useEstateSlaves: enabled } : f));
};

/** 切换收获默认入仓还是当月直售 */
export const setFarmAutoSell = (owned: readonly OwnedFarm[], uid: string, autoSell: boolean): OwnedFarm[] =>
  owned.map((f) => (f.uid === uid ? { ...f, autoSellHarvest: autoSell } : f));

/** 委派或撤换农场家人管事（同步避免与帮工列表重复） */
export const assignFarmManager = (
  owned: readonly OwnedFarm[],
  uid: string,
  managerId?: string,
  managerName?: string,
): OwnedFarm[] =>
  owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    const next: OwnedFarm = { ...f };
    if (managerId && managerName) {
      next.managerId = managerId;
      next.managerName = managerName;
      if (next.helperIds) {
        next.helperIds = next.helperIds.filter((id) => id !== managerId);
      }
    } else {
      delete next.managerId;
      delete next.managerName;
    }
    return next;
  });

/** 设置农场家人帮工名单（最多 2 人，自动排除当前管事） */
export const setFarmHelpers = (owned: readonly OwnedFarm[], uid: string, helperIds: readonly string[]): OwnedFarm[] =>
  owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    const filtered = helperIds
      .filter((id, idx, arr) => id && id !== f.managerId && arr.indexOf(id) === idx)
      .slice(0, MAX_FARM_HELPERS);
    return { ...f, helperIds: filtered };
  });

/** 卖出粮仓或酒窖中指定批次货物，返回到账现金额 */
export const sellGranaryLot = (
  owned: readonly OwnedFarm[],
  uid: string,
  lotId: string,
  year: number,
  month: number,
): { farms: OwnedFarm[]; sold: GranaryLot | null; proceeds: number } => {
  let sold: GranaryLot | null = null;
  let proceeds = 0;
  const farms = owned.map((f) => {
    if (f.uid !== uid) {
      return f;
    }
    const target = f.granary.find((l) => l.id === lotId);
    if (!target) {
      return f;
    }
    sold = target;
    proceeds = granaryLotValueAt(target, year, month);
    return {
      ...f,
      granary: f.granary.filter((l) => l.id !== lotId),
      totalNetProfit: (f.totalNetProfit ?? 0) + proceeds,
    };
  });
  return { farms, sold, proceeds };
};

/** 一次性清售指定农场粮仓中全部批次货物 */
export const sellAllGranaryLots = (
  owned: readonly OwnedFarm[],
  uid: string,
  year: number,
  month: number,
): { farms: OwnedFarm[]; soldCount: number; proceeds: number } => {
  let soldCount = 0;
  let proceeds = 0;
  const farms = owned.map((f) => {
    if (f.uid !== uid || f.granary.length === 0) {
      return f;
    }
    soldCount = f.granary.length;
    proceeds = farmGranaryValueAt(f, year, month);
    return {
      ...f,
      granary: [],
      totalNetProfit: (f.totalNetProfit ?? 0) + proceeds,
    };
  });
  return { farms, soldCount, proceeds };
};

/** 推演卡「蝗群过境」选择雇民夫扑打时调用：将本次蝗灾减产幅度由 45% 压低至 15% */
export const applyLocustMitigation = (owned: readonly OwnedFarm[]): OwnedFarm[] =>
  owned.map((farm) => ({
    ...farm,
    plots: farm.plots.map((plot) => {
      const applied = plot.locustApplied ?? 0;
      if (applied <= LOCUST_MITIGATED_DAMAGE) {
        return plot;
      }
      const reduction = applied - LOCUST_MITIGATED_DAMAGE;
      return {
        ...plot,
        damagedRatio: Math.max(0, plot.damagedRatio - reduction),
        locustApplied: LOCUST_MITIGATED_DAMAGE,
      };
    }),
  }));

/** 推演卡「战时军粮统购」结算：按遵命统购（80% 价售 30% 存粮）或走私黑市（135% 价售出，查抄则没收）处理存粮 */
export const resolveWartimeRequisition = (
  owned: readonly OwnedFarm[],
  mode: 'comply' | 'smuggle_success' | 'smuggle_caught',
  year: number,
  month: number,
): { farms: OwnedFarm[]; cashDelta: number; grainTakenValue: number } => {
  const isGrainCrop = (id: CropId) => id === 'spring_wheat' || id === 'winter_wheat' || id === 'beet_potato';
  let grainTakenValue = 0;
  let cashDelta = 0;

  const farms = owned.map((farm) => {
    const nextGranary: GranaryLot[] = [];
    for (const lot of farm.granary) {
      if (!isGrainCrop(lot.cropId)) {
        nextGranary.push(lot);
        continue;
      }
      const marketVal = granaryLotValueAt(lot, year, month);
      const portionMarket = Math.round(marketVal * 0.3);
      grainTakenValue += portionMarket;
      const remainBase = Math.round(lot.valueAtBase * 0.7);
      if (remainBase > 0) {
        nextGranary.push({ ...lot, valueAtBase: remainBase });
      }
    }
    return { ...farm, granary: nextGranary };
  });

  // 若存粮已在当月直售，按一档标准春小麦基准估值折算征购标的，保证推演卡收支真实有效
  const effectiveBase = grainTakenValue > 0 ? grainTakenValue : adjustForCpi(1_200, year, month);
  if (mode === 'comply') {
    cashDelta = Math.round(effectiveBase * 0.8);
  } else if (mode === 'smuggle_success') {
    cashDelta = Math.round(effectiveBase * 1.35);
  } else {
    cashDelta = 0;
  }

  return { farms, cashDelta, grainTakenValue: effectiveBase };
};

/** 家族传承时调用：保留土地、设施、粮仓与当季联动，清空原当家人雇佣的季节短工并解除成为新当家人的管事/帮工 */
export const inheritFarmsOnSuccession = (owned: readonly OwnedFarm[], heirId?: string): OwnedFarm[] =>
  owned.map((farm) => {
    const next: OwnedFarm = {
      ...farm,
      seasonalWorkers: 0,
    };
    if (heirId && next.managerId === heirId) {
      delete next.managerId;
      delete next.managerName;
    }
    if (heirId && next.helperIds) {
      next.helperIds = next.helperIds.filter((id) => id !== heirId);
    }
    return next;
  });

/** 1920.02 帝国覆亡土地改革结果 */
export interface Farm1920ReformResult {
  farms: OwnedFarm[];
  meta: FarmReformMeta;
  reformedCount: number;
  trimmedManors: number;
  nationalizedEstates: number;
  compensation: number;
  committeeAppointed: boolean;
}

/** 1920.02 阿米诺斯苏维埃土地改革：保留小农田、缩编田庄至 4 块给 15% 补偿、大片农庄国有化给 10% 补偿并委任布尔什维克管委 */
export const reformFarms1920 = (
  owned: readonly OwnedFarm[],
  meta: FarmReformMeta,
  year: number,
  month: number,
  isBolshevik: boolean,
): Farm1920ReformResult => {
  let trimmedManors = 0;
  let nationalizedEstates = 0;
  let compensation = 0;
  let committeeAppointed = false;
  const kept: OwnedFarm[] = [];

  for (const farm of owned) {
    const tier = farmTierById(farm.tierId);
    if (!tier) {
      continue;
    }
    if (tier.reform1920Mode === 'keep') {
      kept.push({ ...farm, useEstateSlaves: false });
    } else if (tier.reform1920Mode === 'trim_to_4') {
      const removedRatio = Math.max(0, (farm.plots.length - REFORM_MANOR_KEEP_PLOTS) / Math.max(1, tier.plotCount));
      if (removedRatio > 0) {
        trimmedManors += 1;
        compensation += Math.round(adjustForCpi(farm.baseLandValue * removedRatio, year, month) * REFORM_MANOR_COMP_RATIO);
      }
      kept.push({
        ...farm,
        plots: farm.plots.slice(0, REFORM_MANOR_KEEP_PLOTS),
        useEstateSlaves: false,
      });
    } else {
      nationalizedEstates += 1;
      compensation += Math.round(ownedFarmLandPriceAt(farm, year, month) * REFORM_ESTATE_COMP_RATIO);
      compensation += farmGranaryValueAt(farm, year, month);
      if (isBolshevik) {
        committeeAppointed = true;
      }
    }
  }

  const nextMeta: FarmReformMeta = committeeAppointed
    ? { stateFarmCommittee: true, appointedYear: year }
    : { ...meta };

  return {
    farms: kept,
    meta: nextMeta,
    reformedCount: trimmedManors + nationalizedEstates,
    trimmedManors,
    nationalizedEstates,
    compensation,
    committeeAppointed,
  };
};

export interface MonthlyFarmInput {
  farms: readonly OwnedFarm[];
  farmMeta?: FarmReformMeta;
  year: number;
  month: number;
  cash: number;
  playerEmployed: boolean;
  playerHealth: number;
  inPrison: boolean;
  inMilitaryService: boolean;
  hasRoyalEstate: boolean;
  estateSlaves: number;
  privateTroops: number;
  /** 是否拥有工程学学历或隶属格致学会（使管事触发全农场 +8% 技术产量加成） */
  hasTechBackground: boolean;
  /** 当前在世成年无业近亲 ID 集合，及带工程/学术背景的家人 ID 集合 */
  eligibleKinIds: ReadonlySet<string>;
  techKinIds?: ReadonlySet<string>;
  pendingSimEventIds?: readonly string[];
}

export interface MonthlyFarmResult {
  farms: OwnedFarm[];
  netCashDelta: number;
  taxableProfit: number;
  activeKinIds: string[];
  pendingEvent: SimEventInstance | null;
  notes: string[];
  logs: Array<[string, string, LifeLogI18n]>;
}

const mergeGranaryLot = (granary: GranaryLot[], cropId: CropId, valueAtBase: number, year: number, month: number): GranaryLot[] => {
  if (valueAtBase <= 0) {
    return granary;
  }
  const existing = granary.find((l) => l.cropId === cropId && l.storedMonths === 0);
  if (existing) {
    return granary.map((l) =>
      l.id === existing.id ? { ...l, valueAtBase: l.valueAtBase + valueAtBase } : l,
    );
  }
  if (granary.length >= GRANARY_MAX_LOTS) {
    return granary;
  }
  return [
    ...granary,
    {
      id: `lot_${cropId}_${year}_${month}_${granary.length + 1}`,
      cropId,
      valueAtBase,
      storedMonths: 0,
    },
  ];
};

/** 推进全部农场的单月农时结算：维护、用工、地力、灾害、收获、粮仓损耗与跨模块联动更新 */
export const settleMonthlyFarms = (
  input: MonthlyFarmInput,
  rng: () => number = Math.random,
): MonthlyFarmResult => {
  const {
    farms,
    farmMeta,
    year,
    month,
    playerEmployed,
    playerHealth,
    inPrison,
    inMilitaryService,
    hasRoyalEstate,
    estateSlaves,
    privateTroops,
    hasTechBackground,
    eligibleKinIds,
    techKinIds,
    pendingSimEventIds = [],
  } = input;

  let netCashDelta = 0;
  let taxableProfit = 0;
  const activeKinIds: string[] = [];
  let pendingEvent: SimEventInstance | null = null;
  const notes: string[] = [];
  const logs: Array<[string, string, LifeLogI18n]> = [];

  // 1920 后国营农场管理委员月俸
  if (isSovietEra(year, month) && farmMeta?.stateFarmCommittee) {
    const stipend = adjustForCpi(STATE_FARM_COMMITTEE_BASE_STIPEND, year, month);
    netCashDelta += stipend;
    taxableProfit += stipend;
    notes.push(i18n.t('farm:notes.committeeStipend', { amount: stipend.toLocaleString() }));
  }

  if (farms.length === 0) {
    return {
      farms: [],
      netCashDelta,
      taxableProfit,
      activeKinIds,
      pendingEvent,
      notes,
      logs,
    };
  }

  let availableCash = Math.max(0, input.cash + netCashDelta);
  const inTurmoil = currentRateEvent(year) !== null;
  const isWw1 = year >= 1914 && year <= 1916;
  const isPeak = isSeasonalPeakMonth(month);
  const sovietNow = isSovietEra(year, month);

  const playerTotalLabor = inPrison || inMilitaryService || playerHealth < 30 ? 0 : playerEmployed ? 0.5 : 1;
  const playerSharePerFarm = playerTotalLabor / farms.length;
  const slaveFarmCount = sovietNow ? 0 : farms.filter((f) => f.useEstateSlaves).length;
  const slaveSharePerFarm = slaveFarmCount > 0 ? estateSlaves / slaveFarmCount : 0;

  let totalDirectSales = 0;
  let totalOperatingCost = 0;
  let locustTriggered = false;
  let hasGrainForRequisition = false;

  const nextFarms: OwnedFarm[] = [];

  for (const rawFarm of farms) {
    const tier = farmTierById(rawFarm.tierId);
    if (!tier) {
      continue;
    }

    const farm: OwnedFarm = {
      ...rawFarm,
      plots: rawFarm.plots.map((p) => ({ ...p })),
      granary: rawFarm.granary.map((l) => ({ ...l })),
      facilities: { ...rawFarm.facilities },
      helperIds: rawFarm.helperIds ? [...rawFarm.helperIds] : [],
      useEstateSlaves: sovietNow ? false : rawFarm.useEstateSlaves,
    };

    // 1. 递减上期留存的跨模块联动月数
    if ((farm.grainRationMonths ?? 0) > 0) {
      farm.grainRationMonths = (farm.grainRationMonths ?? 0) - 1;
      if (farm.grainRationMonths === 0) {
        farm.grainRationRate = 0;
      }
    }
    if ((farm.alfalfaMonths ?? 0) > 0) {
      farm.alfalfaMonths = (farm.alfalfaMonths ?? 0) - 1;
      if (farm.alfalfaMonths === 0) {
        farm.alfalfaRate = 0;
      }
    }
    if ((farm.cottonSupplyMonths ?? 0) > 0) {
      farm.cottonSupplyMonths = (farm.cottonSupplyMonths ?? 0) - 1;
    }
    if ((farm.woolSupplyMonths ?? 0) > 0) {
      farm.woolSupplyMonths = (farm.woolSupplyMonths ?? 0) - 1;
    }

    // 2. 校验管事与帮工资格（仅在世成年无业近亲有效）
    if (farm.managerId && !eligibleKinIds.has(farm.managerId)) {
      delete farm.managerId;
      delete farm.managerName;
    }
    farm.helperIds = (farm.helperIds ?? []).filter((id) => id !== farm.managerId && eligibleKinIds.has(id));
    if (farm.managerId) {
      activeKinIds.push(farm.managerId);
    }
    for (const helperId of farm.helperIds) {
      activeKinIds.push(helperId);
    }

    // 3. 结算固定维护、设施折旧、农机燃油、果园/畜栏管护与工钱
    const royalDiscount = farm.tierId === 'great_estate' && hasRoyalEstate ? 1 - FARM_ROYAL_ESTATE_UPKEEP_DISCOUNT : 1;
    const baseUpkeep = Math.round(adjustForCpi(tier.baseMonthlyUpkeep, year, month) * royalDiscount);
    const facilityDepr = Math.round(
      adjustForCpi(farmFacilitiesBaseCost(farm.facilities), year, month) * FARM_FACILITY_MONTHLY_DEPRECIATION,
    );
    const tractorFuel = farm.facilities.steamTractors * adjustForCpi(STEAM_TRACTOR_BASE_FUEL, year, month);
    const acreageScale = tier.acreageScale;
    let plotUpkeep = 0;
    for (const plot of farm.plots) {
      if (!plot.cropId) {
        continue;
      }
      const crop = cropById(plot.cropId);
      if (!crop) {
        continue;
      }
      if (crop.monthlyUpkeep) {
        plotUpkeep += adjustForCpi(Math.round(crop.monthlyUpkeep * acreageScale), year, month);
      }
      if (crop.quarterlyUpkeep && month % 3 === 0) {
        plotUpkeep += adjustForCpi(Math.round(crop.quarterlyUpkeep * acreageScale), year, month);
      }
    }

    // 长工与短工工资（欠薪时长工自动辞工）
    const permWageUnit = adjustForCpi(PERMANENT_WORKER_BASE_WAGE, year, month);
    const permWageTotal = farm.permanentWorkers * permWageUnit;
    let seasonalWageTotal = 0;
    if (isPeak && farm.seasonalWorkers > 0) {
      const unit = Math.round(
        adjustForCpi(SEASONAL_WORKER_BASE_WAGE, year, month) * (isWw1 ? WW1_SEASONAL_WAGE_MULTIPLIER : 1),
      );
      seasonalWageTotal = farm.seasonalWorkers * unit;
    } else if (!isPeak && farm.seasonalWorkers > 0) {
      farm.seasonalWorkers = 0;
    }

    const nonWageCost = baseUpkeep + facilityDepr + tractorFuel + plotUpkeep;
    const totalFarmCost = nonWageCost + permWageTotal + seasonalWageTotal;
    let actualPaidCost = totalFarmCost;

    if (availableCash < totalFarmCost && farm.permanentWorkers > 0) {
      // 现金不足支付全额长工薪水时，辞退付不起的长工并扣减非薪维护
      const affordableForWages = Math.max(0, availableCash - nonWageCost - seasonalWageTotal);
      const keepWorkers = permWageUnit > 0 ? Math.min(farm.permanentWorkers, Math.floor(affordableForWages / permWageUnit)) : 0;
      const resigned = farm.permanentWorkers - keepWorkers;
      if (resigned > 0) {
        farm.permanentWorkers = keepWorkers;
        notes.push(i18n.t('farm:notes.workersResigned', { name: farm.name, count: resigned }));
      }
      actualPaidCost = nonWageCost + farm.permanentWorkers * permWageUnit + seasonalWageTotal;
    }

    availableCash = Math.max(0, availableCash - actualPaidCost);
    netCashDelta -= actualPaidCost;
    totalOperatingCost += actualPaidCost;
    farm.totalNetProfit = (farm.totalNetProfit ?? 0) - actualPaidCost;

    // 4. 计算当月实际人力满足度
    const labor = farmLaborSummary(farm, {
      month,
      playerLaborShare: playerSharePerFarm,
      hasLivingManager: Boolean(farm.managerId),
      livingHelperCount: farm.helperIds.length,
      estateSlaveShare: slaveSharePerFarm,
    });

    // 动乱年份蓄奴农场骚动检定（私兵 >= 5 人自动镇压）
    if (farm.useEstateSlaves && slaveSharePerFarm > 0 && inTurmoil && rng() < FARM_SLAVE_UNREST_CHANCE) {
      if (privateTroops >= 5) {
        notes.push(i18n.t('farm:notes.slaveUnrestSuppressed', { name: farm.name }));
      } else {
        for (const plot of farm.plots) {
          if (plot.cropId) {
            plot.damagedRatio = Math.min(0.85, plot.damagedRatio + 0.15);
          }
        }
        notes.push(i18n.t('farm:notes.slaveUnrest', { name: farm.name }));
        logs.push([
          `农庄奴工骚动：${farm.name}`,
          `动乱年份${farm.name}爆发奴工骚动，部分田产受损减产。`,
          { key: 'farmSlaveUnrest', params: { name: farm.name } },
        ]);
      }
    }

    // 5. 季节性农事灾害与丰年检定
    let bumperHarvest = false;
    const hasGrowingFieldCrop = farm.plots.some(
      (p) => p.cropId && p.cropId !== 'sheep' && p.cropId !== 'cattle',
    );
    const hasLocustTarget = farm.plots.some(
      (p) =>
        p.cropId === 'spring_wheat' ||
        p.cropId === 'winter_wheat' ||
        p.cropId === 'cotton' ||
        p.cropId === 'beet_potato',
    );

    if ((month === 3 || month === 4) && hasGrowingFieldCrop && rng() < SPRING_FROST_CHANCE) {
      for (const plot of farm.plots) {
        if (!plot.cropId || plot.cropId === 'sheep' || plot.cropId === 'cattle' || plot.cropId === 'winter_wheat') {
          continue;
        }
        const dmg = plot.cropId === 'beet_potato' ? 0.1 : 0.25;
        plot.damagedRatio = Math.min(0.85, plot.damagedRatio + dmg);
      }
      notes.push(i18n.t('farm:notes.frost', { name: farm.name }));
      logs.push([
        `春霜冻害：${farm.name}`,
        `倒春寒突袭${farm.name}，在田幼苗遭遇冻害减产。`,
        { key: 'farmFrost', params: { name: farm.name } },
      ]);
    }

    if (month >= 6 && month <= 8 && hasGrowingFieldCrop && rng() < VALLEY_DROUGHT_CHANCE) {
      const baseDrought = farm.facilities.irrigation ? 0.15 : 0.35;
      for (const plot of farm.plots) {
        if (!plot.cropId || plot.cropId === 'sheep' || plot.cropId === 'cattle') {
          continue;
        }
        const hardyFactor = plot.cropId === 'beet_potato' || plot.cropId === 'winter_wheat' ? 0.5 : 1;
        plot.damagedRatio = Math.min(0.85, plot.damagedRatio + baseDrought * hardyFactor);
      }
      notes.push(i18n.t(farm.facilities.irrigation ? 'farm:notes.droughtMitigated' : 'farm:notes.drought', { name: farm.name }));
      logs.push([
        `河谷旱灾：${farm.name}`,
        farm.facilities.irrigation
          ? `盛夏旱情来袭，${farm.name}依托砖石灌溉渠将减产控制在较低幅度。`
          : `河谷久旱无雨，${farm.name}大田作物严重减产。`,
        { key: farm.facilities.irrigation ? 'farmDroughtMitigated' : 'farmDrought', params: { name: farm.name } },
      ]);
    }

    if ((month === 7 || month === 8) && hasLocustTarget && rng() < LOCUST_SWARM_CHANCE) {
      for (const plot of farm.plots) {
        if (plot.cropId === 'spring_wheat' || plot.cropId === 'winter_wheat' || plot.cropId === 'cotton') {
          plot.damagedRatio = Math.min(0.85, plot.damagedRatio + LOCUST_BASE_DAMAGE);
          plot.locustApplied = LOCUST_BASE_DAMAGE;
        }
      }
      locustTriggered = true;
      notes.push(i18n.t('farm:notes.locust', { name: farm.name }));
      logs.push([
        `蝗群过境：${farm.name}`,
        `蝗虫蔽日过境${farm.name}，谷物与棉田面临严重减产，可在推演中雇民夫扑打减损。`,
        { key: 'farmLocust', params: { name: farm.name } },
      ]);
    }

    if (month === 9 && hasGrowingFieldCrop && rng() < BUMPER_HARVEST_CHANCE) {
      bumperHarvest = true;
      notes.push(i18n.t('farm:notes.bumper', { name: farm.name }));
      logs.push([
        `风调雨顺丰年：${farm.name}`,
        `${farm.name}喜迎大丰收（产量 +25%），但秋收市价随之回落。`,
        { key: 'farmBumper', params: { name: farm.name } },
      ]);
    }

    // 6. 粮仓自然损耗、酒窖陈酿熟成与 3 季超期强清
    const updatedGranary: GranaryLot[] = [];
    for (const lot of farm.granary) {
      const nextMonths = lot.storedMonths + 1;
      const shrunkBase = Math.max(1, Math.round(lot.valueAtBase * (1 - GRANARY_MONTHLY_SHRINK)));
      const agedWine = lot.agedWine || (lot.cropId === 'vineyard' && farm.facilities.wineryDryer && nextMonths >= WINE_AGING_MONTHS);
      const updatedLot: GranaryLot = {
        ...lot,
        storedMonths: nextMonths,
        valueAtBase: shrunkBase,
        ...(agedWine ? { agedWine: true } : {}),
      };
      if (nextMonths >= GRANARY_MAX_MONTHS) {
        const salvage = Math.round(granaryLotValueAt(updatedLot, year, month, bumperHarvest) * GRANARY_FORCED_SALVAGE_RATIO);
        netCashDelta += salvage;
        taxableProfit += salvage;
        totalDirectSales += salvage;
        availableCash += salvage;
        farm.totalNetProfit = (farm.totalNetProfit ?? 0) + salvage;
        notes.push(i18n.t('farm:notes.granaryExpired', { name: farm.name, amount: salvage.toLocaleString() }));
      } else {
        updatedGranary.push(updatedLot);
      }
    }
    farm.granary = updatedGranary;

    // 7. 推进地块生长、休耕地力恢复、畜牧增肥与成熟收获
    const managerHasTech = Boolean(
      farm.managerId && (hasTechBackground || (techKinIds && techKinIds.has(farm.managerId))),
    );
    const techMult = managerHasTech ? 1 + MANAGER_TECH_YIELD_BONUS : 1;
    const irrigationFieldMult = farm.facilities.irrigation ? 1 + IRRIGATION_YIELD_BONUS : 1;
    const bumperMult = bumperHarvest ? 1.25 : 1;

    let grainPlotsHarvested = 0;
    let alfalfaPlotsHarvested = 0;

    for (let i = 0; i < farm.plots.length; i += 1) {
      const plot = farm.plots[i];
      if (!plot.cropId) {
        // 冬藏休耕期（12–2 月）空置地块每月自动恢复地力 +4
        if (month === 12 || month === 1 || month === 2) {
          plot.fertility = Math.min(100, plot.fertility + WINTER_FALLOW_RECOVERY);
        }
        continue;
      }

      const crop = cropById(plot.cropId);
      if (!crop) {
        continue;
      }

      plot.monthsGrown += 1;

      // 常年畜牧（绵羊、乳牛）每年 11 月为相邻地块施厩肥增肥
      if (month === 11 && crop.adjacentFertilityAnnual) {
        for (const neighborIdx of [i - 1, i + 1]) {
          if (neighborIdx >= 0 && neighborIdx < farm.plots.length) {
            farm.plots[neighborIdx].fertility = Math.min(
              100,
              farm.plots[neighborIdx].fertility + crop.adjacentFertilityAnnual,
            );
          }
        }
      }

      // 判定本月是否收获
      let harvestBaseValue = 0;
      let clearAfterHarvest = false;
      if (!crop.perennial) {
        if (plot.monthsGrown >= crop.growMonths) {
          harvestBaseValue = crop.baseYield;
          clearAfterHarvest = true;
        }
      } else if (crop.id === 'vineyard') {
        if (plot.monthsGrown >= crop.growMonths && month === 9) {
          harvestBaseValue = crop.baseYield;
        }
      } else if (crop.id === 'sheep') {
        if (month === 5) {
          harvestBaseValue = Math.round(crop.baseYield * 0.4);
          farm.woolSupplyMonths = WOOL_SUPPLY_BUFF_MONTHS;
        } else if (month === 11) {
          harvestBaseValue = Math.round(crop.baseYield * 0.6);
        }
      } else if (crop.id === 'cattle') {
        harvestBaseValue = crop.baseYield;
      }

      if (harvestBaseValue <= 0) {
        continue;
      }

      const isLivestock = crop.category === 'livestock';
      const fertMult = isLivestock ? 1 : fertilityYieldMultiplier(plot.fertility);
      const damageMult = Math.max(0.15, 1 - plot.damagedRatio);
      const fieldMult = isLivestock ? 1 : irrigationFieldMult * bumperMult;
      const dryerMult = crop.id === 'cotton' && farm.facilities.wineryDryer ? 1 + COTTON_DRYER_PREMIUM : 1;

      const finalBaseValue = Math.max(
        1,
        Math.round(
          harvestBaseValue * acreageScale * fertMult * damageMult * labor.yieldFactor * techMult * fieldMult * dryerMult,
        ),
      );

      // 触发作物专属联动
      if (crop.id === 'spring_wheat' || crop.id === 'winter_wheat' || crop.id === 'beet_potato') {
        grainPlotsHarvested += 1;
        hasGrainForRequisition = true;
      } else if (crop.id === 'alfalfa') {
        alfalfaPlotsHarvested += 1;
      } else if (crop.id === 'cotton') {
        farm.cottonSupplyMonths = COTTON_SUPPLY_BUFF_MONTHS;
      }

      // 有粮仓（或葡萄配酒窖）且未勾选自动直售时，可储存货物入仓择时出货
      const canStoreThis =
        crop.storable &&
        !farm.autoSellHarvest &&
        (farm.facilities.granary || (crop.id === 'vineyard' && farm.facilities.wineryDryer)) &&
        farm.granary.length < GRANARY_MAX_LOTS;

      if (canStoreThis) {
        farm.granary = mergeGranaryLot(farm.granary, crop.id, finalBaseValue, year, month);
      } else {
        const cashValue = Math.max(
          1,
          Math.round(finalBaseValue * cpiMultiplier(year, month) * farmSeasonalPriceFactor(crop.id, year, month, bumperHarvest)),
        );
        netCashDelta += cashValue;
        taxableProfit += cashValue;
        totalDirectSales += cashValue;
        availableCash += cashValue;
        farm.totalNetProfit = (farm.totalNetProfit ?? 0) + cashValue;
      }

      // 收获后更新地力（含连作耗地惩罚）并重置当季受灾率
      if (crop.fertilityDelta !== 0) {
        const monoculturePenalty =
          !crop.perennial && crop.fertilityDelta < 0 && plot.lastCropId === crop.id ? MONOCULTURE_FERTILITY_PENALTY : 0;
        plot.fertility = Math.max(0, Math.min(100, plot.fertility + crop.fertilityDelta - monoculturePenalty));
      }
      plot.damagedRatio = 0;
      plot.locustApplied = undefined;

      if (clearAfterHarvest) {
        plot.lastCropId = crop.id;
        plot.cropId = null;
        plot.monthsGrown = 0;
      }
    }

    if (grainPlotsHarvested > 0) {
      farm.grainRationMonths = GRAIN_RATION_BUFF_MONTHS;
      farm.grainRationRate = Math.min(
        GRAIN_LIVING_COST_MAX_DISCOUNT,
        Math.max(farm.grainRationRate ?? 0, grainPlotsHarvested * GRAIN_LIVING_DISCOUNT_PER_PLOT),
      );
    }
    if (alfalfaPlotsHarvested > 0) {
      farm.alfalfaMonths = ALFALFA_BUFF_MONTHS;
      farm.alfalfaRate = Math.min(
        ALFALFA_STABLE_MAX_DISCOUNT,
        Math.max(farm.alfalfaRate ?? 0, alfalfaPlotsHarvested * ALFALFA_STABLE_DISCOUNT_PER_PLOT),
      );
    }
    if (farm.granary.some((l) => l.cropId === 'spring_wheat' || l.cropId === 'winter_wheat' || l.cropId === 'beet_potato')) {
      hasGrainForRequisition = true;
    }

    nextFarms.push(farm);
  }

  // 8. 战时军粮统购事件（1880 或 1914–1919 年 10 月，35% 概率）
  const isRequisitionYear = year === 1880 || (year >= 1914 && year <= 1919);
  if (
    locustTriggered &&
    !pendingSimEventIds.includes(FARM_LOCUST_EVENT_ID)
  ) {
    pendingEvent = {
      uid: `${FARM_LOCUST_EVENT_ID}_${year}_${month}`,
      defId: FARM_LOCUST_EVENT_ID,
      year,
      month,
    };
  } else if (
    month === 10 &&
    isRequisitionYear &&
    hasGrainForRequisition &&
    !pendingSimEventIds.includes(FARM_REQUISITION_EVENT_ID) &&
    rng() < WARTIME_REQUISITION_CHANCE
  ) {
    pendingEvent = {
      uid: `${FARM_REQUISITION_EVENT_ID}_${year}_${month}`,
      defId: FARM_REQUISITION_EVENT_ID,
      year,
      month,
    };
    notes.push(i18n.t('farm:notes.requisitionTriggered'));
  }

  if (totalDirectSales > 0) {
    notes.push(i18n.t('farm:notes.harvestIncome', { amount: totalDirectSales.toLocaleString() }));
  } else if (totalOperatingCost > 0) {
    notes.push(i18n.t('farm:notes.operatingCost', { amount: totalOperatingCost.toLocaleString() }));
  }

  return {
    farms: nextFarms,
    netCashDelta,
    taxableProfit,
    activeKinIds,
    pendingEvent,
    notes,
    logs,
  };
};

/** 返回当前语言下的农场档位名称与简介 */
export const farmTierText = (tier: FarmTierDef): { name: string; desc: string } => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return {
    name: tr(`farm:tiers.${tier.id}.name`, { defaultValue: tier.name }),
    desc: tr(`farm:tiers.${tier.id}.desc`, { defaultValue: tier.desc }),
  };
};

/** 返回当前语言下的作物或畜牧品种名称与简介 */
export const farmCropText = (crop: CropDef): { name: string; desc: string } => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return {
    name: tr(`farm:crops.${crop.id}.name`, { defaultValue: crop.name }),
    desc: tr(`farm:crops.${crop.id}.desc`, { defaultValue: crop.desc }),
  };
};

/** 返回当前语言下的农田设施名称与简介 */
export const farmFacilityText = (facility: FacilityDef): { name: string; desc: string } => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return {
    name: tr(`farm:facilities.${facility.id}.name`, { defaultValue: facility.name }),
    desc: tr(`farm:facilities.${facility.id}.desc`, { defaultValue: facility.desc }),
  };
};

/** 返回当前语言下的农事季节标签 */
export const farmSeasonStageText = (stage: FarmSeasonStage): string => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return tr(`farm:seasons.${stage}`, { defaultValue: stage });
};
