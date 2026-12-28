import { describe, expect, it } from 'vitest';
import { buildDefaultAccounts } from './bank';
import { buildCpiSeries, cpiIndex, cpiMultiplier, wageCpiMultiplier } from './cpi';
import { calculateEstateStampDuty, settleEstateSuccession } from './estateTax';
import { INITIAL_FAMILY_STATE, LEGACY_ORIGIN } from './family';
import { HOUSING_MARKET_PROPERTIES } from './housing';
import { JOB_POSITIONS } from './jobs';
import { SIM_EVENTS, resolveOption, scaleSimOption } from './simEvents';
import { bribePerMonthAt } from './prison';
import { caseCost } from './court';
import { HOSPITALS, hospitalCostAt } from './hospital';
import { RELIEFS, applyRelief, reliefWealthLimitAt } from './welfare';
import { BULLFIGHT_PRIZE, THEATER_COST, leisureCostAt } from './leisure';
import { calculateLivingCost, marriageCostForClass, settleLivingCost } from './livingCost';
import { advanceMonth, MonthInput } from './monthTick';
import { FULL_SENIORITY_MONTHS, monthlySalary, seniorityFactor } from './monthly';
import {
  EMPTY_RETAINERS,
  PRIVATE_TROOP_PRICE,
  PRIVATE_TROOP_PRICE_MODERN,
  emancipateAndDisarm1920,
  privateTroopInfluenceBonus,
  privateTroopPrice,
  retainerAddBlocked,
  settleRetainers,
} from './retainers';
import {
  DEFAULT_SLAVE_STATUS,
  applySlaveWageCut,
  currentRedemptionCost,
  resolveSelfEscape,
  stepSlaveAndDebtStatus,
} from './slavery';
import { INITIAL_STOCKS, advanceMarket, loadMarket } from './stockMarket';
import { executeBuyOrder, executeSellOrder, stockStampDuty } from './stockTrading';
import {
  EMPTY_TAX_STATE,
  calculateProgressiveIncomeTax,
  calculatePropertyTax,
  payTaxArrears,
  settleMonthlyTax,
} from './tax';
import { SLAVE_FOOD, coachmanCost, settleGarage, slaveBlocked } from './vehicles';

const seededRng = (seed = 42) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

const QUIET = () => 0.999;

const makeFamily = (classId: string, classLabel: string) => ({
  ...INITIAL_FAMILY_STATE,
  origin: { ...LEGACY_ORIGIN, classId, classLabel, isValentine: false },
});

const baseMonthInput = (over: Partial<MonthInput> = {}): MonthInput => ({
  year: 1875,
  month: 5,
  nextYear: 1875,
  nextMonth: 6,
  isRegistered: true,
  birthRegisteredYear: 1853,
  currentAge: 30,
  playerName: '测试角色',
  gender: '男',
  playerOccupation: '待业',
  playerTraits: [],
  appearance: null,
  godMode: false,
  playerLifespan: null,
  coins: 50_000,
  health: 80,
  reputation: 20,
  family: makeFamily('commoner', '平民'),
  disease: null,
  antibodies: [],
  guardianship: null,
  hasAuction: false,
  pendingSimEventIds: [],
  simRecent: {},
  bankAccounts: buildDefaultAccounts(0, 0),
  market: loadMarket(),
  properties: null,
  rental: null,
  vehicles: [],
  licenses: [],
  coachman: null,
  prison: null,
  job: null,
  jobMonthsWorked: FULL_SENIORITY_MONTHS,
  childJob: null,
  retainers: EMPTY_RETAINERS,
  taxState: EMPTY_TAX_STATE,
  slaveStatus: DEFAULT_SLAVE_STATUS,
  ...over,
});

describe('帝国物价指数与工龄薪资体系', () => {
  it('1870 基准指数为 100，战乱年份物价飙升且名义工资滞后于通胀', () => {
    expect(cpiIndex(1870)).toBe(100);
    expect(cpiMultiplier(1914)).toBeGreaterThan(cpiMultiplier(1913));
    expect(cpiMultiplier(1917)).toBeGreaterThan(cpiMultiplier(1914));
    expect(wageCpiMultiplier(1917)).toBeLessThan(cpiMultiplier(1917));
    expect(buildCpiSeries(1870, 1920)).toHaveLength(51);
  });

  it('新入职按 60% 起薪，满 5 年工龄达到全额月薪', () => {
    expect(seniorityFactor(0)).toBe(0.6);
    expect(seniorityFactor(24)).toBe(0.8);
    expect(seniorityFactor(60)).toBe(1);
    const entry = monthlySalary(100, 20, 0, 1870, 1);
    const veteran = monthlySalary(100, 25, 60, 1870, 1);
    expect(entry).toBe(Math.round(2200 * 0.6));
    expect(veteran).toBe(2200);
  });
});

