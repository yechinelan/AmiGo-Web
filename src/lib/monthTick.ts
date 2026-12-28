// 每月结算（纯函数）：输入本月开始时的状态快照，返回下个月的新状态与需要执行的副作用清单。
// 不读写 localStorage、不调用 React setter：App 负责采集输入（含从存档读出的房产、租住、岗位、股市等）并执行结果。
// 所有随机数都来自参数 rng，且调用顺序固定，测试时传入固定序列即可复现。
//
// 结算顺序：房租与租住 → 月薪与童工 → 俸禄或零花 → 银行利息 → 股市 → 疾病与健康（含寿终）
// → 家族（生育、情人、家人生老病死、好感衰减、逼宫、礼物喜好、分家、监护）→ 声望 → 阶层升降 → 推演事件 → 拍卖会 → 人生日志

import i18n from '../i18n';
import { classById, classLabel, childJobText, checkPromotion, checkDemotion, CHILD_LABOR_MAX_AGE, ChildJob } from './lineage';
import { FULL_SENIORITY_MONTHS, monthlySalary, nextHealth, effectiveComfort } from './monthly';
import { familyAllowance } from './allowance';
import { DEPENDENT_CHILD_MAX_AGE, settleLivingCost } from './livingCost';
import { BankAccounts, settleMonthlyInterest, currentRateEvent, RateEvent, totalsOf, liquidateRussianBanks } from './bank';
import { advanceMarket, MarketState, TRADING_DAYS_PER_MONTH } from './stockMarket';
import { ActiveDisease, progressDisease, diseaseInfo, diseaseById, diseaseLabel, immunityAfterRecovery } from './disease';
import {
  FamilyState,
  tryHaveChild,
  tryIllegitimateChild,
  monthlyFamilyLife,
  buildFamilyMembers,
  monthlyFamilyDrift,
  checkCoup,
  getOrigin,
  getHeirlooms,
  getCurios,
  getConsignedHeirloomIds,
  addHeirloom,
  promoteFamily,
  demoteFamily,
  abolishNobility,
  emancipateFamily,
  enslaveFamily,
  ageAt,
  childLifespan,
  INTIMACY_MULTIPLIER,
  LOVER_UPKEEP,
  SPLIT_CASH_SHARE,
} from './family';
import { salaryMultiplier, depositInterestMultiplier, diseaseTraitMultiplier, decayReduction } from './traits';
import { REP, HIGH_SALARY, clampReputation } from './reputation';
import { driftGiftTastes, giftTasteLabel, CHILD_AGE as GIFT_CHILD_AGE } from './gifts';
import { Guardianship, heldCashValue, heldPropertiesValue, monthlyGuardianship, ORPHANAGE_NAME, propertiesNetValue } from './guardianship';
import { mergeInheritedProperties, RENTAL_VACANCY_CHANCE, RENTAL_VACANCY_CHANCE_EVENT } from './housing';
import { relationLabel } from './kinship';
import { chronicleLocalized, guardianNameLabel } from './familyDisplay';
import { familyNetWorth } from './familyRank';
import { monthlyKinJobs, kinIncomeTotal } from './kinJobs';
import { Auction, AUCTION_CHANCE, generateAuction, isInvited, heirloomsValue, curiosValue, heirloomById, heirloomReputationOf } from './heirlooms';
import { SimEventInstance, rollMonthlyEvent } from './simEvents';
import {
  HistoricalEventRecord,
  MilitaryServiceState,
  RENOUNCE_1920_MERIT_REP,
  WW1_MEDAL_HEIRLOOM_ID,
  WW1_SERVICE_HEALTH_LOSS,
  evaluateHistoricalTrigger,
  historicalEventAt,
  historicalEventText,
  historicalNewsText,
  serveMilitaryMonth,
} from './historicalEvents';
import { LifeLogI18n, LogCategory } from './lifeLog';
import type { Appearance } from './appearance';
import { CURRENCY } from '../data/seasons';
import { settleUpkeep, livesIn, REPOSSESS_AFTER_MONTHS } from './homeUpkeep';
import { settleGarage, VehicleId, LicenseId, Coachman } from './vehicles';
import {
  EMPTY_RETAINERS,
  ESTATE_SLAVE_RANCH_BONUS,
  ESTATE_SLAVE_UPKEEP_DISCOUNT,
  RetainerState,
  consumeSwornGuard,
  emancipateAndDisarm1920,
  settleRetainers,
} from './retainers';
import { EMPTY_TAX_STATE, TaxState, settleMonthlyTax } from './tax';
import { DEFAULT_SLAVE_STATUS, SlaveStatus, applySlaveWageCut, stepSlaveAndDebtStatus } from './slavery';
import { PrisonState, CriminalRecord, PRISON_HEALTH_LOSS, CRIMINAL_RECORD_YEARS, JAIL_REPUTATION, serveMonth, recordOnRelease, lowerFamilyAffinity, sentenceTo } from './prison';
import { settleStableMonth } from '../features/horse-racing/horseStable';
import type { StableState } from '../features/horse-racing/horseRaceTypes';
import { EducationState, MajorId, settleMonthlyEducation } from './education';
import { OwnedCompany, nationalizeCompanies1920, settleMonthlyCompanies } from './company';
import {
  EMPTY_FARM_META,
  FarmReformMeta,
  OwnedFarm,
  activeFarmLinkages,
  hasRoyalEstateProperty,
  ownedFarmLandPriceAt,
  reformFarms1920,
  settleMonthlyFarms,
} from './farm';
import { OrgState, SOCIETY_HIGHER_TUITION_DISCOUNT, settleMonthlyOrg } from './org';
import {
  BROKEN_SIGNET_HEIRLOOM_ID,
  EMPTY_ROYAL_REV_STATE,
  RoyalRevolutionState,
  rollRoyalRevolutionEvent,
  settleRoyalRevolution1920,
} from './royalRevolution';
import { jobMajorSalaryMultiplier } from './jobs';

/** 名下房产（只用到结算相关字段，其余字段原样保留） */
export interface OwnedProperty {
  propertyId?: string;
  isRentedOut?: boolean;
  rentPerMonth?: number;
  totalRentCollected?: number;
  isPrimaryResidence?: boolean;
  comfortBonus?: number;
  currentValue?: number;
  purchasePrice?: number;
  upkeepArrears?: number;
  upkeepArrearsMonths?: number;
  [key: string]: unknown;
}

export interface MonthInput {
  /** 推进前的游戏年月 */
  year: number;
  month: number;
  /** 推进后的游戏年月（由调用方算好，并已检查过赛季截止年份） */
  nextYear: number;
  nextMonth: number;
  isRegistered: boolean;
  birthRegisteredYear: number;
  /** 推进前的年龄（家人视图、零花按当前年龄计算） */
  currentAge: number;
  playerName: string;
  gender: string | null;
  playerOccupation: string;
  playerTraits: string[];
  appearance: Appearance | null;
  /** 测试兑换码：健康保持 100、不会寿终 */
  godMode: boolean;
  playerLifespan: number | null;
  coins: number;
  health: number;
  reputation: number;
  family: FamilyState;
  disease: ActiveDisease | null;
  antibodies: string[];
  guardianship: Guardianship | null;
  /** 当前是否有拍卖会（有且本月不开新的则结束） */
  hasAuction: boolean;
  /** 还没处理的推演事件 */
  pendingSimEventIds: string[];
  /** 各推演事件最近一次出现的时间（冷却用） */
  simRecent: Record<string, number>;
  bankAccounts: BankAccounts;
  market: MarketState;
  properties: OwnedProperty[] | null;
  rental: { monthlyRent?: number; comfortBonus?: number } | null;
  /** 家族马匹、车辆、马场与车夫，当家人持有的执照（第 67.4 题） */
  vehicles: VehicleId[];
  licenses: LicenseId[];
  coachman: Coachman | null;
  /** 正在服刑（第 67.7 题） */
  prison: PrisonState | null;
  /** 已历经的历史大事件记录 */
  historicalRecords?: HistoricalEventRecord[];
  /** 正在前线服役的兵役状态 */
  militaryService?: MilitaryServiceState | null;
  job: { dailySalary?: number | null; healthCost?: number; slaveAllowed?: boolean; preferredMajor?: MajorId } | null;
  /** 累计在职月数，用于 5 年工龄薪酬递增（缺省按满工龄 60 个月） */
  jobMonthsWorked?: number;
  childJob: ChildJob | null;
  /** 家族马厩状态（缺省时跳过马厩月度结算） */
  horseStable?: StableState;
  /** 府邸家奴、自由仆从、庄园奴工、私兵与死士状态 */
  retainers?: RetainerState;
  /** 帝国年度税务账户状态 */
  taxState?: TaxState;
  /** 自身奴籍与债务违约状态 */
  slaveStatus?: SlaveStatus;
  /** 教育与学识状态（缺省时跳过学业月结，保持既有确定性测试零额外消耗） */
  education?: EducationState;
  /** 家族名下企业列表（缺省或为空时跳过企业月结） */
  companies?: OwnedCompany[];
  /** 家族名下农场列表（缺省或为空时跳过农场月结） */
  farms?: OwnedFarm[];
  /** 农场 1920 土地改革与国营农场管理委员档案 */
  farmMeta?: FarmReformMeta;
  /** 当前个人所属社团/政党状态 */
  orgState?: OrgState;
  /** 皇族与贵族五幕革命剧本进度（缺省时跳过定向剧本事件抽取，保持既有测试零扰动） */
  royalRevState?: RoyalRevolutionState;
}

/** 人生日志条目；when 缺省时按存档中的当前游戏年月记录 */
export type LogEntry = [category: LogCategory, title: string, desc: string, when?: { year: number; month: number; age?: number }, i18n?: LifeLogI18n];

