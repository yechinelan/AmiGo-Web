import { beforeEach, describe, expect, it } from 'vitest';
import { buildDefaultAccounts } from './bank';
import { foundCompany, settleMonthlyCompanies } from './company';
import { INITIAL_FAMILY_STATE } from './family';
import {
  EMPTY_FARM_META,
  FARMS_KEY,
  FARM_CROPS,
  FARM_FACILITIES,
  FARM_LOCUST_EVENT_ID,
  FARM_META_KEY,
  FARM_REQUISITION_EVENT_ID,
  FARM_TIERS,
  GRANARY_MAX_MONTHS,
  ROYAL_ESTATE_PROPERTY_ID,
  activeFarmLinkages,
  applyLocustMitigation,
  assignFarmManager,
  buildFacility,
  buyFarm,
  canBuyFarm,
  canBuildFacility,
  canPlantCrop,
  farmCropText,
  farmFacilityText,
  farmLaborSummary,
  farmSeasonalPriceFactor,
  farmSellProceedsAt,
  farmTierText,
  farmsValue,
  granaryLotValueAt,
  inheritFarmsOnSuccession,
  loadFarms,
  plantPlot,
  reformFarms1920,
  resolveWartimeRequisition,
  saveFarms,
  sellFarm,
  sellGranaryLot,
  setFarmHelpers,
  setFarmPermanentWorkers,
  setFarmSeasonalWorkers,
  setFarmUseEstateSlaves,
  settleMonthlyFarms,
  type OwnedFarm,
} from './farm';
import { familyNetWorth } from './familyRank';
import { loadMarket } from './stockMarket';
import { advanceMonth, type MonthInput } from './monthTick';
import { isSyncableSaveKey } from './saveSchema';
import { createInitialStableState, generateHorse, settleStableMonth } from '../features/horse-racing/horseStable';
import { calculateLivingCost } from './livingCost';
import { EMPTY_TAX_STATE } from './tax';
import { EMPTY_RETAINERS } from './retainers';
import { changeLanguage, DEFAULT_LANGUAGE } from '../i18n';

const QUIET_RNG = () => 0.99;