describe('阶层生活费与家庭抚养费', () => {
  it('未成年且有在世父母时生活费由父母承担；成年后按阶层与配偶子女累加，家奴与仆从按比例抵扣', () => {
    const minor = calculateLivingCost({
      classId: 'noble',
      age: 14,
      year: 1870,
      month: 1,
      hasLivingParent: true,
      hasSpouse: false,
      spouseEmployed: false,
      minorChildrenCount: 0,
    });
    expect(minor.coveredByParents).toBe(true);
    expect(minor.totalCost).toBe(0);

    const adultWithoutStaff = calculateLivingCost({
      classId: 'noble',
      age: 28,
      year: 1870,
      month: 1,
      hasLivingParent: false,
      hasSpouse: true,
      spouseEmployed: false,
      minorChildrenCount: 2,
    });
    const adultWithStaff = calculateLivingCost({
      classId: 'noble',
      age: 28,
      year: 1870,
      month: 1,
      hasLivingParent: false,
      hasSpouse: true,
      spouseEmployed: false,
      minorChildrenCount: 2,
      domesticSlaves: 2,
      hiredServants: 1,
    });
    expect(adultWithoutStaff.totalCost).toBe(22_000 + Math.round(22_000 * 0.35) + Math.round(22_000 * 0.4));
    expect(adultWithStaff.serviceDiscountRate).toBeCloseTo(0.39, 4);
    expect(adultWithStaff.totalCost).toBeLessThan(adultWithoutStaff.totalCost);
    expect(marriageCostForClass('noble', 1870, 1)).toBeGreaterThan(marriageCostForClass('commoner', 1870, 1));

    // 25 岁以下全职高等学府在读且有在世父母时免除成人生活费；满 25 岁不再免除
    const student19 = calculateLivingCost({
      classId: 'middle',
      age: 19,
      year: 1880,
      month: 2,
      hasLivingParent: true,
      hasSpouse: false,
      spouseEmployed: false,
      minorChildrenCount: 0,
      enrolledHigher: true,
    });
    expect(student19.coveredByParents).toBe(true);
    expect(student19.totalCost).toBe(0);

    const student25 = calculateLivingCost({
      classId: 'middle',
      age: 25,
      year: 1886,
      month: 2,
      hasLivingParent: true,
      hasSpouse: false,
      spouseEmployed: false,
      minorChildrenCount: 0,
      enrolledHigher: true,
    });
    expect(student25.coveredByParents).toBe(false);
    expect(student25.totalCost).toBeGreaterThan(0);

    // 富商雇佣自由仆从（15% 抵扣）的月度抵扣额高于仆从基准月薪，形成正向降本激励
    const merchantWithServant = calculateLivingCost({
      classId: 'merchant',
      age: 28,
      year: 1870,
      month: 1,
      hasLivingParent: false,
      hasSpouse: false,
      spouseEmployed: false,
      minorChildrenCount: 0,
      hiredServants: 1,
    });
    expect(merchantWithServant.serviceDiscountAmount).toBeGreaterThan(700);
  });

  it('无力支付体面生活费时扣除声望，极端赤贫额外损耗健康', () => {
    const res = settleLivingCost(
      {
        classId: 'middle',
        age: 30,
        year: 1870,
        month: 1,
        hasLivingParent: false,
        hasSpouse: false,
        spouseEmployed: false,
        minorChildrenCount: 0,
      },
      20,
    );
    expect(res.paid).toBe(20);
    expect(res.downgraded).toBe(true);
    expect(res.repPenalty).toBe(-1);
    expect(res.healthDamage).toBe(2);
  });
});