export interface MonthResult {
  ageNextMonth: number;
  /** 本月提示（拼接进提示条） */
  notes: string[];
  /** 依次执行：先 Math.max(0, coins + netChange)，再 Math.max(0, … + familyCash)，两次各自截断为 0 */
  netChange: number;
  familyCash: number;
  repDelta: number;
  health: number;
  disease: ActiveDisease | null;
  /** 本月痊愈并获得的抗体 */
  newAntibody: string | null;
  /** 家族状态没有变化时与输入为同一对象 */
  family: FamilyState;
  /** undefined 表示不更新监护状态 */
  guardianship: Guardianship | null | undefined;
  pendingCoup: string | null;
  /** 服刑状态：刑满为 null；undefined 表示不在狱中 */
  prison: PrisonState | null | undefined;
  /** 本月出狱时留下的前科 */
  criminalRecord: CriminalRecord | null;
  /** 车夫辞工或逃跑时为 null；undefined 表示不变 */
  coachman: Coachman | null | undefined;
  /** 有房租入账、欠费变化或房产被收回时需要写回的房产列表 */
  properties: OwnedProperty[] | null;
  /** 童工因年满 16 岁或阶层不再允许而结束 */
  childJobEnded: boolean;
  /** 因沦为债奴须清空不适用于奴籍的正式岗位 */
  jobCleared?: boolean;
  /** 月薪与童工收入合计（大于 0 时累计打工统计） */
  salary: number;
  bankAccounts: BankAccounts;
  market: MarketState;
  /** 新出现的推演事件；没有时给出「本月无事发生」文案（未登记时两者都为 null） */
  simEvent: SimEventInstance | null;
  simQuiet: string | null;
  /** 本月自动归档的历史大事件记录（仅新闻、未成年/狱中闻讯、或 1920 政权更迭） */
  historicalRecord: HistoricalEventRecord | null;
  /** 兵役月度进度：退伍为 null，未服役为 undefined */
  militaryService: MilitaryServiceState | null | undefined;
  /** 1920.02 阿苏建立初期变革摘要 */
  sovietReform: {
    demotedFromClassId: string | null;
    liquidatedDeposit: number;
    liquidatedLoan: number;
    freedSlaves: number;
    disarmedTroops: number;
    dispersedGuards: number;
    selfEmancipated: boolean;
    nationalizedCompanies: number;
    nationalizationCompensation: number;
    /** 1920.02 土地改革涉及缩编或国有化的农场数与赎买补偿（仅有名下受影响农场时写入） */
    reformedFarms?: number;
    farmReformCompensation?: number;
    /** 昔日弃爵投义家族在 1920.02 获新政权认可并免予旧贵族清算 */
    renouncedHonored?: boolean;
  } | null;
  /** open：开办拍卖会（传家宝不足时由普通古玩补足）；close：上个月的拍卖会结束；none：不变 */
  auction: { action: 'open'; next: Auction; invited: boolean } | { action: 'close' } | { action: 'none' };
  /** 本月刚进入的历史大事件（利率上浮） */
  enteredEvent: RateEvent | null;
  died: boolean;
  logs: LogEntry[];
  achievements: string[];
  /** 结算后的马厩状态（仅当输入包含 horseStable 时返回） */
  horseStable?: StableState;
  /** 结算后的府邸奴仆与私装状态 */
  retainers?: RetainerState;
  /** 结算后的税务状态 */
  taxState?: TaxState;
  /** 结算后的奴籍与违约状态 */
  slaveStatus?: SlaveStatus;
  /** 结算后的教育学识状态（仅当输入包含 education 时返回） */
  education?: EducationState;
  /** 结算后的名下企业列表（仅当输入包含 companies 时返回） */
  companies?: OwnedCompany[];
  /** 结算后的名下农场列表（仅当输入包含 farms 时返回） */
  farms?: OwnedFarm[];
  /** 结算后的农场土改档案（仅当输入包含 farmMeta 或触发 1920 土改委任时返回） */
  farmMeta?: FarmReformMeta;
  /** 结算后的社团政党状态（仅当输入包含 orgState 时返回） */
  orgState?: OrgState;
  /** 结算后的皇族与贵族革命剧本进度 */
  royalRevState?: RoyalRevolutionState;
  /** 本月因参与地下结社被宪兵查获入狱的详情 */
  orgArrested?: { crime: string; months: number } | null;
}