const makeMonthInput = (overrides: Partial<MonthInput> = {}): MonthInput => ({
  year: 1870,
  month: 3,
  nextYear: 1870,
  nextMonth: 4,
  isRegistered: true,
  birthRegisteredYear: 1852,
  currentAge: 26,
  playerName: '伊万·测试',
  gender: '男',
  playerOccupation: '',
  playerTraits: [],
  appearance: null,
  godMode: false,
  playerLifespan: 80,
  coins: 500_000,
  health: 85,
  reputation: 30,
  family: {
    ...INITIAL_FAMILY_STATE,
    origin: { classId: 'merchant', classLabel: '富商', surname: '瓦伦丁', isValentine: false, members: [] },
  },
  disease: null,
  antibodies: [],
  guardianship: null,
  hasAuction: false,
  pendingSimEventIds: [],
  simRecent: {},
  bankAccounts: buildDefaultAccounts(100_000, 0),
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

describe('农场置地准入、估值与云存档白名单', () => {
  it('校验年龄、奴籍、服刑、上限 2 处与阿苏时期大型农庄限制', () => {
    const baseCtx = {
      isRegistered: true,
      age: 22,
      classId: 'merchant' as const,
      coins: 2_000_000,
      year: 1870,
      month: 3,
      inPrison: false,
      inMilitaryService: false,
    };

    expect(canBuyFarm('homestead', [], { ...baseCtx, age: 17 })).toEqual({ ok: false, reason: 'too_young' });
    expect(canBuyFarm('homestead', [], { ...baseCtx, classId: 'slave' })).toEqual({ ok: false, reason: 'slave_barred' });
    expect(canBuyFarm('homestead', [], { ...baseCtx, inPrison: true })).toEqual({ ok: false, reason: 'in_prison' });
    expect(canBuyFarm('great_estate', [], { ...baseCtx, year: 1920, month: 2 })).toEqual({
      ok: false,
      reason: 'soviet_restricted',
    });
    expect(canBuyFarm('homestead', [], { ...baseCtx, year: 1920, month: 2 }).ok).toBe(true);

    const first = buyFarm([], 'homestead', 1870, 3, '瓦伦丁');
    const second = buyFarm(first.farms, 'manor_farm', 1870, 3, '瓦伦丁');
    expect(canBuyFarm('homestead', second.farms, baseCtx)).toEqual({ ok: false, reason: 'max_count' });

    const sellPreview = farmSellProceedsAt(first.farms[0], 1870, 3);
    const sold = sellFarm(first.farms, first.created.uid, 1870, 3);
    expect(sold.farms).toHaveLength(0);
    expect(sold.proceeds).toBe(sellPreview.total);
    expect(sold.proceeds).toBe(Math.round(Math.round(18_000 * 0.75) * 0.96));

    expect(isSyncableSaveKey(FARMS_KEY)).toBe(true);
    expect(isSyncableSaveKey(FARM_META_KEY)).toBe(true);
  });

  it('家族资产净值计入已保存农场估值', () => {
    const before = familyNetWorth(50_000, 0, 0, 0, 0, 0, 1870, 3);
    const bought = buyFarm([], 'manor_farm', 1870, 3, '瓦伦丁');
    saveFarms(bought.farms);
    expect(loadFarms()).toHaveLength(1);
    const after = familyNetWorth(50_000, 0, 0, 0, 0, 0, 1870, 3);
    expect(after - before).toBe(farmsValue(bought.farms, 1870, 3));
  });
});

describe('四季轮作、地力硬衰减红线与养地机制', () => {
  it('连续 3 季单一种植长绒棉必使地力跌破 40，轮作紫花苜蓿与畜牧厩肥可恢复地力', () => {
    let farms = buyFarm([], 'manor_farm', 1870, 4, '瓦伦丁').farms;
    // 在地块 #1 建绵羊群以验证相邻地块 #0/#2 的年终增肥效果，地块 #0 连作 3 季棉花
    farms = plantPlot(farms, farms[0].uid, 2, 'sheep', 1870, 4).farms;
    farms = setFarmPermanentWorkers(farms, farms[0].uid, 2);

    const runMonths = (startYear: number, startMonth: number, count: number) => {
      let y = startYear;
      let m = startMonth;
      for (let step = 0; step < count; step += 1) {
        if (m === 4 && farms[0].plots[0].cropId === null) {
          farms = plantPlot(farms, farms[0].uid, 0, 'cotton', y, m).farms;
        }
        const res = settleMonthlyFarms(
          {
            farms,
            year: y,
            month: m,
            cash: 500_000,
            playerEmployed: false,
            playerHealth: 90,
            inPrison: false,
            inMilitaryService: false,
            hasRoyalEstate: false,
            estateSlaves: 0,
            privateTroops: 0,
            hasTechBackground: false,
            eligibleKinIds: new Set(),
          },
          QUIET_RNG,
        );
        farms = res.farms;
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    };

    // 1870.04 播第 1 季 -> 1872.09 收第 3 季（30 个月）
    runMonths(1870, 4, 30);
    expect(farms[0].plots[0].fertility).toBeLessThan(40);
    // 相邻地块 #3 与 #1 经过两个 11 月受绵羊厩肥与冬藏休耕恢复至高地力
    expect(farms[0].plots[3].fertility).toBeGreaterThanOrEqual(90);

    // 在板结地块 #0 改种紫花苜蓿 4 个月后地力显著回升
    const fertilityBeforeAlfalfa = farms[0].plots[0].fertility;
    farms = plantPlot(farms, farms[0].uid, 0, 'alfalfa', 1873, 4).farms;
    for (let m = 4; m <= 7; m += 1) {
      farms = settleMonthlyFarms(
        {
          farms,
          year: 1873,
          month: m,
          cash: 500_000,
          playerEmployed: false,
          playerHealth: 90,
          inPrison: false,
          inMilitaryService: false,
          hasRoyalEstate: false,
          estateSlaves: 0,
          privateTroops: 0,
          hasTechBackground: false,
          eligibleKinIds: new Set(),
        },
        QUIET_RNG,
      ).farms;
    }
    expect(farms[0].plots[0].fertility).toBeGreaterThanOrEqual(fertilityBeforeAlfalfa + 18);
  });

  it('小农田未建灌溉渠禁止种棉，建成后解除限制并解锁蒸汽农机年份门槛', () => {
    let farms = buyFarm([], 'homestead', 1870, 4, '瓦伦丁').farms;
    expect(canPlantCrop(farms[0], 0, 'cotton', 50_000, 1870, 4)).toEqual({
      ok: false,
      reason: 'needs_irrigation',
    });
    expect(canPlantCrop(farms[0], 0, 'spring_wheat', 50_000, 1870, 9)).toEqual({
      ok: false,
      reason: 'wrong_season',
    });
    expect(canBuildFacility(farms[0], 'wineryDryer', 100_000, 1870, 4)).toEqual({
      ok: false,
      reason: 'needs_manor',
    });
    expect(canBuildFacility(farms[0], 'steamTractors', 100_000, 1904, 12)).toEqual({
      ok: false,
      reason: 'year_locked',
      minYear: 1905,
    });
    expect(canBuildFacility(farms[0], 'steamTractors', 100_000, 1905, 1).ok).toBe(true);

    farms = buildFacility(farms, farms[0].uid, 'irrigation', 1870, 4).farms;
    expect(canPlantCrop(farms[0], 0, 'cotton', 50_000, 1870, 4).ok).toBe(true);
  });
});

describe('粮仓择时、陈酿溢价与跨模块联动', () => {
  it('防潮大粮仓按月损耗 1.5%、酒窖陈酿 6 月溢价 28%、超期 9 月强制清仓', () => {
    let farms = buyFarm([], 'manor_farm', 1870, 9, '瓦伦丁').farms;
    farms = buildFacility(farms, farms[0].uid, 'granary', 1870, 9).farms;
    farms = buildFacility(farms, farms[0].uid, 'wineryDryer', 1870, 9).farms;
    farms[0].granary = [
      { id: 'lot_wine', cropId: 'vineyard', valueAtBase: 2_000, storedMonths: 5 },
      { id: 'lot_wheat', cropId: 'spring_wheat', valueAtBase: 1_500, storedMonths: GRANARY_MAX_MONTHS - 1 },
    ];

    const res = settleMonthlyFarms(
      {
        farms,
        year: 1871,
        month: 3,
        cash: 100_000,
        playerEmployed: false,
        playerHealth: 90,
        inPrison: false,
        inMilitaryService: false,
        hasRoyalEstate: false,
        estateSlaves: 0,
        privateTroops: 0,
        hasTechBackground: false,
        eligibleKinIds: new Set(),
      },
      QUIET_RNG,
    );

    // 存满 9 个月的小麦批次自动强清，葡萄批次达 6 个月完成陈酿并享冬春 1.12x 与 +28% 溢价
    expect(res.farms[0].granary).toHaveLength(1);
    const wineLot = res.farms[0].granary[0];
    expect(wineLot.agedWine).toBe(true);
    expect(wineLot.valueAtBase).toBeLessThan(2_000);
    const agedPrice = granaryLotValueAt(wineLot, 1871, 3);
    const unagedPrice = granaryLotValueAt({ ...wineLot, agedWine: false }, 1871, 3);
    expect(agedPrice).toBeGreaterThan(unagedPrice);

    const sold = sellGranaryLot(res.farms, res.farms[0].uid, wineLot.id, 1871, 3);
    expect(sold.proceeds).toBe(agedPrice);
    expect(farmSeasonalPriceFactor('spring_wheat', 1915, 3)).toBeGreaterThan(
      farmSeasonalPriceFactor('spring_wheat', 1871, 9),
    );
  });

  it('打通生活费口粮抵扣、马厩苜蓿抵扣、企业棉花羊毛加成与私家庄园维护减免', () => {
    let farms = buyFarm([], 'great_estate', 1870, 4, '瓦伦丁').farms;
    farms[0].grainRationMonths = 6;
    farms[0].grainRationRate = 0.25;
    farms[0].alfalfaMonths = 6;
    farms[0].alfalfaRate = 0.45;
    farms[0].cottonSupplyMonths = 3;
    farms[0].woolSupplyMonths = 6;

    const links = activeFarmLinkages(farms);
    expect(links.grainLivingDiscountRate).toBe(0.25);
    expect(links.alfalfaForageDiscountRate).toBe(0.45);
    expect(links.cottonSupplyActive).toBe(true);
    expect(links.woolSupplyActive).toBe(true);

    const baseLiving = calculateLivingCost({
      classId: 'merchant',
      age: 30,
      year: 1870,
      month: 5,
      hasLivingParent: false,
      hasSpouse: false,
      spouseEmployed: false,
      minorChildrenCount: 0,
    });
    const grainLiving = calculateLivingCost({
      classId: 'merchant',
      age: 30,
      year: 1870,
      month: 5,
      hasLivingParent: false,
      hasSpouse: false,
      spouseEmployed: false,
      minorChildrenCount: 0,
      farmGrainDiscountRate: links.grainLivingDiscountRate,
    });
    expect(grainLiving.farmGrainDiscountAmount).toBeGreaterThan(0);
    expect(grainLiving.totalCost).toBeLessThan(baseLiving.totalCost);

    const horse = generateHorse({ id: 'h1', breed: 'mongolian', year: 1870, month: 1, rng: () => 0.5 });
    const stable = { ...createInitialStableState(), horses: [horse], selectedHorseId: horse.id };
    const fullStable = settleStableMonth({
      state: stable,
      isRegistered: true,
      hasRanch: false,
      cash: 100_000,
      nextYear: 1870,
      nextMonth: 5,
    });
    const discountedStable = settleStableMonth({
      state: stable,
      isRegistered: true,
      hasRanch: false,
      cash: 100_000,
      nextYear: 1870,
      nextMonth: 5,
      alfalfaDiscountRate: links.alfalfaForageDiscountRate,
    });
    expect(discountedStable.paid).toBeLessThan(fullStable.paid);

    // 验证棉花直供纺织厂 +8% 与羊毛直供手工作坊 +6%
    const mill = foundCompany([], 'textile_mill', 1870, 1, '瓦伦丁').companies;
    const shop = foundCompany([], 'workshop', 1870, 1, '瓦伦丁').companies;
    const millBase = settleMonthlyCompanies(
      { companies: mill, year: 1870, month: 5, privateTroops: 0, inChamber: false, livingAdultKinIds: new Set() },
      () => 0.5,
    );
    const millCotton = settleMonthlyCompanies(
      {
        companies: mill,
        year: 1870,
        month: 5,
        privateTroops: 0,
        inChamber: false,
        livingAdultKinIds: new Set(),
        farmCottonSupply: true,
      },
      () => 0.5,
    );
    expect(millCotton.taxableProfit).toBeGreaterThan(millBase.taxableProfit);

    const shopBase = settleMonthlyCompanies(
      { companies: shop, year: 1870, month: 5, privateTroops: 0, inChamber: false, livingAdultKinIds: new Set() },
      () => 0.5,
    );
    const shopWool = settleMonthlyCompanies(
      {
        companies: shop,
        year: 1870,
        month: 5,
        privateTroops: 0,
        inChamber: false,
        livingAdultKinIds: new Set(),
        farmWoolSupply: true,
      },
      () => 0.5,
    );
    expect(shopWool.taxableProfit).toBeGreaterThan(shopBase.taxableProfit);

    // advanceMonth 同时结算生活费、马厩、企业与大片农庄私家庄园 20% 维护减免
    const withoutEstate = advanceMonth(
      makeMonthInput({
        farms,
        companies: mill,
        horseStable: stable,
        properties: [],
      }),
      () => 0.99,
    );
    const withEstate = advanceMonth(
      makeMonthInput({
        farms,
        companies: mill,
        horseStable: stable,
        properties: [{ propertyId: ROYAL_ESTATE_PROPERTY_ID, currentValue: 950_000, isPrimaryResidence: true }],
      }),
      () => 0.99,
    );
    expect(withEstate.farms).toHaveLength(1);
    // 私家庄园可节省大片农庄固定维护 600 ₽（同时扣减庄园自身维护，验证农场成本字段独立降低）
    expect(withEstate.farms![0].totalNetProfit ?? 0).toBeGreaterThan(withoutEstate.farms![0].totalNetProfit ?? 0);
  });
});

describe('农事灾害交互、1920 土地改革、传承与 20 年稳健收益率校验', () => {
  it('蝗灾触发推演卡并支持扑打减损，战时军粮统购支持遵命与走私分支', () => {
    let farms = buyFarm([], 'manor_farm', 1915, 7, '瓦伦丁').farms;
    farms = plantPlot(farms, farms[0].uid, 0, 'spring_wheat', 1915, 4).farms;
    // 使随机序列命中蝗灾（夏月 7 月：跳过旱灾 >= 0.08，命中蝗灾 < 0.04）
    const seq = [0.5, 0.01];
    let cursor = 0;
    const locustRes = settleMonthlyFarms(
      {
        farms,
        year: 1915,
        month: 7,
        cash: 100_000,
        playerEmployed: false,
        playerHealth: 90,
        inPrison: false,
        inMilitaryService: false,
        hasRoyalEstate: false,
        estateSlaves: 0,
        privateTroops: 0,
        hasTechBackground: false,
        eligibleKinIds: new Set(),
      },
      () => seq[cursor++] ?? 0.99,
    );
    expect(locustRes.pendingEvent?.defId).toBe(FARM_LOCUST_EVENT_ID);
    expect(locustRes.farms[0].plots[0].damagedRatio).toBeCloseTo(0.45, 2);

    const mitigated = applyLocustMitigation(locustRes.farms);
    expect(mitigated[0].plots[0].damagedRatio).toBeCloseTo(0.15, 2);

    // 战时军粮统购：遵命按 80% 结算，走私按 135% 结算，查抄没收 0 到账
    const withGrain: OwnedFarm[] = [
      {
        ...mitigated[0],
        granary: [{ id: 'g1', cropId: 'spring_wheat', valueAtBase: 4_000, storedMonths: 1 }],
      },
    ];
    const reqTrigger = settleMonthlyFarms(
      {
        farms: withGrain,
        year: 1915,
        month: 10,
        cash: 100_000,
        playerEmployed: false,
        playerHealth: 90,
        inPrison: false,
        inMilitaryService: false,
        hasRoyalEstate: false,
        estateSlaves: 0,
        privateTroops: 0,
        hasTechBackground: false,
        eligibleKinIds: new Set(),
      },
      () => 0.1,
    );
    expect(reqTrigger.pendingEvent?.defId).toBe(FARM_REQUISITION_EVENT_ID);

    const comply = resolveWartimeRequisition(withGrain, 'comply', 1915, 10);
    const smuggleOk = resolveWartimeRequisition(withGrain, 'smuggle_success', 1915, 10);
    const smuggleCaught = resolveWartimeRequisition(withGrain, 'smuggle_caught', 1915, 10);
    expect(smuggleOk.cashDelta).toBeGreaterThan(comply.cashDelta);
    expect(comply.cashDelta).toBeGreaterThan(0);
    expect(smuggleCaught.cashDelta).toBe(0);
    expect(comply.farms[0].granary[0].valueAtBase).toBe(2_800);
  });

  it('1920.02 土地改革保留小农田、缩编田庄至 4 块、国有化大片农庄并委任布尔什维克管委', () => {
    const f1 = buyFarm([], 'homestead', 1880, 3, '瓦伦丁').farms[0];
    const f2 = buyFarm([], 'manor_farm', 1880, 3, '瓦伦丁').farms[0];
    const f3 = buyFarm([], 'great_estate', 1880, 3, '瓦伦丁').farms[0];

    const reformKeepAndTrim = reformFarms1920(
      [{ ...f1, useEstateSlaves: true }, { ...f2, useEstateSlaves: true }],
      EMPTY_FARM_META,
      1920,
      2,
      false,
    );
    expect(reformKeepAndTrim.farms).toHaveLength(2);
    expect(reformKeepAndTrim.farms[0].plots).toHaveLength(4);
    expect(reformKeepAndTrim.farms[1].plots).toHaveLength(4);
    expect(reformKeepAndTrim.farms[0].useEstateSlaves).toBe(false);
    expect(reformKeepAndTrim.compensation).toBeGreaterThan(0);
    expect(reformKeepAndTrim.committeeAppointed).toBe(false);

    const reformEstateBolshevik = reformFarms1920([f3], EMPTY_FARM_META, 1920, 2, true);
    expect(reformEstateBolshevik.farms).toHaveLength(0);
    expect(reformEstateBolshevik.nationalizedEstates).toBe(1);
    expect(reformEstateBolshevik.committeeAppointed).toBe(true);
    expect(reformEstateBolshevik.meta.stateFarmCommittee).toBe(true);

    // 成为管委后在阿苏时期无农场也可领取月俸
    const stipendRes = settleMonthlyFarms(
      {
        farms: [],
        farmMeta: reformEstateBolshevik.meta,
        year: 1920,
        month: 3,
        cash: 10_000,
        playerEmployed: false,
        playerHealth: 80,
        inPrison: false,
        inMilitaryService: false,
        hasRoyalEstate: false,
        estateSlaves: 0,
        privateTroops: 0,
        hasTechBackground: false,
        eligibleKinIds: new Set(),
      },
      QUIET_RNG,
    );
    expect(stipendRes.netCashDelta).toBeGreaterThan(0);
  });

  it('传承保留土地与设施但清空季节短工并解除已继位管事，且人力与技术管事计算正确', () => {
    let farms = buyFarm([], 'manor_farm', 1875, 3, '瓦伦丁').farms;
    farms = setFarmSeasonalWorkers(farms, farms[0].uid, 2, 3);
    farms = assignFarmManager(farms, farms[0].uid, 'child_1', '安娜');
    farms = setFarmHelpers(farms, farms[0].uid, ['child_2']);
    farms = setFarmUseEstateSlaves(farms, farms[0].uid, true, 1875, 3);

    const labor = farmLaborSummary(farms[0], {
      month: 3,
      playerLaborShare: 1,
      hasLivingManager: true,
      livingHelperCount: 1,
      estateSlaveShare: 1,
    });
    expect(labor.supplied).toBe(5.5);

    const inherited = inheritFarmsOnSuccession(farms, 'child_1');
    expect(inherited[0].seasonalWorkers).toBe(0);
    expect(inherited[0].managerId).toBeUndefined();
    expect(inherited[0].helperIds).toEqual(['child_2']);
  });

  it('城郊小农田 20 年合理轮作保持正收益且不触发资产无限膨胀', () => {
    let farms = buyFarm([], 'homestead', 1870, 1, '瓦伦丁').farms;
    const initialCapital = 18_000;
    let totalInputSpent = 0;
    let totalNetCash = 0;

    let y = 1870;
    let m = 1;
    for (let step = 0; step < 240; step += 1) {
      // 4 块地轮作：地块 0/1 奇偶年轮种春小麦与紫花苜蓿，地块 2 种甜菜，地块 3 偶年播冬小麦
      if (m === 3) {
        for (const idx of [0, 1]) {
          if (farms[0].plots[idx].cropId === null) {
            const crop = (y + idx) % 2 === 0 ? 'spring_wheat' : 'alfalfa';
            const res = plantPlot(farms, farms[0].uid, idx, crop, y, m);
            farms = res.farms;
            totalInputSpent += res.cost;
          }
        }
      }
      if (m === 4 && farms[0].plots[2].cropId === null) {
        const res = plantPlot(farms, farms[0].uid, 2, 'beet_potato', y, m);
        farms = res.farms;
        totalInputSpent += res.cost;
      }
      if (m === 10 && farms[0].plots[3].cropId === null) {
        const res = plantPlot(farms, farms[0].uid, 3, 'winter_wheat', y, m);
        farms = res.farms;
        totalInputSpent += res.cost;
      }

      const tick = settleMonthlyFarms(
        {
          farms,
          year: y,
          month: m,
          cash: 100_000,
          playerEmployed: false,
          playerHealth: 90,
          inPrison: false,
          inMilitaryService: false,
          hasRoyalEstate: false,
          estateSlaves: 0,
          privateTroops: 0,
          hasTechBackground: false,
          eligibleKinIds: new Set(),
        },
        QUIET_RNG,
      );
      farms = tick.farms;
      totalNetCash += tick.netCashDelta;
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }

    const netProfit20Y = totalNetCash - totalInputSpent;
    const annualized = netProfit20Y / 20 / initialCapital;
    // 20 年合理轮作应稳定盈利，且受地力与维护约束不会超过 30%/年 失控膨胀
    expect(netProfit20Y).toBeGreaterThan(0);
    expect(annualized).toBeGreaterThan(0.05);
    expect(annualized).toBeLessThan(0.3);
  });

  it('河谷田庄与领主大片农庄按规模正常雇工轮作 20 年实现稳定正向回报', () => {
    for (const cfg of [
      { tier: 'manor_farm' as const, perm: 2, peak: 2, cap: 180_000 },
      { tier: 'great_estate' as const, perm: 3, peak: 3, cap: 720_000 },
    ]) {
      let farms = buyFarm([], cfg.tier, 1870, 1, '瓦伦丁').farms;
      const uid = farms[0].uid;
      farms = buildFacility(farms, uid, 'irrigation', 1870, 1).farms;
      farms = buildFacility(farms, uid, 'granary', 1870, 1).farms;
      farms = buildFacility(farms, uid, 'wineryDryer', 1870, 1).farms;
      farms = setFarmPermanentWorkers(farms, uid, cfg.perm);
      let spent = 0;
      let cashFlow = 0;
      for (let i = 0; i < 240; i += 1) {
        const y = 1870 + Math.floor(i / 12);
        const m = (i % 12) + 1;
        const isPeak = m === 3 || m === 4 || m === 9 || m === 10;
        farms = setFarmSeasonalWorkers(farms, uid, isPeak ? cfg.peak : 0, m);
        const half = Math.floor(farms[0].plots.length / 2);
        for (const plot of farms[0].plots) {
          if (plot.cropId !== null) {
            continue;
          }
          if (plot.index >= half) {
            const p = plantPlot(farms, uid, plot.index, 'cattle', y, m);
            if (p.planted) {
              spent += p.cost;
              farms = p.farms;
            }
          } else if (m === 3 || m === 4) {
            const crop = plot.fertility < 55 ? 'alfalfa' : plot.index % 2 === 0 ? 'spring_wheat' : 'cotton';
            const p = plantPlot(farms, uid, plot.index, crop, y, m);
            if (p.planted) {
              spent += p.cost;
              farms = p.farms;
            }
          }
        }
        const tick = settleMonthlyFarms(
          {
            farms,
            year: y,
            month: m,
            cash: 5_000_000,
            playerEmployed: false,
            playerHealth: 90,
            inPrison: false,
            inMilitaryService: false,
            hasRoyalEstate: cfg.tier === 'great_estate',
            estateSlaves: 0,
            privateTroops: 0,
            hasTechBackground: false,
            eligibleKinIds: new Set(),
          },
          QUIET_RNG,
        );
        farms = tick.farms;
        cashFlow += tick.netCashDelta;
      }
      const net = cashFlow - spent;
      const annualized = net / 20 / cfg.cap;
      expect(net).toBeGreaterThan(0);
      expect(annualized).toBeGreaterThan(0.06);
      expect(annualized).toBeLessThan(0.35);
    }
  });

  it('农场三语元数据在英文模式下无中文泄漏', async () => {
    await changeLanguage('en');
    const cjk = /[\u4e00-\u9fff]/;
    for (const tier of FARM_TIERS) {
      expect(farmTierText(tier).name).not.toMatch(cjk);
      expect(farmTierText(tier).desc).not.toMatch(cjk);
    }
    for (const crop of FARM_CROPS) {
      expect(farmCropText(crop).name).not.toMatch(cjk);
      expect(farmCropText(crop).desc).not.toMatch(cjk);
    }
    for (const fac of FARM_FACILITIES) {
      expect(farmFacilityText(fac).name).not.toMatch(cjk);
      expect(farmFacilityText(fac).desc).not.toMatch(cjk);
    }
  });
});