describe('奴仆、庄园奴工、私兵与死士经济', () => {
  it('1900 年后私兵换装洋枪费用上涨，私兵规模提升家族影响力', () => {
    expect(privateTroopPrice(1899)).toBe(PRIVATE_TROOP_PRICE);
    expect(privateTroopPrice(1900)).toBe(PRIVATE_TROOP_PRICE_MODERN);
    expect(privateTroopInfluenceBonus(0)).toBe(0);
    expect(privateTroopInfluenceBonus(10)).toBe(6);
    expect(privateTroopInfluenceBonus(30)).toBe(15);
  });

  it('1920.02 阿苏建立后禁止购奴与招募武装，存量车夫、家奴、奴工与私装全部强制无偿解放与缴械', () => {
    expect(slaveBlocked({ isRegistered: true, year: 1920, month: 1, coins: 50_000, coachman: null })).toBeNull();
    expect(slaveBlocked({ isRegistered: true, year: 1920, month: 2, coins: 50_000, coachman: null })).not.toBeNull();
    expect(
      retainerAddBlocked('privateTroop', {
        isRegistered: true,
        classId: 'noble',
        coins: 50_000,
        year: 1920,
        month: 2,
        retainers: EMPTY_RETAINERS,
        hasRanchOrEstate: true,
        secretSocietyInvited: false,
      }),
    ).not.toBeNull();

    const cleared = emancipateAndDisarm1920({
      domesticSlaves: 3,
      hiredServants: 2,
      estateSlaves: 2,
      privateTroops: 12,
      swornGuards: 2,
    });
    expect(cleared.freedSlaves).toBe(5);
    expect(cleared.disarmedTroops).toBe(12);
    expect(cleared.dispersedGuards).toBe(2);
    expect(cleared.state.hiredServants).toBe(2);
    expect(cleared.state.domesticSlaves).toBe(0);
    expect(cleared.state.privateTroops).toBe(0);

    const garage1920 = settleGarage(
      {
        vehicles: ['carriage', 'draft_horses'],
        licenses: [],
        coachman: { kind: 'slave', name: '伊万' },
        cash: 50_000,
        year: 1920,
        month: 2,
      },
      QUIET,
    );
    expect(garage1920.coachman).toBeNull();
    expect(coachmanCost({ kind: 'slave', name: '伊万' }, 1917, 1)).toBeGreaterThan(SLAVE_FOOD);
  });

  it('私兵欠饷会哗变劫财；死士可自动平息子嗣逼宫', () => {
    const mutiny = settleRetainers(
      {
        retainers: { ...EMPTY_RETAINERS, privateTroops: 6 },
        cash: 1_000,
        year: 1875,
        month: 6,
      },
      QUIET,
    );
    expect(mutiny.state.privateTroops).toBeLessThan(6);
    expect(mutiny.lootedCash).toBeGreaterThan(0);
    expect(mutiny.repDelta).toBe(-3);

    const familyWithCoup = {
      ...makeFamily('noble', '贵族'),
      children: [
        {
          id: 'heir_ambitious',
          name: '野心子',
          gender: '男' as const,
          birthYear: 1850,
          birthMonth: 1,
          ambition: 95,
          lifespan: 80,
        },
      ],
      affinity: { heir_ambitious: 10 },
      coupStreak: { heir_ambitious: 5 },
    };
    const tick = advanceMonth(
      baseMonthInput({
        family: familyWithCoup,
        coins: 500_000,
        retainers: { ...EMPTY_RETAINERS, swornGuards: 1 },
      }),
      QUIET,
    );
    expect(tick.pendingCoup).toBeNull();
    expect(tick.retainers?.swornGuards).toBe(0);
    expect(tick.logs.some(([, title]) => title === '死士平息逼宫')).toBe(true);
  });
});