export const advanceMonth = (input: MonthInput, rng: () => number = Math.random): MonthResult => {
  const {
    year: gameYear,
    month: gameMonth,
    nextYear: nextY,
    nextMonth: nextM,
    isRegistered,
    birthRegisteredYear,
    currentAge,
    playerName,
    gender,
    playerOccupation,
    playerTraits,
    appearance,
    godMode,
    playerLifespan,
    coins,
    health,
    reputation,
    family,
    disease,
    antibodies,
    guardianship,
  } = input;
  const familyClass = classById(getOrigin(family).classId);
  const logs: LogEntry[] = [];
  const achievements: string[] = [];
  const addLifeLog = (...entry: LogEntry) => logs.push(entry);

  const ageNextMonth = isRegistered ? Math.max(0, 8 + nextY - birthRegisteredYear) : 8;
  const notes: string[] = [];
  let repDelta = 0;

  // 预检当月历史节点（1920.02 帝国覆亡时同步执行废爵、强制解放奴工、私兵缴械与俄资清算）
  const existingHistoricalIds = new Set((input.historicalRecords ?? []).map((r) => r.eventId));
  const scheduledHistorical = isRegistered ? historicalEventAt(nextY, nextM) : undefined;
  const shouldFireHistorical = Boolean(
    scheduledHistorical &&
      !existingHistoricalIds.has(scheduledHistorical.id) &&
      !input.pendingSimEventIds.includes(scheduledHistorical.id),
  );
  const isEmpireFallMonth = Boolean(shouldFireHistorical && scheduledHistorical?.id === 'empire_fall_1920');

  let activeRetainers: RetainerState = input.retainers ? { ...input.retainers } : { ...EMPTY_RETAINERS };
  let sovietDisarm = { freedSlaves: 0, disarmedTroops: 0, dispersedGuards: 0 };
  let activeCompanies: OwnedCompany[] | undefined = input.companies ? input.companies.map((c) => ({ ...c })) : undefined;
  let sovietCompanies = { nationalizedCount: 0, compensation: 0 };
  let activeFarms: OwnedFarm[] | undefined = input.farms
    ? input.farms.map((f) => ({
        ...f,
        plots: f.plots.map((p) => ({ ...p })),
        granary: f.granary.map((l) => ({ ...l })),
        facilities: { ...f.facilities },
      }))
    : undefined;
  let activeFarmMeta: FarmReformMeta | undefined = input.farmMeta ? { ...input.farmMeta } : undefined;
  let sovietFarms = { reformedCount: 0, compensation: 0 };
  if (isEmpireFallMonth) {
    const cleared = emancipateAndDisarm1920(activeRetainers);
    activeRetainers = cleared.state;
    sovietDisarm = {
      freedSlaves: cleared.freedSlaves,
      disarmedTroops: cleared.disarmedTroops,
      dispersedGuards: cleared.dispersedGuards,
    };
    if (activeCompanies && activeCompanies.length > 0) {
      const nat = nationalizeCompanies1920(activeCompanies);
      activeCompanies = nat.companies;
      sovietCompanies = { nationalizedCount: nat.nationalizedCount, compensation: nat.compensation };
      if (nat.nationalizedCount > 0) {
        notes.push(
          i18n.t('company:notes.nationalized1920', {
            count: nat.nationalizedCount,
            comp: nat.compensation.toLocaleString(),
          }),
        );
        addLifeLog(
          '财富',
          '企业国有化清算',
          `1920 年 2 月政权更迭，名下 ${nat.nationalizedCount} 家大型工商企业收归国有，获发赎买补偿 ${nat.compensation.toLocaleString()} ${CURRENCY.symbol}。`,
          { year: nextY, month: nextM, age: ageNextMonth },
          {
            key: 'companyNationalized1920',
            params: {
              count: nat.nationalizedCount,
              comp: nat.compensation.toLocaleString(),
              symbol: CURRENCY.symbol,
            },
          },
        );
      }
    }
    if (activeFarms && activeFarms.length > 0) {
      const farmRef = reformFarms1920(
        activeFarms,
        activeFarmMeta ?? { ...EMPTY_FARM_META },
        nextY,
        nextM,
        input.orgState?.orgId === 'bolshevik',
      );
      activeFarms = farmRef.farms;
      activeFarmMeta = farmRef.meta;
      sovietFarms = { reformedCount: farmRef.reformedCount, compensation: farmRef.compensation };
      if (farmRef.reformedCount > 0) {
        notes.push(
          i18n.t('farm:notes.landReform1920', {
            count: farmRef.reformedCount,
            comp: farmRef.compensation.toLocaleString(),
          }),
        );
        addLifeLog(
          '财富',
          '1920 土地改革清算',
          `政权更迭后执行土地改革，${farmRef.reformedCount} 处田庄或农庄经缩编或收归国营，获发赎买补偿 ${farmRef.compensation.toLocaleString()} ${CURRENCY.symbol}。`,
          { year: nextY, month: nextM, age: ageNextMonth },
          {
            key: 'farmLandReform1920',
            params: {
              count: farmRef.reformedCount,
              comp: farmRef.compensation.toLocaleString(),
              symbol: CURRENCY.symbol,
            },
          },
        );
      }
      if (farmRef.committeeAppointed) {
        notes.push(i18n.t('farm:notes.committeeAppointed'));
        addLifeLog(
          '大事',
          '受任国营农场管理委员',
          '因在政权更迭前加入布尔什维克阿米诺斯支部，留任国营农场管理委员并按月领取津贴。',
          { year: nextY, month: nextM, age: ageNextMonth },
          { key: 'farmCommitteeAppointed' },
        );
      }
    }
  }

  // 1. 名下出租房产租金收益（含平时 8% / 动乱 25% 空置率）、自住舒适度与居家开销
  let propertyRentIncome = 0;
  let vacantCount = 0;
  let comfortBonusTotal = 0;
  let primaryComfort = 0;
  let props: OwnedProperty[] | null = null;
  let propsUpdated = false;
  const vacancyChance = currentRateEvent(nextY) ? RENTAL_VACANCY_CHANCE_EVENT : RENTAL_VACANCY_CHANCE;
  if (input.properties) {
    props = input.properties.map((p) => ({ ...p }));
    props.forEach((p) => {
      if (p.isRentedOut && (p.rentPerMonth ?? 0) > 0) {
        if (rng() < vacancyChance) {
          vacantCount += 1;
        } else {
          propertyRentIncome += p.rentPerMonth!;
          p.totalRentCollected = (p.totalRentCollected || 0) + p.rentPerMonth!;
          propsUpdated = true;
        }
      }
      if (livesIn(p)) {
        primaryComfort += p.comfortBonus || 5;
      }
    });
    comfortBonusTotal += primaryComfort;
  }

  // 2. 租住支出
  let rentExpense = 0;
  if (input.rental && input.rental.monthlyRent) {
    rentExpense = input.rental.monthlyRent;
    comfortBonusTotal += input.rental.comfortBonus || 2;
  }
  if (propertyRentIncome > 0) {
    notes.push(i18n.t('game:monthNotes.rentIncome', { amount: propertyRentIncome.toLocaleString() }));
  }
  if (vacantCount > 0) {
    notes.push(i18n.t('game:monthNotes.rentVacant', { count: vacantCount }));
  }
  if (rentExpense > 0) {
    notes.push(i18n.t('game:monthNotes.rentExpense', { amount: rentExpense.toLocaleString() }));
  }

  // 3. 在职月薪（满工龄日薪 × 22 × 5 年工龄梯度 × 滞后通胀系数）；高危岗位额外损耗健康
  // 狱中与服役期间无法工作领薪；奴籍角色打工收入的 65% 被主人抽成
  const inPrison = isRegistered && !!input.prison;
  const inMilitaryService = isRegistered && !inPrison && !!input.militaryService;
  const job = inPrison || inMilitaryService ? null : input.job;
  const rawFormalSalary =
    isRegistered && !inPrison && !inMilitaryService
      ? Math.round(
          monthlySalary(job?.dailySalary, ageNextMonth, input.jobMonthsWorked ?? FULL_SENIORITY_MONTHS, nextY, nextM) *
            salaryMultiplier(playerTraits) *
            jobMajorSalaryMultiplier(job, input.education),
        )
      : 0;
  let salary = rawFormalSalary;
  const jobHealthDamage = rawFormalSalary > 0 && job?.healthCost ? job.healthCost : 0;

  // 3b. 童工（奴隶、乞丐、平民家庭 8–15 岁）；年满 16 岁自动结束
  let childLaborDamage = 0;
  let childJobEnded = false;
  const childJob = isRegistered && !inPrison && !inMilitaryService ? input.childJob : null;
  if (childJob) {
    if (ageNextMonth > CHILD_LABOR_MAX_AGE || !familyClass.childLabor) {
      childJobEnded = true;
      notes.push(i18n.t('game:monthNotes.childJobEnded', { job: childJobText(childJob).title }));
      addLifeLog('事业', `结束童工生涯`, `不再做「${childJob.title}」，可以正式求职了。`, { year: nextY, month: nextM, age: ageNextMonth }, { key: 'childJobEnded', params: { childJobId: childJob.id, job: childJob.title } });
    } else {
      salary += childJob.salary;
      childLaborDamage = childJob.healthCost;
      notes.push(i18n.t('game:monthNotes.childSalary', { amount: childJob.salary.toLocaleString() }));
    }
  }
  if (familyClass.id === 'slave' && salary > 0) {
    const cut = applySlaveWageCut(salary);
    salary = cut.netWage;
    if (cut.masterCut > 0) {
      notes.push(i18n.t('game:monthNotes.slaveMasterCut', { amount: cut.masterCut.toLocaleString() }));
    }
  }
  if (salary > 0) {
    notes.push(i18n.t('game:monthNotes.salary', { amount: salary.toLocaleString() }));
  }

  // 3c. 父母零花（仅待业月份发放，取消无条件基本俸禄）
  let baseIncome = 0;
  if (inPrison) {
    notes.unshift(i18n.t('game:monthNotes.prisonNoAllowance'));
  } else if (isRegistered && salary === 0) {
    const allowance = familyAllowance(family, { playerName, playerGender: gender, playerAge: currentAge, playerOccupation, gameYear, gameMonth }, ageNextMonth, familyClass.id);
    baseIncome = allowance.total;
    notes.unshift(allowance.total > 0 ? i18n.t('game:monthNotes.allowance', { amount: allowance.total.toLocaleString() }) : i18n.t('game:monthNotes.noAllowance'));
  }

  // 3d. 阶层生活费与家庭抚养费（狱中、服役与奴籍由收容/军营/主人供口粮，未成年且有在世父母由父母承担）
  const farmLinkages = activeFarms && activeFarms.length > 0 ? activeFarmLinkages(activeFarms) : null;
  let livingPaid = 0;
  let livingHealthDamage = 0;
  const preMembers =
    isRegistered && ((!inPrison && !inMilitaryService) || input.education || (activeCompanies && activeCompanies.length > 0) || (activeFarms && activeFarms.length > 0))
      ? buildFamilyMembers(family, {
          playerName,
          playerGender: gender,
          playerAge: currentAge,
          playerOccupation,
          gameYear,
          gameMonth,
        })
      : [];
  const hasLivingParent = preMembers.some((m) => m.kin === 'parent' && !m.isPlayer && m.status !== '已故');
  if (isRegistered && !inPrison && !inMilitaryService) {
    const spouseMember = preMembers.find((m) => m.id === 'spouse' && m.status !== '已故');
    const minorChildrenCount = family.children.filter((c) => {
      const cAge = ageAt(c.birthYear, c.birthMonth, nextY, nextM);
      return cAge >= 0 && cAge < DEPENDENT_CHILD_MAX_AGE && cAge < childLifespan(c);
    }).length;
    const livingCash = coins + baseIncome + propertyRentIncome - rentExpense + salary;
    const living = settleLivingCost(
      {
        classId: familyClass.id,
        age: ageNextMonth,
        year: nextY,
        month: nextM,
        hasLivingParent,
        hasSpouse: Boolean(spouseMember),
        spouseEmployed: Boolean(spouseMember && (spouseMember.income ?? 0) > 0),
        minorChildrenCount,
        domesticSlaves: activeRetainers.domesticSlaves,
        hiredServants: activeRetainers.hiredServants,
        farmGrainDiscountRate: farmLinkages?.grainLivingDiscountRate ?? 0,
        enrolledHigher: input.education?.enrollment?.stage === 'higher',
      },
      livingCash,
    );
    livingPaid = living.paid;
    repDelta += living.repPenalty;
    livingHealthDamage = living.healthDamage;
    if (living.paid > 0) {
      notes.push(i18n.t('game:monthNotes.livingCost', { amount: living.paid.toLocaleString() }));
    }
    if (living.downgraded) {
      notes.push(i18n.t('game:monthNotes.livingDowngraded'));
    }
  }

  // 3e. 居家开销：付不起的部分记为欠费，拖欠超过半年收回房产；庄园奴工可减免豪华庄园维护费
  let upkeepPaid = 0;
  if (props) {
    const estateDiscount = activeRetainers.estateSlaves * ESTATE_SLAVE_UPKEEP_DISCOUNT;
    const upkeep = settleUpkeep(
      props,
      coins + baseIncome + propertyRentIncome - rentExpense + salary - livingPaid,
      nextY,
      estateDiscount,
    );
    upkeepPaid = upkeep.paid;
    props = upkeep.properties;
    if (upkeep.changed) {
      propsUpdated = true;
    }
    if (upkeep.paid > 0) {
      notes.push(i18n.t('game:monthNotes.upkeepPaid', { amount: upkeep.paid.toLocaleString() }));
    }
    if (upkeep.newArrears > 0) {
      notes.push(i18n.t('game:monthNotes.upkeepArrears', { added: upkeep.newArrears.toLocaleString(), total: upkeep.totalArrears.toLocaleString() }));
    }
    if (upkeep.homeUnpaid) {
      comfortBonusTotal -= primaryComfort;
      notes.push(i18n.t('game:monthNotes.upkeepCold'));
    }
    upkeep.repossessed.forEach((p) => {
      const propId = typeof p.propertyId === 'string' ? p.propertyId : '';
      const rawTitle = typeof p.title === 'string' ? p.title : i18n.t('game:monthNotes.defaultProperty');
      const localizedTitle = propId
        ? (i18n.t(`housing:properties.${propId}.title` as never, { defaultValue: rawTitle }) as unknown as string)
        : rawTitle;
      notes.push(i18n.t('game:monthNotes.repossessed', { title: localizedTitle, months: REPOSSESS_AFTER_MONTHS }));
      addLifeLog(
        '财富',
        `房产「${rawTitle}」被收回`,
        `拖欠居家开销超过 ${REPOSSESS_AFTER_MONTHS} 个月（共 ${(p.upkeepArrears || 0).toLocaleString()} ${CURRENCY.symbol}），房产被收回抵债。`,
        { year: nextY, month: nextM, age: ageNextMonth },
        { key: 'propertyRepossessed', params: { ...(propId ? { propertyId: propId } : {}), title: rawTitle, months: REPOSSESS_AFTER_MONTHS, arrears: (p.upkeepArrears || 0).toLocaleString(), symbol: CURRENCY.symbol } },
      );
    });
  }

  // 3f. 车马与马场：马场分红受庄园奴工加成，奴隶逃跑率受私兵威慑减半，1920.02 无偿解放奴隶车夫
  const hadSlaveCoachman = input.coachman?.kind === 'slave';
  const vehicle = settleGarage(
    {
      vehicles: input.vehicles,
      licenses: input.licenses,
      coachman: input.coachman,
      cash: coins + baseIncome + propertyRentIncome - rentExpense + salary - livingPaid - upkeepPaid,
      year: nextY,
      month: nextM,
      estateSlaveRanchBonus: activeRetainers.estateSlaves * ESTATE_SLAVE_RANCH_BONUS,
      privateTroops: activeRetainers.privateTroops,
    },
    rng,
  );
  if (isEmpireFallMonth && hadSlaveCoachman && vehicle.coachman === null) {
    sovietDisarm.freedSlaves += 1;
  }
  notes.push(...vehicle.notes);
  vehicle.logs.forEach(([title, desc, logI18n]) => addLifeLog('财富', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n));
  const garageNet = vehicle.ranchIncome - vehicle.paid;

  // 3g. 府邸奴仆与私装结算（仅当持有至少 1 名奴仆/仆从/私兵/死士时执行，保持空状态零额外随机数消耗）
  let retainerPaid = 0;
  let retainerLooted = 0;
  let retainerHealthDamage = 0;
  const hasAnyRetainer =
    activeRetainers.domesticSlaves +
      activeRetainers.hiredServants +
      activeRetainers.estateSlaves +
      activeRetainers.privateTroops +
      activeRetainers.swornGuards >
    0;
  if (isRegistered && hasAnyRetainer) {
    const retainerCash = Math.max(0, coins + baseIncome + propertyRentIncome - rentExpense + salary - livingPaid - upkeepPaid + garageNet);
    const retainerRes = settleRetainers(
      { retainers: activeRetainers, cash: retainerCash, year: nextY, month: nextM },
      rng,
    );
    activeRetainers = retainerRes.state;
    retainerPaid = retainerRes.paid;
    retainerLooted = retainerRes.lootedCash;
    repDelta += retainerRes.repDelta;
    retainerHealthDamage = retainerRes.healthDamage;
    notes.push(...retainerRes.notes);
    retainerRes.logs.forEach(([title, desc, logI18n]) =>
      addLifeLog('财富', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n),
    );
  }

  // 3h. 赛马马厩月度结算
  let stablePaid = 0;
  let nextHorseStable: StableState | undefined;
  if (input.horseStable) {
    const stableCash =
      coins + baseIncome + propertyRentIncome - rentExpense + salary - livingPaid - upkeepPaid + garageNet - retainerPaid - retainerLooted;
    const stableResult = settleStableMonth({
      state: input.horseStable,
      isRegistered,
      hasRanch: input.vehicles.includes('ranch'),
      cash: Math.max(0, stableCash),
      nextYear: nextY,
      nextMonth: nextM,
      alfalfaDiscountRate: farmLinkages?.alfalfaForageDiscountRate ?? 0,
    });
    stablePaid = stableResult.paid;
    nextHorseStable = stableResult.state;
    notes.push(...stableResult.notes);
    stableResult.logs.forEach(([title, desc, logI18n]) =>
      addLifeLog('成长', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n),
    );
  }

  // 3i. 教育学府月度结算（在读扣学费、毕业授证与童工旁听生识字通道）
  let nextEducation: EducationState | undefined = input.education ? { ...input.education } : undefined;
  let tuitionPaid = 0;
  let eduHealthBonus = 0;
  if (isRegistered && nextEducation) {
    const eduCash = Math.max(
      0,
      coins +
        baseIncome +
        propertyRentIncome -
        rentExpense +
        salary -
        livingPaid -
        upkeepPaid +
        garageNet -
        retainerPaid -
        retainerLooted -
        stablePaid +
        sovietCompanies.compensation,
    );
    const eduRes = settleMonthlyEducation(
      {
        state: nextEducation,
        age: ageNextMonth,
        classId: familyClass.id,
        year: nextY,
        month: nextM,
        cash: eduCash,
        inPrison,
        inMilitaryService,
        hasLivingParent,
        hasChildJob: Boolean(childJob && !childJobEnded),
        higherTuitionDiscount: input.orgState?.orgId === 'society' ? SOCIETY_HIGHER_TUITION_DISCOUNT : 0,
      },
      rng,
    );
    nextEducation = eduRes.state;
    tuitionPaid = eduRes.tuitionPaid;
    eduHealthBonus = eduRes.healthBonus;
    notes.push(...eduRes.notes);
    eduRes.logs.forEach(([title, desc, logI18n]) =>
      addLifeLog('成长', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n),
    );
  }

  // 3j. 企业事务月度结算（经营分红、罢工停产、奴工骚动、管事好感与倒闭清算）
  let companyNetCash = sovietCompanies.compensation;
  let companyTaxableProfit = 0;
  let companyHealthDamage = 0;
  let activeManagerIds: string[] = [];
  if (isRegistered && activeCompanies && activeCompanies.length > 0) {
    const livingAdultKinIds = new Set(
      preMembers.filter((m) => !m.isPlayer && m.status !== '已故' && m.age >= 18).map((m) => m.id),
    );
    const companyRes = settleMonthlyCompanies(
      {
        companies: activeCompanies,
        year: nextY,
        month: nextM,
        privateTroops: activeRetainers.privateTroops,
        inChamber: input.orgState?.orgId === 'chamber',
        livingAdultKinIds,
        farmCottonSupply: farmLinkages?.cottonSupplyActive ?? false,
        farmWoolSupply: farmLinkages?.woolSupplyActive ?? false,
      },
      rng,
    );
    activeCompanies = companyRes.companies;
    companyNetCash += companyRes.netCashDelta;
    companyTaxableProfit = companyRes.taxableProfit;
    companyHealthDamage = companyRes.healthDamage;
    activeManagerIds = companyRes.activeManagerIds;
    notes.push(...companyRes.notes);
    companyRes.logs.forEach(([title, desc, logI18n]) =>
      addLifeLog('财富', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n),
    );
  }

  // 3j-2. 帝国农场经营月度结算（四季轮作、地力恢复、用工与设施维护、农事灾害、收获与 1920 管委津贴）
  let farmNetCash = sovietFarms.compensation;
  let farmTaxableProfit = 0;
  let farmPendingEvent: SimEventInstance | null = null;
  if (isRegistered && ((activeFarms && activeFarms.length > 0) || activeFarmMeta?.stateFarmCommittee)) {
    const eligibleFarmKin = preMembers.filter(
      (m) => !m.isPlayer && m.status !== '已故' && m.age >= 18 && !(m.income && m.income > 0),
    );
    const eligibleKinIds = new Set(eligibleFarmKin.map((m) => m.id));
    const techKinIds = new Set(
      eligibleFarmKin
        .filter((m) => /工程|建筑|学者|教师|教授|研究|工程师/.test(m.occupation ?? ''))
        .map((m) => m.id),
    );
    const hasTechBackground = Boolean(
      nextEducation?.completedMajors.includes('engineering') || input.orgState?.orgId === 'society',
    );
    const farmCash = Math.max(
      0,
      coins +
        baseIncome +
        propertyRentIncome -
        rentExpense +
        salary -
        livingPaid -
        upkeepPaid +
        garageNet -
        retainerPaid -
        retainerLooted -
        stablePaid -
        tuitionPaid +
        companyNetCash +
        sovietFarms.compensation,
    );
    const farmRes = settleMonthlyFarms(
      {
        farms: activeFarms ?? [],
        farmMeta: activeFarmMeta,
        year: nextY,
        month: nextM,
        cash: farmCash,
        playerEmployed: Boolean(job),
        playerHealth: health,
        inPrison,
        inMilitaryService,
        hasRoyalEstate: hasRoyalEstateProperty(props),
        estateSlaves: activeRetainers.estateSlaves,
        privateTroops: activeRetainers.privateTroops,
        hasTechBackground,
        eligibleKinIds,
        techKinIds,
        pendingSimEventIds: input.pendingSimEventIds,
      },
      rng,
    );
    if (activeFarms) {
      activeFarms = farmRes.farms;
    }
    farmNetCash += farmRes.netCashDelta;
    farmTaxableProfit = farmRes.taxableProfit;
    farmPendingEvent = farmRes.pendingEvent;
    for (const kinId of farmRes.activeKinIds) {
      if (!activeManagerIds.includes(kinId)) {
        activeManagerIds.push(kinId);
      }
    }
    notes.push(...farmRes.notes);
    farmRes.logs.forEach(([title, desc, logI18n]) =>
      addLifeLog('财富', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n),
    );
  }

  // 3k. 社团政党月度结算（会费、年度声望/学识、地下结社宪兵查捕与 1920.02 解散）
  let nextOrgState: OrgState | undefined = input.orgState ? { ...input.orgState } : undefined;
  let orgDuesPaid = 0;
  let orgArrested: { crime: string; months: number } | null = null;
  if (isRegistered && nextOrgState && nextOrgState.orgId) {
    const orgCash = Math.max(
      0,
      coins +
        baseIncome +
        propertyRentIncome -
        rentExpense +
        salary -
        livingPaid -
        upkeepPaid +
        garageNet -
        retainerPaid -
        retainerLooted -
        stablePaid -
        tuitionPaid +
        companyNetCash +
        farmNetCash,
    );
    const orgRes = settleMonthlyOrg(
      {
        state: nextOrgState,
        year: nextY,
        month: nextM,
        cash: orgCash,
        inPrison,
        isEmpireFallMonth,
        retainers: activeRetainers,
      },
      rng,
    );
    nextOrgState = orgRes.state;
    activeRetainers = orgRes.retainers;
    orgDuesPaid = orgRes.duesPaid;
    repDelta += orgRes.repDelta;
    if (orgRes.knowledgeGain > 0 && nextEducation) {
      nextEducation = { ...nextEducation, knowledge: Math.min(100, nextEducation.knowledge + orgRes.knowledgeGain) };
    }
    orgArrested = orgRes.arrested;
    notes.push(...orgRes.notes);
    orgRes.logs.forEach(([title, desc, logI18n]) =>
      addLifeLog('大事', title, desc, { year: nextY, month: nextM, age: ageNextMonth }, logI18n),
    );
  }

  // 4. 银行存贷款利息（1920.02 帝国覆亡时先清算俄资银行，再结算存余银行利息）
  const bankLiquidation = isEmpireFallMonth ? liquidateRussianBanks(input.bankAccounts, nextY, nextM) : null;
  const accountsForInterest = bankLiquidation ? bankLiquidation.accounts : input.bankAccounts;

  const cashBeforeInterest = Math.max(
    0,
    coins +
      baseIncome +
      propertyRentIncome -
      rentExpense +
      salary -
      livingPaid -
      upkeepPaid +
      garageNet -
      retainerPaid -
      retainerLooted -
      stablePaid -
      tuitionPaid +
      companyNetCash +
      farmNetCash -
      orgDuesPaid,
  );
  const interest = settleMonthlyInterest(accountsForInterest, cashBeforeInterest, nextY, nextM, rng, depositInterestMultiplier(playerTraits));
  if (interest.depositInterest > 0) {
    notes.push(i18n.t('game:monthNotes.depositInterest', { amount: interest.depositInterest.toLocaleString() }));
  }
  if (interest.loanInterest > 0) {
    notes.push(i18n.t('game:monthNotes.loanInterest', { amount: interest.loanInterest.toLocaleString() }));
  }
  if (interest.capitalized > 0) {
    notes.push(i18n.t('game:monthNotes.capitalized', { amount: interest.capitalized.toLocaleString(), symbol: CURRENCY.symbol }));
  }

  // 4b. 帝国年度税务结算（每月累计应税收入，每年 1 月计征人头税、所得税与多套房产税）
  let postTaxBankAccounts = interest.accounts;
  let taxCashPaid = 0;
  let nextTaxState: TaxState = input.taxState ? { ...input.taxState } : { ...EMPTY_TAX_STATE };
  if (isRegistered) {
    const farmTaxProps = (activeFarms ?? []).map((f) => ({
      currentValue: ownedFarmLandPriceAt(f, nextY, nextM),
      isPrimaryResidence: false,
    }));
    const taxRes = settleMonthlyTax({
      taxState: nextTaxState,
      monthlyTaxableIncome: salary + propertyRentIncome + vehicle.ranchIncome + companyTaxableProfit + farmTaxableProfit,
      classId: familyClass.id,
      age: ageNextMonth,
      year: nextY,
      month: nextM,
      cash: Math.max(0, cashBeforeInterest - interest.cashPaid),
      bankAccounts: postTaxBankAccounts,
      properties: [...(props ?? []), ...farmTaxProps],
    });
    nextTaxState = taxRes.state;
    postTaxBankAccounts = taxRes.bankAccounts;
    taxCashPaid = taxRes.cashPaid;
    repDelta += taxRes.repDelta;
    if (taxRes.bill) {
      const paidTotal = taxRes.bill.paidFromCash + taxRes.bill.paidFromDeposit;
      if (paidTotal > 0) {
        notes.push(i18n.t('game:monthNotes.taxPaid', { amount: paidTotal.toLocaleString() }));
      }
      if (nextTaxState.arrears > 0) {
        notes.push(i18n.t('game:monthNotes.taxArrears', { amount: nextTaxState.arrears.toLocaleString() }));
      }
      addLifeLog(
        '财富',
        `${nextY} 年度税单`,
        `应缴税款 ${taxRes.bill.totalDue.toLocaleString()} ${CURRENCY.symbol}，已缴 ${paidTotal.toLocaleString()} ${CURRENCY.symbol}${nextTaxState.arrears > 0 ? `，当前欠税 ${nextTaxState.arrears.toLocaleString()} ${CURRENCY.symbol}` : ''}。`,
        { year: nextY, month: nextM, age: ageNextMonth },
        {
          key: 'annualTaxBill',
          params: {
            year: nextY,
            due: taxRes.bill.totalDue.toLocaleString(),
            paid: paidTotal.toLocaleString(),
            arrears: nextTaxState.arrears.toLocaleString(),
            symbol: CURRENCY.symbol,
          },
        },
      );
    }
  }
  let bankTotals = totalsOf(postTaxBankAccounts);

  let netChange =
    baseIncome +
    propertyRentIncome -
    rentExpense +
    salary -
    livingPaid -
    upkeepPaid +
    garageNet -
    retainerPaid -
    retainerLooted -
    stablePaid -
    tuitionPaid +
    companyNetCash +
    farmNetCash -
    orgDuesPaid -
    interest.cashPaid -
    taxCashPaid;

  // 5. 股市推进（每月 20 个交易日，接入当前年份 CPI 锚定与危机回撤）
  const market = advanceMarket(input.market, TRADING_DAYS_PER_MONTH, rng, nextY);

  // 6. 健康：住房舒适度恢复 − 年龄自然衰减（第 1 题：A）
  //    未满 18 岁没有自己的住处时住在父母家；老年住房加成打折
  //    父母家的条件由家族阶层决定（乞丐家庭没有家）；疾病与童工额外损耗健康
  const comfort = isRegistered ? effectiveComfort(comfortBonusTotal, ageNextMonth, familyClass.parentHomeComfort) : comfortBonusTotal;
  let diseaseDamage = 0;
  let nextDisease = disease;
  let newAntibody: string | null = null;
  if (isRegistered) {
    const currentDisease = diseaseInfo(disease);
    const sick = progressDisease(disease, ageNextMonth, familyClass.diseaseMultiplier * diseaseTraitMultiplier(playerTraits), rng, antibodies);
    nextDisease = sick.active;
    diseaseDamage = sick.damage;
    const when = { year: nextY, month: nextM, age: ageNextMonth };
    if (sick.contracted) {
      notes.push(i18n.t('game:monthNotes.contracted', { disease: diseaseLabel(sick.contracted.id) }));
      addLifeLog(
        '健康',
        `患上${sick.contracted.name}`,
        sick.contracted.selfHealMonths === null ? '这种病不会自愈，须尽快就医。' : `约 ${sick.contracted.selfHealMonths} 个月可自愈。`,
        when,
        sick.contracted.selfHealMonths === null
          ? { key: 'diseaseContractedNoHeal', params: { disease: sick.contracted.name, diseaseId: sick.contracted.id } }
          : { key: 'diseaseContractedSelfHeal', params: { disease: sick.contracted.name, diseaseId: sick.contracted.id, months: sick.contracted.selfHealMonths } },
      );
    }
    if (sick.recovered) {
      const recoveredLabel = diseaseLabel(sick.recovered.id);
      notes.push(i18n.t('game:monthNotes.recovered', { disease: recoveredLabel }));
      addLifeLog('健康', `${sick.recovered.name}痊愈`, '熬过病痛，身体逐渐康复。', when, {
        key: 'diseaseRecovered',
        params: { disease: sick.recovered.name, diseaseId: sick.recovered.id },
      });
      // 传染病痊愈后按概率获得抗体
      if (!antibodies.includes(sick.recovered.id) && immunityAfterRecovery(sick.recovered.id, rng)) {
        newAntibody = sick.recovered.id;
        const diseaseName = diseaseById(sick.recovered.id)?.name ?? sick.recovered.id;
        addLifeLog('健康', `获得${diseaseName}抗体`, '痊愈后身体产生了抗体，不会再患这种病。', when, {
          key: 'immunityGained',
          params: { disease: diseaseName, diseaseId: sick.recovered.id },
        });
        notes.push(i18n.t('game:monthNotes.immunity', { disease: recoveredLabel }));
      }
    } else if (sick.damage > 0 && currentDisease) {
      notes.push(i18n.t('game:monthNotes.diseaseDamage', { disease: diseaseLabel(currentDisease.id), damage: sick.damage }));
    }
  }
  // 第 51 题：到达寿命即寿终正寝，医疗只能延缓衰减
  const reachedLifespan = !godMode && isRegistered && playerLifespan !== null && ageNextMonth >= playerLifespan;
  if (reachedLifespan) {
    notes.push(i18n.t('game:monthNotes.lifespan'));
  }
  const newHealth =
    godMode && isRegistered
      ? 100
      : reachedLifespan
        ? 0
        : isRegistered
          ? nextHealth(
              health,
              comfort,
              ageNextMonth,
              diseaseDamage +
                childLaborDamage +
                jobHealthDamage +
                livingHealthDamage +
                retainerHealthDamage +
                companyHealthDamage +
                (inPrison ? PRISON_HEALTH_LOSS : 0) +
                (inMilitaryService ? WW1_SERVICE_HEALTH_LOSS : 0) -
                decayReduction(playerTraits, ageNextMonth) -
                vehicle.healthBonus -
                eduHealthBonus,
            )
          : Math.min(100, health + comfort);
  if (isRegistered) {
    const delta = newHealth - health;
    if (delta !== 0) {
      notes.push(i18n.t('game:monthNotes.healthDelta', { delta: `${delta > 0 ? '+' : ''}${delta}` }));
    }
  }

  // 7. 家族：生育（含特质）、情人、好感衰减与分家、监护托管
  const logWhenFamily = { year: nextY, month: nextM, age: ageNextMonth };
  let fam = family;
  // 本月家族相关的现金变动
  let familyCash = 0;
  let nextGuardianship: Guardianship | null | undefined = undefined;
  let returnedPropsNetValue = 0;
  let pendingCoup: string | null = null;
  if (isRegistered && newHealth > 0) {
    // 第 60 题：本月同房时生育概率提高
    const birth = tryHaveChild(fam, ageNextMonth, nextY, nextM, rng, playerTraits, gender, antibodies, fam.intimacyMonth === gameYear * 12 + gameMonth ? INTIMACY_MULTIPLIER : 1, appearance ?? undefined);
    if (birth.child) {
      fam = birth.state;
      repDelta += REP.child * birth.children.length;
      const sep = i18n.t('common:listSeparator');
      notes.push(
        birth.children.length === 2
          ? i18n.t('game:monthNotes.twinsBorn', { names: birth.children.map((c) => c.name).join(sep) })
          : i18n.t('game:monthNotes.childBorn', { name: birth.child.name }),
      );
      const childNames = birth.children.map((c) => c.name).join('、');
      addLifeLog(
        '大事',
        birth.children.length === 2 ? '喜得双胞胎' : `喜得${birth.child.gender === '女' ? '千金' : '麟儿'}`,
        `${childNames} 降生。`,
        logWhenFamily,
        { key: birth.children.length === 2 ? 'twinsBorn' : birth.child.gender === '女' ? 'daughterBorn' : 'sonBorn', params: { names: childNames } },
      );
      if (birth.children.length === 2) achievements.push('twins');
    }

    // 贵族情人：每月供养；3% 概率生下私生子女
    if (fam.lover) {
      const upkeep = LOVER_UPKEEP[familyClass.id] ?? LOVER_UPKEEP.noble;
      if (coins + netChange < upkeep) {
        notes.push(i18n.t('game:monthNotes.loverEnded', { name: fam.lover.name }));
        fam = { ...fam, lover: null };
      } else {
        familyCash -= upkeep;
        notes.push(i18n.t('game:monthNotes.loverUpkeep', { amount: upkeep.toLocaleString() }));
        const secret = tryIllegitimateChild(fam, ageNextMonth, nextY, nextM, rng, playerTraits, gender, antibodies, appearance ?? undefined);
        if (secret.child) {
          fam = secret.state;
          notes.push(
            secret.child.gender === '女'
              ? i18n.t('game:monthNotes.secretDaughter', { name: secret.child.name })
              : i18n.t('game:monthNotes.secretSon', { name: secret.child.name }),
          );
          addLifeLog(
            '大事',
            `私生${secret.child.gender === '女' ? '女' : '子'}降生`,
            `与 ${secret.child.otherParentName} 所生的 ${secret.child.name} 降生。`,
            logWhenFamily,
            { key: secret.child.gender === '女' ? 'illegitimateDaughter' : 'illegitimateSon', params: { parent: secret.child.otherParentName ?? '', name: secret.child.name } },
          );
        }
      }
    }

    // 家人的生老病死与成家（第 52 题）：配偶寿终则丧偶；成年子女成家、生育孙辈
    const life = monthlyFamilyLife(fam, nextY, nextM, rng, playerTraits, gender);
    fam = life.state;
    life.notes.forEach((n) => {
      const locTitle = n.i18n?.key
        ? (i18n.t(`log:entries.${n.i18n.key}.title` as never, { ...(n.i18n.params ?? {}), defaultValue: chronicleLocalized({ year: nextY, month: nextM, title: n.title, desc: n.desc }).title }) as unknown as string)
        : chronicleLocalized({ year: nextY, month: nextM, title: n.title, desc: n.desc }).title;
      notes.push(`👪 ${locTitle}`);
      addLifeLog('大事', n.title, n.desc, logWhenFamily, n.i18n);
    });

    // 好感度衰减与分家（按推进前的月份判断本月是否互动过）
    const membersNow = buildFamilyMembers(fam, { playerName, playerGender: gender, playerAge: currentAge, playerOccupation, gameYear, gameMonth });
    const drift = monthlyFamilyDrift(fam, membersNow, gameYear, gameMonth);
    fam = drift.state;
    // 在岗企业管事家人每月好感 +1
    if (activeManagerIds.length > 0) {
      const nextAff = { ...fam.affinity };
      for (const mgrId of activeManagerIds) {
        const curAff = nextAff[mgrId] ?? membersNow.find((m) => m.id === mgrId)?.affinity ?? 60;
        nextAff[mgrId] = Math.min(100, curAff + 1);
      }
      fam = { ...fam, affinity: nextAff };
    }
    // 狱中每月在世家人好感 -1（第 67.7 题）
    if (inPrison) fam = lowerFamilyAffinity(fam, membersNow);

    // 逼宫：富商、贵族家族中野心高且不满的成年子嗣；持有死士时消耗 1 名死士平息逼宫
    const coup = checkCoup(fam, membersNow, getOrigin(fam).classId);
    fam = coup.state;
    coup.warnings.forEach((w) => notes.push(w));
    if (coup.coupBy) {
      const afterGuard = consumeSwornGuard(activeRetainers);
      if (afterGuard) {
        activeRetainers = afterGuard;
        fam = { ...fam, coupStreak: { ...(fam.coupStreak ?? {}), [coup.coupBy]: 0 } };
        notes.push(i18n.t('game:monthNotes.guardFoiledCoup'));
        addLifeLog('大事', '死士平息逼宫', '子嗣联合族人发动逼宫，忠心死士挺身而出平息了变乱。', logWhenFamily, {
          key: 'guardFoiledCoup',
        });
      } else {
        pendingCoup = coup.coupBy;
      }
    }

    // 礼物喜好：成年家人每月有小概率改变喜好（第 35 题）
    const tasteDrift = driftGiftTastes(
      fam.giftTastes ?? {},
      membersNow.filter((m) => !m.isPlayer && m.status !== '已故' && m.age >= GIFT_CHILD_AGE),
      rng,
    );
    if (tasteDrift.changed.length > 0) {
      fam = { ...fam, giftTastes: tasteDrift.tastes };
      tasteDrift.changed.forEach((c) => {
        const m = membersNow.find((x) => x.id === c.id);
        if (m) {
          notes.push(i18n.t('game:monthNotes.tasteChanged', { relation: relationLabel(m.relation), name: m.name, from: giftTasteLabel(c.from), to: giftTasteLabel(c.to) }));
        }
      });
    }
    drift.splits.forEach((b) => {
      const share = Math.round(Math.max(0, Math.max(0, coins + netChange) + familyCash) * SPLIT_CASH_SHARE);
      familyCash -= share;
      notes.push(i18n.t('game:monthNotes.familySplit', { relation: relationLabel(b.relation), name: b.name, share: share.toLocaleString(), symbol: CURRENCY.symbol }));
      addLifeLog(
        '大事',
        `${b.relation} ${b.name} 分家`,
        `长期对当家人不满，携一支族人分家出走，分走 ${share.toLocaleString()} ${CURRENCY.symbol}。`,
        logWhenFamily,
        { key: 'familySplit', params: { relation: b.relation, name: b.name, share: share.toLocaleString(), symbol: CURRENCY.symbol } },
      );
    });

    // 未成年继承的监护：成年返还托管资产与代管房产，之后赡养监护人
    if (guardianship) {
      const guardianAlive =
        guardianship.guardianName === ORPHANAGE_NAME || membersNow.some((m) => m.name === guardianship.guardianName && m.status !== '已故');
      const step = monthlyGuardianship(guardianship, ageNextMonth, guardianAlive, Math.max(0, coins + netChange) + familyCash);
      nextGuardianship = step.guardianship;
      familyCash += step.returned - step.support;
      if (step.returnedProperties.length > 0) {
        returnedPropsNetValue = propertiesNetValue(step.returnedProperties);
        props = mergeInheritedProperties<OwnedProperty>(
          props ?? [],
          step.returnedProperties as unknown as OwnedProperty[],
          Boolean(input.rental),
        );
        propsUpdated = true;
      }
      if (step.note) {
        notes.push(step.note);
        if (step.noteKind === 'returnedWithProperties') {
          addLifeLog('财富', '领回托管资产与房产', step.note, logWhenFamily, {
            key: 'guardianshipReturnedWithProperties',
            params: {
              guardian: guardianship.guardianName,
              held: step.returned.toLocaleString(),
              count: step.returnedProperties.length,
              symbol: CURRENCY.symbol,
            },
          });
        } else if (step.noteKind === 'propertiesOnly') {
          addLifeLog('财富', '领回托管房产', step.note, logWhenFamily, {
            key: 'guardianshipPropertiesReturned',
            params: {
              guardian: guardianship.guardianName,
              count: step.returnedProperties.length,
            },
          });
        } else if (step.noteKind === 'guardianDeceasedProperties') {
          addLifeLog('财富', '继承房产移交名下', step.note, logWhenFamily, {
            key: 'guardianshipGuardianDeceasedProperties',
            params: {
              guardian: guardianship.guardianName,
              count: step.returnedProperties.length,
            },
          });
        } else {
          addLifeLog(
            '财富',
            step.returned > 0 ? '领回托管资产' : '赡养义务结束',
            step.note,
            logWhenFamily,
            step.returned > 0
              ? { key: 'guardianshipReturned', params: { guardian: guardianship.guardianName, held: step.returned.toLocaleString(), symbol: CURRENCY.symbol } }
              : { key: 'guardianshipEnded', params: { guardian: guardianship.guardianName } },
          );
        }
      }
      if (step.support > 0) {
        notes.push(i18n.t('game:monthNotes.guardianSupport', { guardian: guardianNameLabel(guardianship.guardianName), amount: step.support.toLocaleString() }));
      }
    }

    // 声望：高薪岗位每年 +1
    if (nextM === 1 && salary >= HIGH_SALARY) repDelta += REP.highSalaryYearly;

    // 家人的工作（第 73 题）：换工作、失业、再就业、退休；历史大事件期间为失业潮
    const work = monthlyKinJobs(fam, buildFamilyMembers(fam, { playerName, playerGender: gender, playerAge: currentAge, playerOccupation, gameYear, gameMonth }), nextY, rng);
    fam = work.state;
    work.notes.forEach((n) => notes.push(`💼 ${n}`));
  }
  // 7b. 1920.02 帝国覆亡与阿苏初期变革：同步废爵、无偿解放奴籍与存量奴工、缴械私兵与死士、清算俄资银行
  let historicalRecord: HistoricalEventRecord | null = null;
  let sovietReform: MonthResult['sovietReform'] = null;
  let nextRoyalRev: RoyalRevolutionState | undefined = input.royalRevState ? { ...input.royalRevState } : undefined;
  if (isRegistered && isEmpireFallMonth && scheduledHistorical) {
    const abolition = abolishNobility(fam, nextY, nextM);
    fam = abolition.state;
    let selfEmancipated = false;
    if (getOrigin(fam).classId === 'slave') {
      fam = emancipateFamily(fam, 'commoner', nextY, nextM, '阿米诺斯苏维埃人民共和国废除奴隶制，重获自由。');
      selfEmancipated = true;
    }
    const liquidatedDeposit = bankLiquidation?.depositCleared ?? 0;
    const liquidatedLoan = bankLiquidation?.loanCleared ?? 0;
    const renouncedPrior = !abolition.changed ? fam.renouncedTitle : undefined;
    if (renouncedPrior) {
      repDelta += RENOUNCE_1920_MERIT_REP;
      const revEnd = settleRoyalRevolution1920(
        nextRoyalRev ?? { ...EMPTY_ROYAL_REV_STATE },
        renouncedPrior,
        input.orgState?.orgId === 'bolshevik',
      );
      if (nextRoyalRev !== undefined || revEnd.bonusRep > 0 || revEnd.grantBrokenSignet) {
        nextRoyalRev = revEnd.state;
      }
      if (revEnd.bonusRep > 0) {
        repDelta += revEnd.bonusRep;
      }
      if (revEnd.achievementId) {
        achievements.push(revEnd.achievementId);
      }
      if (revEnd.grantBrokenSignet && !getHeirlooms(fam).some((h) => h.id === BROKEN_SIGNET_HEIRLOOM_ID)) {
        fam = addHeirloom(fam, {
          id: BROKEN_SIGNET_HEIRLOOM_ID,
          source: '卫戍策反',
          year: nextY,
          month: nextM,
          keeper: '当家人',
          repGranted: true,
        });
        repDelta += heirloomReputationOf(BROKEN_SIGNET_HEIRLOOM_ID);
      }
      if (revEnd.ending !== 'repentant_aristocrat') {
        addLifeLog(
          '大事',
          '革命终章授勋',
          `1920 年 2 月阿苏建政，凭借昔日弃爵投义与累计革命功勋（${revEnd.state.merit} 分），获新政权嘉奖（追加声望 +${revEnd.bonusRep}）。`,
          logWhenFamily,
          {
            key: 'royalRevEnding',
            params: {
              ending: revEnd.ending,
              merit: revEnd.state.merit,
              rep: revEnd.bonusRep,
            },
          },
        );
      }
    }
    sovietReform = {
      demotedFromClassId: abolition.changed ? abolition.previousClassId : null,
      liquidatedDeposit,
      liquidatedLoan,
      freedSlaves: sovietDisarm.freedSlaves,
      disarmedTroops: sovietDisarm.disarmedTroops,
      dispersedGuards: sovietDisarm.dispersedGuards,
      selfEmancipated,
      nationalizedCompanies: sovietCompanies.nationalizedCount,
      nationalizationCompensation: sovietCompanies.compensation,
      ...(sovietFarms.reformedCount > 0
        ? { reformedFarms: sovietFarms.reformedCount, farmReformCompensation: sovietFarms.compensation }
        : {}),
      ...(renouncedPrior ? { renouncedHonored: true } : {}),
    };
    achievements.push('witness');
    const summaryParts: string[] = [scheduledHistorical.summary];
    if (abolition.changed) {
      summaryParts.push(`原${abolition.previousClassLabel}特权被废除，家族降为平民。`);
    } else if (renouncedPrior) {
      summaryParts.push(
        `家族曾于 ${renouncedPrior.year} 年主动弃${classLabel(renouncedPrior.fromClassId)}爵位并携 ${renouncedPrior.troopsCommitted} 名私兵投义，获新政权嘉奖免予旧皇族贵族清算（声望 +${RENOUNCE_1920_MERIT_REP}）。`,
      );
    }
    if (selfEmancipated) {
      summaryParts.push('奴隶制废除，你无偿脱离奴籍成为自由平民。');
    }
    if (sovietDisarm.freedSlaves > 0) {
      summaryParts.push(`家中 ${sovietDisarm.freedSlaves} 名奴隶被无偿强制解放。`);
    }
    if (sovietDisarm.disarmedTroops > 0 || sovietDisarm.dispersedGuards > 0) {
      summaryParts.push(`府中 ${sovietDisarm.disarmedTroops} 名私兵与 ${sovietDisarm.dispersedGuards} 名死士被缴械遣散。`);
    }
    if (liquidatedDeposit > 0) {
      summaryParts.push(`俄资银行停业清算，存款 ${liquidatedDeposit.toLocaleString()} ${CURRENCY.symbol} 归零。`);
    }
    if (liquidatedLoan > 0) {
      summaryParts.push(`俄资银行停业清算，原有贷款 ${liquidatedLoan.toLocaleString()} ${CURRENCY.symbol} 一并核销。`);
    }
    historicalRecord = {
      eventId: scheduledHistorical.id,
      year: nextY,
      month: nextM,
      mode: 'regime_change',
      outcomeVariant: 'regime_change',
      ...(abolition.changed ? { demotedFromClassId: abolition.previousClassId } : {}),
      ...(renouncedPrior
        ? {
            renouncedFromClassId: renouncedPrior.fromClassId,
            renouncedYear: renouncedPrior.year,
            renouncedTroops: renouncedPrior.troopsCommitted,
          }
        : {}),
      liquidatedDeposit,
      liquidatedLoan,
      summary: summaryParts.join(''),
      playerName,
      age: ageNextMonth,
    };
    notes.push(i18n.t('game:monthNotes.empireFall'));
    addLifeLog(
      '大事',
      scheduledHistorical.headline,
      summaryParts.join(''),
      logWhenFamily,
      {
        key: 'historicalEmpireFall',
        params: {
          demotedFromClassId: abolition.changed ? abolition.previousClassId : '',
          ...(renouncedPrior
            ? {
                renouncedFromClassId: renouncedPrior.fromClassId,
                renouncedYear: renouncedPrior.year,
                renouncedTroops: renouncedPrior.troopsCommitted,
              }
            : {}),
          liquidatedDeposit: liquidatedDeposit.toLocaleString(),
          liquidatedLoan: liquidatedLoan.toLocaleString(),
          hasDepositLoss: liquidatedDeposit > 0 ? 1 : 0,
          hasLoanCleared: liquidatedLoan > 0 ? 1 : 0,
          symbol: CURRENCY.symbol,
        },
      },
    );
  }

  // 7b-2. 奴籍逃亡冷却推进与欠债抵奴检查（帝国时期普通成年人连续 12 个月资不抵债沦为债奴）
  let nextSlaveStatus: SlaveStatus =
    sovietReform?.selfEmancipated
      ? { ...DEFAULT_SLAVE_STATUS }
      : input.slaveStatus
        ? { ...input.slaveStatus }
        : { ...DEFAULT_SLAVE_STATUS };
  let jobCleared = false;
  let finalCoachman = vehicle.coachman;
  if (isRegistered && newHealth > 0) {
    const cashAfterSettlement = Math.max(0, Math.max(0, coins + netChange) + familyCash);
    const debtCheck = stepSlaveAndDebtStatus({
      status: nextSlaveStatus,
      classId: getOrigin(fam).classId,
      age: ageNextMonth,
      year: nextY,
      month: nextM,
      cash: cashAfterSettlement,
      bankAccounts: postTaxBankAccounts,
      hasOwnedProperties: (props ?? []).length > 0,
      capitalizedInterest: interest.capitalized,
      taxArrears: nextTaxState.arrears,
    });
    nextSlaveStatus = debtCheck.status;
    if (debtCheck.enslaved) {
      postTaxBankAccounts = debtCheck.bankAccounts;
      bankTotals = totalsOf(postTaxBankAccounts);
      nextTaxState = { ...nextTaxState, arrears: 0, arrearsMonths: 0 };
      activeRetainers = { ...EMPTY_RETAINERS };
      finalCoachman = null;
      if (job && !job.slaveAllowed) {
        jobCleared = true;
      }
      fam = enslaveFamily(
        fam,
        nextY,
        nextM,
        `长期无力偿还欠款与欠税，由法院判处抵债为奴（赎身债额 ${nextSlaveStatus.redemptionPrice.toLocaleString()} ${CURRENCY.symbol}）。`,
      );
      notes.push(i18n.t('game:monthNotes.debtEnslaved'));
      addLifeLog(
        '大事',
        '欠债沦为债奴',
        `连续 12 个月资不抵债，原有银行欠款与欠税核销，由法院判处抵债为奴，须攒够赎身款或寻机脱籍。`,
        logWhenFamily,
        {
          key: 'debtEnslaved',
          params: { price: nextSlaveStatus.redemptionPrice.toLocaleString(), symbol: CURRENCY.symbol },
        },
      );
    }
  }

  // 7c. 兵役月度推进：满 12 个月后退伍发犒赏、声望并按概率授勋
  let militaryService: MilitaryServiceState | null | undefined;
  if (inMilitaryService && input.militaryService && newHealth > 0) {
    const served = serveMilitaryMonth(input.militaryService, rng);
    militaryService = served.service;
    if (served.discharged) {
      netChange += served.rewardCoins;
      repDelta += served.rewardRep;
      let medalGranted = false;
      if (served.medalAwarded && !getHeirlooms(fam).some((h) => h.id === WW1_MEDAL_HEIRLOOM_ID)) {
        medalGranted = true;
        fam = addHeirloom(fam, {
          id: WW1_MEDAL_HEIRLOOM_ID,
          source: '参军',
          year: nextY,
          month: nextM,
          keeper: '当家人',
          repGranted: true,
        });
        repDelta += heirloomReputationOf(WW1_MEDAL_HEIRLOOM_ID);
        const medalDef = heirloomById(WW1_MEDAL_HEIRLOOM_ID);
        if (medalDef) {
          addLifeLog('大事', `获得传家宝：${medalDef.name}`, medalDef.desc, logWhenFamily, {
            key: 'heirloomGained',
            params: { heirloomId: medalDef.id, name: medalDef.name, desc: medalDef.desc },
          });
        }
      }
      notes.push(
        i18n.t(medalGranted ? 'game:monthNotes.militaryDischargedMedal' : 'game:monthNotes.militaryDischarged', {
          coins: served.rewardCoins.toLocaleString(),
          rep: served.rewardRep,
          symbol: CURRENCY.symbol,
        }),
      );
      addLifeLog(
        '大事',
        '期满退伍归来',
        medalGranted
          ? `完成 ${input.militaryService.totalMonths} 个月卡罗尼亚仆从军服役，获犒赏 ${served.rewardCoins.toLocaleString()} ${CURRENCY.symbol}、声望 +${served.rewardRep}，并获颁帝国军功勋章。`
          : `完成 ${input.militaryService.totalMonths} 个月卡罗尼亚仆从军服役，获犒赏 ${served.rewardCoins.toLocaleString()} ${CURRENCY.symbol}、声望 +${served.rewardRep}。`,
        logWhenFamily,
        {
          key: medalGranted ? 'militaryDischargedMedal' : 'militaryDischarged',
          params: {
            months: input.militaryService.totalMonths,
            coins: served.rewardCoins.toLocaleString(),
            rep: served.rewardRep,
            symbol: CURRENCY.symbol,
          },
        },
      );
    } else {
      notes.push(i18n.t('game:monthNotes.militaryLeft', { months: served.service!.monthsLeft }));
    }
  }

  // 阶层提升（第 32 题）：家族资产净值与声望达到门槛时晋升一级；1920.02 当月刚废除爵位时不立即反升
  if (isRegistered && newHealth > 0 && !sovietReform?.demotedFromClassId) {
    const activeGuardianship = nextGuardianship === undefined ? guardianship : nextGuardianship;
    const netWorthNow = familyNetWorth(
      Math.max(0, Math.max(0, coins + netChange) + familyCash),
      bankTotals.deposit,
      bankTotals.loan,
      heldCashValue(activeGuardianship) + heldPropertiesValue(activeGuardianship) + returnedPropsNetValue,
      heirloomsValue(getHeirlooms(fam)) + curiosValue(getCurios(fam)),
      kinIncomeTotal(buildFamilyMembers(fam, { playerName, playerGender: gender, playerAge: currentAge, playerOccupation, gameYear, gameMonth })),
      nextY,
      nextM,
    );
    const promo = checkPromotion(getOrigin(fam).classId, netWorthNow, clampReputation(reputation + repDelta), nextY, nextM);
    if (promo) {
      const toCls = classById(promo.to);
      fam = promoteFamily(fam, toCls.id, toCls.label, nextY, nextM, promo.reason);
      notes.push(i18n.t('game:monthNotes.promoted', { classLabel: classLabel(toCls.id) }));
      addLifeLog('大事', `家族跻身${toCls.label}`, promo.reason, logWhenFamily, {
        key: 'classPromoted',
        params: { classId: toCls.id, classLabel: toCls.label, promotionFrom: promo.from, reason: promo.reason },
      });
    } else {
      // 阶层降级（第 46 题）：晋升上来的阶层，资产连续 12 个月低于门槛一半则降一级
      const dem = checkDemotion(getOrigin(fam).classId, netWorthNow, fam.demotionStreak ?? 0, fam.baseClassId);
      if (dem.demote) {
        const toCls = classById(dem.demote.to);
        fam = demoteFamily(fam, toCls.id, toCls.label, nextY, nextM);
        notes.push(i18n.t('game:monthNotes.demoted', { classLabel: classLabel(toCls.id) }));
        addLifeLog('大事', `家道中落，跌回${toCls.label}`, '家族资产长期缩水。', logWhenFamily, {
          key: 'classDemoted',
          params: { classId: toCls.id, classLabel: toCls.label },
        });
      } else if ((fam.demotionStreak ?? 0) !== dem.streak) {
        fam = { ...fam, demotionStreak: dem.streak };
      }
    }
  }
  if (salary > 0) achievements.push('first_salary');
  if (interest.event) achievements.push('witness');

  const mStr = nextM < 10 ? `0${nextM}` : `${nextM}`;
  const enteredEvent = interest.event && interest.event !== currentRateEvent(gameYear) ? interest.event : null;
  const logWhen = { year: nextY, month: nextM, age: ageNextMonth };

  // 8. 推演事件：到达历史大事件年月时必触发历史事件，其余月份按 50% 概率抽取日常推演
  let simEvent: SimEventInstance | null = null;
  let simQuiet: string | null = null;
  const activeMilitaryAfterTick = militaryService === undefined ? input.militaryService ?? null : militaryService;
  if (isRegistered && newHealth > 0 && shouldFireHistorical && scheduledHistorical && scheduledHistorical.id !== 'empire_fall_1920') {
    achievements.push('witness');
    const trigger = evaluateHistoricalTrigger(scheduledHistorical, {
      age: ageNextMonth,
      gender,
      classId: getOrigin(fam).classId,
      coins: Math.max(0, Math.max(0, coins + netChange) + familyCash),
      inPrison,
      inMilitaryService: Boolean(activeMilitaryAfterTick),
    });
    if (trigger.interactive) {
      simEvent = {
        uid: `hist_${scheduledHistorical.id}_${nextY}_${nextM}`,
        defId: scheduledHistorical.id,
        year: nextY,
        month: nextM,
      };
      notes.push(i18n.t('game:monthNotes.historicalEvent', { title: historicalEventText(scheduledHistorical).title }));
    } else {
      const summary = historicalNewsText(scheduledHistorical, trigger.reason);
      historicalRecord = {
        eventId: scheduledHistorical.id,
        year: nextY,
        month: nextM,
        mode: 'news',
        outcomeVariant: trigger.reason,
        summary,
        playerName,
        age: ageNextMonth,
      };
      notes.push(i18n.t('game:monthNotes.historicalNews', { title: historicalEventText(scheduledHistorical).title }));
      addLifeLog('大事', scheduledHistorical.headline, summary, logWhen, {
        key: 'historicalNews',
        params: { eventId: scheduledHistorical.id, reason: trigger.reason },
      });
    }
  } else if (isRegistered && newHealth > 0 && !inPrison && !historicalRecord && farmPendingEvent) {
    simEvent = farmPendingEvent;
    notes.push(i18n.t('game:monthNotes.newEvent'));
  } else if (isRegistered && newHealth > 0 && !inPrison && !historicalRecord) {
    const royalRevEvent = nextRoyalRev
      ? rollRoyalRevolutionEvent(
          {
            state: nextRoyalRev,
            classId: getOrigin(fam).classId,
            age: ageNextMonth,
            year: nextY,
            month: nextM,
            renouncedTitle: fam.renouncedTitle,
            pendingSimEventIds: input.pendingSimEventIds,
          },
          rng,
        )
      : null;
    if (royalRevEvent) {
      simEvent = royalRevEvent;
      notes.push(i18n.t('game:monthNotes.newEvent'));
    } else {
      simEvent = rollMonthlyEvent(
        { age: ageNextMonth, classId: getOrigin(fam).classId, employed: !!job, coins, hasChildren: fam.children.length > 0, ownedHeirlooms: getHeirlooms(fam).map((h) => h.id) },
        nextY,
        nextM,
        rng,
        input.simRecent,
        input.pendingSimEventIds,
      );
      if (simEvent) {
        notes.push(i18n.t('game:monthNotes.newEvent'));
      } else {
        simQuiet = i18n.t('game:monthNotes.quietMonth', { date: `${nextY}.${mStr}` });
        notes.push(i18n.t('game:monthNotes.quietNote'));
      }
    }
  }

  // 8b. 拍卖会：每月随机开办；上个月的拍卖会到期结束
  let auction: MonthResult['auction'] = { action: 'none' };
  if (isRegistered && newHealth > 0 && rng() < AUCTION_CHANCE) {
    const invited = isInvited(getOrigin(fam).classId, reputation);
    const next = generateAuction(
      nextY,
      nextM,
      getHeirlooms(fam).map((h) => h.id),
      invited,
      rng,
      getConsignedHeirloomIds(fam),
    );
    auction = { action: 'open', next, invited };
    notes.push(invited ? i18n.t('game:monthNotes.auctionInvited') : i18n.t('game:monthNotes.auctionTicket'));
  } else if (input.hasAuction) {
    auction = { action: 'close' };
  }

  // 9. 人生日志：整十岁生日、健康告急、时局剧变、辞世
  if (isRegistered) {
    if (nextM === 1 && ageNextMonth > 0 && ageNextMonth % 10 === 0) {
      addLifeLog('成长', `${ageNextMonth} 岁`, `迎来 ${ageNextMonth} 岁生日。`, logWhen, { key: 'decadeBirthday', params: { age: ageNextMonth } });
    }
    if (health >= 30 && newHealth > 0 && newHealth < 30) {
      addLifeLog('健康', '健康告急', `健康跌至 ${newHealth}，需要尽快休养或就医。`, logWhen, { key: 'healthCritical', params: { health: newHealth } });
    }
    if (enteredEvent) {
      addLifeLog('大事', `时局：${enteredEvent.title}`, enteredEvent.desc, logWhen, {
        key: 'crisisEntered',
        params: { rateEventYear: enteredEvent.fromYear, title: enteredEvent.title, desc: enteredEvent.desc },
      });
    }
    if (newHealth <= 0) {
      addLifeLog('大事', '辞世', `${playerName} 离开了人世，享年 ${ageNextMonth} 岁。`, logWhen, { key: 'died', params: { name: playerName, age: ageNextMonth } });
    }
  }

  // 9. 服刑（第 67.7 题）：剩余刑期减一；在世且刑满出狱时留下前科并解锁成就；若本月因秘密结社被捕则新判入狱
  let prison: PrisonState | null | undefined;
  let criminalRecord: CriminalRecord | null = null;
  if (inPrison && input.prison && newHealth > 0) {
    const served = serveMonth(input.prison);
    prison = served.prison;
    if (served.released) {
      criminalRecord = recordOnRelease(input.prison.crime, nextY, nextM);
      achievements.push('jail_survivor');
      notes.push(i18n.t('game:monthNotes.prisonReleased'));
      addLifeLog(
        '大事',
        '刑满出狱',
        `因${input.prison.crime}服刑 ${input.prison.sentence} 个月期满出狱，留下前科（${CRIMINAL_RECORD_YEARS} 年）。`,
        logWhen,
        { key: 'prisonCompleted', params: { crime: input.prison.crime, sentence: input.prison.sentence, years: CRIMINAL_RECORD_YEARS } },
      );
    } else {
      notes.push(i18n.t('game:monthNotes.prisonLeft', { months: served.prison!.monthsLeft }));
    }
  } else if (orgArrested && newHealth > 0) {
    prison = sentenceTo(orgArrested.crime, orgArrested.months, nextY, nextM);
    jobCleared = true;
    repDelta += JAIL_REPUTATION;
  }

  const properties = propsUpdated ? props : null;

  return {
    ageNextMonth,
    notes,
    netChange,
    familyCash,
    repDelta,
    health: newHealth,
    disease: nextDisease,
    newAntibody,
    family: fam,
    guardianship: nextGuardianship,
    pendingCoup,
    properties,
    coachman: finalCoachman === input.coachman ? undefined : finalCoachman,
    prison,
    criminalRecord,
    childJobEnded,
    ...(jobCleared ? { jobCleared: true } : {}),
    salary,
    bankAccounts: postTaxBankAccounts,
    market,
    simEvent,
    simQuiet,
    historicalRecord,
    militaryService,
    sovietReform,
    auction,
    enteredEvent,
    died: isRegistered && newHealth <= 0,
    logs,
    achievements,
    horseStable: nextHorseStable,
    retainers: activeRetainers,
    taxState: nextTaxState,
    slaveStatus: nextSlaveStatus,
    ...(nextEducation !== undefined ? { education: nextEducation } : {}),
    ...(activeCompanies !== undefined ? { companies: activeCompanies } : {}),
    ...(activeFarms !== undefined ? { farms: activeFarms } : {}),
    ...(activeFarmMeta !== undefined ? { farmMeta: activeFarmMeta } : {}),
    ...(nextOrgState !== undefined ? { orgState: nextOrgState } : {}),
    ...(nextRoyalRev !== undefined ? { royalRevState: nextRoyalRev } : {}),
    ...(orgArrested ? { orgArrested } : {}),
  };
};