describe('帝国税制、遗产印花税与证券印花税', () => {
  it('每年 1 月按阶层人头税、阶梯所得税、多套房产税与战时附加税征税，现金不足时自动划扣存款并支持补缴欠税', () => {
    expect(calculateProgressiveIncomeTax(12_000)).toBe(0);
    expect(calculateProgressiveIncomeTax(60_000)).toBe(Math.round(30_000 * 0.05 + 15_000 * 0.1));
    expect(
      calculatePropertyTax([
        { currentValue: 100_000, isPrimaryResidence: true },
        { currentValue: 200_000, isPrimaryResidence: false },
        { currentValue: 400_000, isPrimaryResidence: false },
      ]),
    ).toBe(200_000 * 0.005 + 400_000 * 0.01);

    const settled = settleMonthlyTax({
      taxState: { ...EMPTY_TAX_STATE, ytdIncome: 80_000 },
      monthlyTaxableIncome: 5_000,
      classId: 'merchant',
      age: 35,
      year: 1915,
      month: 1,
      cash: 2_000,
      bankAccounts: buildDefaultAccounts(50_000, 0),
      properties: [{ currentValue: 100_000, isPrimaryResidence: false }],
    });
    expect(settled.bill).not.toBeNull();
    expect(settled.cashPaid).toBe(2_000);
    expect(settled.depositPaid).toBeGreaterThan(0);
    expect(settled.state.ytdIncome).toBe(0);

    const paid = payTaxArrears({ ...EMPTY_TAX_STATE, arrears: 1_500, arrearsMonths: 4 }, 1_500);
    expect(paid.paid).toBe(1_500);
    expect(paid.state.arrears).toBe(0);
    expect(paid.state.arrearsMonths).toBe(0);
  });

  it('遗产印花税按档位累进且非继承人成年子女分产上限为 25%', () => {
    expect(calculateEstateStampDuty(40_000)).toBe(0);
    expect(calculateEstateStampDuty(600_000)).toBe(Math.round(450_000 * 0.05 + 100_000 * 0.1));

    const res = settleEstateSuccession({
      cash: 100_000,
      accounts: buildDefaultAccounts(900_000, 0),
      otherAdultChildrenCount: 8,
      year: 1900,
      month: 6,
    });
    expect(res.stampDuty).toBe(calculateEstateStampDuty(1_000_000));
    expect(res.siblingSplit).toBe(Math.round((1_000_000 - res.stampDuty) * 0.25));
    expect(res.cashLeft).toBe(0);
  });

  it('股票买卖双向征收 0.3% 印花税', () => {
    const stock = INITIAL_STOCKS[0];
    const buy = executeBuyOrder({
      stock,
      shares: 100,
      coins: 100_000,
      holdings: [],
      tradeLogs: [],
      tradingDay: 2,
      logId: 'b1',
    });
    expect(buy.ok).toBe(true);
    if (buy.ok) {
      const gross = Math.round(100 * stock.price);
      expect(buy.cost).toBe(gross + stockStampDuty(gross));
      const sell = executeSellOrder({
        stock,
        shares: 100,
        holdings: buy.nextHoldings,
        tradeLogs: buy.nextLogs,
        tradingDay: 3,
        logId: 's1',
      });
      expect(sell.ok).toBe(true);
      if (sell.ok) {
        expect(sell.revenue).toBe(gross - stockStampDuty(gross));
        expect(sell.realizedProfit).toBeLessThan(0);
      }
    }
  });
});

describe('奴隶出身、债奴与 40 年封闭财务曲线校验', () => {
  it('奴籍收入被主人抽成 65%，逃亡在动乱年成功率更高，连续 12 个月资不抵债沦为债奴（贵族免疫）', () => {
    const cut = applySlaveWageCut(1_000);
    expect(cut.masterCut).toBe(650);
    expect(cut.netWage).toBe(350);
    expect(currentRedemptionCost(DEFAULT_SLAVE_STATUS, 1915, 1)).toBeGreaterThan(DEFAULT_SLAVE_STATUS.redemptionPrice);

    const escaped = resolveSelfEscape(DEFAULT_SLAVE_STATUS, 1880, () => 0.5);
    expect(escaped.ok && escaped.escaped).toBe(true);
    const caught = resolveSelfEscape(DEFAULT_SLAVE_STATUS, 1875, () => 0.5);
    expect(caught.ok && !caught.escaped).toBe(true);

    const debtor = stepSlaveAndDebtStatus({
      status: { ...DEFAULT_SLAVE_STATUS, debtDefaultMonths: 11 },
      classId: 'commoner',
      age: 30,
      year: 1890,
      month: 4,
      cash: 0,
      bankAccounts: buildDefaultAccounts(0, 30_000),
      hasOwnedProperties: false,
      capitalizedInterest: 200,
      taxArrears: 2_000,
    });
    expect(debtor.enslaved).toBe(true);
    expect(debtor.clearedLoan).toBe(30_000);
    expect(debtor.status.reason).toBe('debt');

    const immuneNoble = stepSlaveAndDebtStatus({
      status: { ...DEFAULT_SLAVE_STATUS, debtDefaultMonths: 11 },
      classId: 'noble',
      age: 30,
      year: 1890,
      month: 4,
      cash: 0,
      bankAccounts: buildDefaultAccounts(0, 50_000),
      hasOwnedProperties: false,
      capitalizedInterest: 500,
      taxArrears: 5_000,
    });
    expect(immuneNoble.enslaved).toBe(false);

    // 小额欠税（低于 2,000 ₽ 门槛且无银行违约）不触发债奴违约计数
    const minorTaxOnly = stepSlaveAndDebtStatus({
      status: { ...DEFAULT_SLAVE_STATUS, debtDefaultMonths: 11 },
      classId: 'commoner',
      age: 30,
      year: 1890,
      month: 4,
      cash: 0,
      bankAccounts: buildDefaultAccounts(0, 0),
      hasOwnedProperties: false,
      capitalizedInterest: 0,
      taxArrears: 120,
    });
    expect(minorTaxOnly.enslaved).toBe(false);
    expect(minorTaxOnly.status.debtDefaultMonths).toBe(0);

    // 停业俄资银行中的死账存款不计入遗产税基
    const accountsWithClosed = buildDefaultAccounts(0, 0);
    accountsWithClosed.russia_invest = {
      ...accountsWithClosed.russia_invest,
      opened: true,
      deposit: 1_000_000,
      closed: true,
    };
    const closedEstate = settleEstateSuccession({
      cash: 20_000,
      accounts: accountsWithClosed,
      otherAdultChildrenCount: 0,
      year: 1920,
      month: 3,
    });
    expect(closedEstate.stampDuty).toBe(0);
    expect(closedEstate.cashLeft).toBe(20_000);
  });

  it('40 年模拟：无业贵族坐吃山空、普通工人稳健储蓄且股市不再出现 +77%/年暴涨', () => {
    // 1. 无业贵族 10 年（120 个月）若不经营产业，存款利息无法覆盖 22,000 ₽/月体面生活费
    let nobleCash = 500_000;
    let nobleAccounts = buildDefaultAccounts(2_000_000, 0);
    let nobleTax = EMPTY_TAX_STATE;
    let nobleMarket = loadMarket();
    const nobleFam = makeFamily('noble', '贵族');
    for (let i = 0; i < 120; i++) {
      const y = 1870 + Math.floor(i / 12);
      const m = (i % 12) + 1;
      const nextY = m === 12 ? y + 1 : y;
      const nextM = m === 12 ? 1 : m + 1;
      const r = advanceMonth(
        baseMonthInput({
          year: y,
          month: m,
          nextYear: nextY,
          nextMonth: nextM,
          birthRegisteredYear: 1850,
          currentAge: 8 + y - 1850,
          coins: nobleCash,
          family: nobleFam,
          bankAccounts: nobleAccounts,
          market: nobleMarket,
          taxState: nobleTax,
        }),
        QUIET,
      );
      nobleCash = Math.max(0, nobleCash + r.netChange + r.familyCash);
      nobleAccounts = r.bankAccounts;
      nobleTax = r.taxState ?? nobleTax;
      nobleMarket = r.market;
    }
    expect(nobleCash).toBeLessThan(100_000);

    // 2. 平民纺织工人 40 年（480 个月）工作储蓄，合理积累而非几个月暴富
    const textileJob = JOB_POSITIONS.find((j) => j.id === 'j12')!;
    const workerRoom = HOUSING_MARKET_PROPERTIES.find((p) => p.id === 'prop_worker_room')!;
    let workerCash = 300;
    let workerAccounts = buildDefaultAccounts(0, 0);
    let workerTax = EMPTY_TAX_STATE;
    let workerMarket = loadMarket();
    const workerFam = makeFamily('commoner', '平民');
    let firstYearCash = 0;
    for (let i = 0; i < 480; i++) {
      const y = 1870 + Math.floor(i / 12);
      const m = (i % 12) + 1;
      const nextY = m === 12 ? y + 1 : y;
      const nextM = m === 12 ? 1 : m + 1;
      const r = advanceMonth(
        baseMonthInput({
          year: y,
          month: m,
          nextYear: nextY,
          nextMonth: nextM,
          birthRegisteredYear: 1860,
          currentAge: 8 + y - 1860,
          coins: workerCash,
          family: workerFam,
          bankAccounts: workerAccounts,
          market: workerMarket,
          rental: { monthlyRent: workerRoom.rentPerMonth, comfortBonus: workerRoom.comfortBonus },
          job: textileJob,
          jobMonthsWorked: i,
          taxState: workerTax,
        }),
        QUIET,
      );
      workerCash = Math.max(0, workerCash + r.netChange + r.familyCash);
      workerAccounts = r.bankAccounts;
      workerTax = r.taxState ?? workerTax;
      workerMarket = r.market;
      if (i === 11) {
        firstYearCash = workerCash;
      }
    }
    // 首年净储蓄不足以直接买下 8,500 ₽ 公寓（杜绝 1 个月买房），40 年稳健累积数十万级积蓄
    expect(firstYearCash).toBeLessThan(workerRoom.price);
    expect(workerCash).toBeGreaterThan(workerRoom.price * 5);
    expect(workerCash).toBeLessThan(1_000_000);

    // 3. 股市 10 年（2,400 交易日）平均价格保持在合理倍数区间（不再出现 300 倍暴涨）
    const rng = seededRng(2026);
    let marketState = loadMarket();
    const initialAvg = INITIAL_STOCKS.reduce((s, st) => s + st.price, 0) / INITIAL_STOCKS.length;
    for (let y = 1870; y < 1880; y++) {
      marketState = advanceMarket(marketState, 240, rng, y);
    }
    const finalAvg = marketState.stocks.reduce((s, st) => s + st.price, 0) / marketState.stocks.length;
    expect(finalAvg).toBeGreaterThan(initialAvg * 0.4);
    expect(finalAvg).toBeLessThan(initialAvg * 4);
  });

  it('旧模块数值已与帝国物价指数对齐且投机赌博事件不再构成正向套利', () => {
    for (const id of ['gamble', 'mine_invest', 'partner_shop']) {
      const ev = SIM_EVENTS.find((item) => item.id === id)!;
      const opt = ev.options[1];
      const p = opt.chance ?? 0.5;
      const evCoins = p * (opt.success?.coins ?? 0) + (1 - p) * (opt.failure?.coins ?? 0);
      expect(evCoins).toBeLessThanOrEqual(0);
    }

    const mine1870 = scaleSimOption(SIM_EVENTS.find((e) => e.id === 'mine_invest')!.options[1], 1870, 1);
    const mine1917 = scaleSimOption(SIM_EVENTS.find((e) => e.id === 'mine_invest')!.options[1], 1917, 11);
    expect(mine1917.requires!).toBeGreaterThan(mine1870.requires! * 2);
    expect(resolveOption(SIM_EVENTS.find((e) => e.id === 'overtime')!.options[1], () => 0, 1917, 11).coins).toBeGreaterThan(
      resolveOption(SIM_EVENTS.find((e) => e.id === 'overtime')!.options[1], () => 0, 1870, 1).coins * 2,
    );

    expect(bribePerMonthAt(1917, 11)).toBeGreaterThan(bribePerMonthAt(1870, 1) * 2);
    expect(caseCost(true, 1917, 11)).toBeGreaterThan(caseCost(true, 1870, 1) * 2);
    expect(hospitalCostAt(HOSPITALS[0].treatments[1].baseCost, 1, 1917, 11)).toBeGreaterThan(
      hospitalCostAt(HOSPITALS[0].treatments[1].baseCost, 1, 1870, 1) * 2,
    );
    expect(leisureCostAt(THEATER_COST, 1917, 11)).toBeGreaterThan(leisureCostAt(THEATER_COST, 1870, 1) * 2);
    expect(BULLFIGHT_PRIZE).toBeLessThan(JOB_POSITIONS.find((j) => j.id === 'j18')!.dailySalary * 22);

    const alms = RELIEFS.find((r) => r.id === 'alms')!;
    expect(applyRelief(alms, 50, 1917, 11).coins).toBeGreaterThan(applyRelief(alms, 50, 1870, 1).coins * 2);
    expect(applyRelief(alms, 50, 1870, 1).coins).toBeLessThan(reliefWealthLimitAt(1870, 1));
  });
});
