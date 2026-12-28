import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n, { DEFAULT_LANGUAGE, changeLanguage } from '../i18n';
import { buildDefaultAccounts } from './bank';
import {
  COMPANY_DEFS,
  COMPANY_SELL_RATIO,
  SOVIET_NATIONALIZATION_COMP,
  assignCompanyManager,
  canFoundCompany,
  companiesValue,
  companyDefById,
  companyDefText,
  foundCompany,
  nationalizeCompanies1920,
  saveCompanies,
  sellCompany,
  setCompanyLaborMode,
  settleMonthlyCompanies,
} from './company';
import {
  AUDITOR_REQUIRED_SESSIONS,
  EMPTY_EDUCATION_STATE,
  LEVEL_KNOWLEDGE_FLOOR,
  MAJORS,
  MAJOR_SALARY_MULTIPLIER,
  SCHOOLS,
  UNPAID_DROP_MONTHS,
  canEnrollSchool,
  educationLevelLabel,
  educationSummaryText,
  enrollSchool,
  inferHeirEducation,
  majorLabel,
  parentsCoverTuition,
  schoolById,
  schoolText,
  settleMonthlyEducation,
  tuitionForSchool,
} from './education';
import { INITIAL_FAMILY_STATE, LEGACY_ORIGIN, RENOUNCE_REP_NOBLE, RENOUNCE_REP_ROYAL, renounceRepReward, renounceTitleForRevolution } from './family';
import { familyNetWorth } from './familyRank';
import { RENOUNCE_1920_MERIT_REP, historicalEventById, historicalOptionsFor, resolveHistoricalOption } from './historicalEvents';
import { JOB_POSITIONS, checkJobApplication, jobMajorSalaryMultiplier } from './jobs';
import { resolveLifeLogText } from './lifeLog';
import { advanceMonth, type MonthInput } from './monthTick';
import {
  BOLSHEVIK_1917_BONUS_REP,
  BOLSHEVIK_1920_MERIT_REP,
  CRIME_SECRET_SOCIETY,
  EMPTY_ORG_STATE,
  ORGS,
  SOCIETY_HIGHER_TUITION_DISCOUNT,
  canJoinOrg,
  canRenounceToJoinBolshevik,
  chamberInsiderTip,
  donateToOrg,
  isSecretSocietyMember,
  joinOrg,
  orgText,
  settleMonthlyOrg,
} from './org';
import { crimeLabel } from './prison';
import { EMPTY_RETAINERS } from './retainers';
import { INITIAL_STOCKS, findFinanceBackground, loadMarket } from './stockMarket';

const QUIET = () => 0.999;

const baseMonthInput = (over: Partial<MonthInput> = {}): MonthInput => ({
  year: 1885,
  month: 12,
  nextYear: 1886,
  nextMonth: 1,
  isRegistered: true,
  birthRegisteredYear: 1864,
  currentAge: 29,
  playerName: '测试玩家',
  gender: '男',
  playerOccupation: '待业',
  playerTraits: [],
  appearance: null,
  godMode: false,
  playerLifespan: null,
  coins: 500_000,
  health: 80,
  reputation: 30,
  family: INITIAL_FAMILY_STATE,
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
  childJob: null,
  ...over,
});

describe('教育学府系统（education.ts）', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('按阶层、护照、声望、在职与前置学历严格校验入学资格', () => {
    const temple = schoolById('amino_temple_school')!;
    const kazanGym = schoolById('kazan_first_gymnasium')!;
    const moscowUniv = schoolById('moscow_imperial_univ')!;
    const baseCtx = {
      isRegistered: true,
      age: 10,
      classId: 'commoner' as const,
      reputation: 0,
      year: 1880,
      month: 1,
      coins: 50_000,
      inPrison: false,
      inMilitaryService: false,
      hasPassport: false,
      hasLivingParent: true,
      hasFormalJob: false,
      hasChildJob: false,
    };

    expect(canEnrollSchool(temple, EMPTY_EDUCATION_STATE, { ...baseCtx, classId: 'beggar' })).toEqual({
      ok: false,
      reason: 'beggar_no_primary',
    });
    expect(canEnrollSchool(temple, EMPTY_EDUCATION_STATE, { ...baseCtx, classId: 'slave' })).toEqual({
      ok: false,
      reason: 'enslaved',
    });
    expect(canEnrollSchool(temple, EMPTY_EDUCATION_STATE, baseCtx)).toEqual({ ok: true });

    const primaryGrad = { ...EMPTY_EDUCATION_STATE, level: 'primary' as const, knowledge: 20 };
    expect(canEnrollSchool(kazanGym, primaryGrad, { ...baseCtx, age: 14, reputation: 10, hasPassport: true })).toEqual({
      ok: false,
      reason: 'need_reputation',
      needed: 20,
    });
    expect(canEnrollSchool(kazanGym, primaryGrad, { ...baseCtx, age: 14, reputation: 25, hasPassport: false })).toEqual({
      ok: false,
      reason: 'need_passport',
    });
    expect(canEnrollSchool(kazanGym, primaryGrad, { ...baseCtx, age: 14, reputation: 25, hasPassport: true })).toEqual({
      ok: true,
    });

    const secGrad = { ...EMPTY_EDUCATION_STATE, level: 'secondary' as const, knowledge: 35 };
    expect(
      canEnrollSchool(moscowUniv, secGrad, { ...baseCtx, age: 20, reputation: 25, hasPassport: true, hasFormalJob: true }, 'finance'),
    ).toEqual({ ok: false, reason: 'has_job' });
    expect(
      canEnrollSchool(moscowUniv, secGrad, { ...baseCtx, age: 20, reputation: 25, hasPassport: true }, 'finance'),
    ).toEqual({ ok: true });
  });

  it('未成年小康及以上本国读中小学由父母承担学费；毕业授证、健康奖励与连续欠费休学正常触发', () => {
    const temple = schoolById('amino_temple_school')!;
    const cadet = schoolById('orenburg_cadet_school')!;
    const univ = schoolById('ibuin_baptist_univ')!;

    expect(parentsCoverTuition(temple, 12, 'modest', true)).toBe(true);
    expect(parentsCoverTuition(temple, 12, 'commoner', true)).toBe(false);
    expect(parentsCoverTuition(cadet, 14, 'noble', true)).toBe(false);

    // 学会九折高等学费
    const normalFee = tuitionForSchool(univ, 1905, 1, 0);
    const discountedFee = tuitionForSchool(univ, 1905, 1, SOCIETY_HIGHER_TUITION_DISCOUNT);
    expect(discountedFee).toBeLessThan(normalFee);

    // 奥伦堡武备学校毕业额外健康 +5
    const almostGrad = enrollSchool(
      { ...EMPTY_EDUCATION_STATE, level: 'primary', knowledge: 20 },
      cadet,
    );
    almostGrad.enrollment!.monthsCompleted = cadet.durationMonths - 1;
    const gradRes = settleMonthlyEducation(
      {
        state: almostGrad,
        age: 16,
        classId: 'middle',
        year: 1885,
        month: 6,
        cash: 100_000,
        inPrison: false,
        inMilitaryService: false,
        hasLivingParent: true,
        hasChildJob: false,
      },
      QUIET,
    );
    expect(gradRes.graduated).toBe(true);
    expect(gradRes.healthBonus).toBe(5);
    expect(gradRes.state.level).toBe('secondary');
    expect(gradRes.state.knowledge).toBeGreaterThanOrEqual(LEVEL_KNOWLEDGE_FLOOR.secondary);
    expect(gradRes.state.enrollment).toBeNull();

    // 连续欠缴学费 3 个月自动休学
    let unpaidState = enrollSchool(EMPTY_EDUCATION_STATE, temple);
    for (let i = 0; i < UNPAID_DROP_MONTHS; i++) {
      const step = settleMonthlyEducation(
        {
          state: unpaidState,
          age: 12,
          classId: 'commoner',
          year: 1880,
          month: 1 + i,
          cash: 0,
          inPrison: false,
          inMilitaryService: false,
          hasLivingParent: false,
          hasChildJob: false,
        },
        QUIET,
      );
      unpaidState = step.state;
    }
    expect(unpaidState.enrollment).toBeNull();
  });

  it('童工旁听生累计 6 次获得识字学历；传承按继承人年龄与阶层补算初始学历', () => {
    let state = { ...EMPTY_EDUCATION_STATE };
    for (let i = 0; i < AUDITOR_REQUIRED_SESSIONS; i++) {
      const res = settleMonthlyEducation(
        {
          state,
          age: 11,
          classId: 'beggar',
          year: 1880,
          month: 1 + i,
          cash: 0,
          inPrison: false,
          inMilitaryService: false,
          hasLivingParent: false,
          hasChildJob: true,
        },
        () => 0.05,
      );
      state = res.state;
    }
    expect(state.level).toBe('primary');
    expect(state.knowledge).toBeGreaterThanOrEqual(LEVEL_KNOWLEDGE_FLOOR.primary);

    expect(inferHeirEducation(22, 'noble').level).toBe('secondary');
    expect(inferHeirEducation(22, 'commoner').level).toBe('primary');
    expect(inferHeirEducation(22, 'slave').level).toBe('none');
  });
});

describe('企业事务系统（company.ts）', () => {
  it('校验创办资格、盘出估值、用工模式切换与 1920.02 国有化清算', () => {
    const baseCtx = {
      isRegistered: true,
      age: 24,
      classId: 'merchant' as const,
      coins: 5_000_000,
      year: 1885,
      month: 1,
      inPrison: false,
      inMilitaryService: false,
    };

    expect(canFoundCompany('workshop', [], { ...baseCtx, age: 17 })).toEqual({ ok: false, reason: 'underage' });
    expect(canFoundCompany('trading_house', [], { ...baseCtx, year: 1920, month: 3 })).toEqual({
      ok: false,
      reason: 'soviet_banned',
    });
    expect(canFoundCompany('workshop', [], { ...baseCtx, year: 1920, month: 3 }).ok).toBe(true);

    const f1 = foundCompany([], 'workshop', 1885, 1, '张', () => 0.1);
    const f2 = foundCompany(f1.companies, 'trading_house', 1885, 1, '张', () => 0.2);
    const f3 = foundCompany(f2.companies, 'textile_mill', 1885, 1, '张', () => 0.3);

    expect(companiesValue(f1.companies)).toBe(Math.round(f1.created.investedCapital * COMPANY_SELL_RATIO));

    // 切换蓄奴工坊扣声望，阿苏时期禁止
    const toSlave = setCompanyLaborMode(f3.companies, f1.created.uid, 'slave', 1885, 1);
    expect(toSlave.changed).toBe(true);
    expect(toSlave.repDelta).toBe(-3);
    expect(setCompanyLaborMode(f3.companies, f1.created.uid, 'slave', 1920, 2).changed).toBe(false);

    // 1920.02 国有化商行与纺织厂（10% 补偿），手工作坊转为自由雇工保留
    const nat = nationalizeCompanies1920(toSlave.companies);
    expect(nat.nationalizedCount).toBe(2);
    expect(nat.companies).toHaveLength(1);
    expect(nat.companies[0].typeId).toBe('workshop');
    expect(nat.companies[0].laborMode).toBe('free');
    expect(nat.compensation).toBe(
      Math.round(f2.created.investedCapital * SOVIET_NATIONALIZATION_COMP) +
        Math.round(f3.created.investedCapital * SOVIET_NATIONALIZATION_COMP),
    );

    const sold = sellCompany(f1.companies, f1.created.uid);
    expect(sold.companies).toHaveLength(0);
    expect(sold.proceeds).toBe(Math.round(f1.created.investedCapital * COMPANY_SELL_RATIO));
  });

  it('结算管事加成、商会加成、1905 罢工停产与动乱期私兵镇压奴工骚动', () => {
    const mill = foundCompany([], 'textile_mill', 1900, 1, '王', () => 0.5).companies;
    const managed = assignCompanyManager(mill, mill[0].uid, 'child_1', '王长子');

    // 1905.05 自由用工纺织厂触发 3 个月罢工停产
    const strikeRes = settleMonthlyCompanies(
      {
        companies: managed,
        year: 1905,
        month: 5,
        privateTroops: 0,
        inChamber: false,
        livingAdultKinIds: new Set(['child_1']),
      },
      QUIET,
    );
    expect(strikeRes.companies[0].shutdownMonths).toBe(2);
    expect(strikeRes.netCashDelta).toBeLessThan(0);

    // 正常月份：商会 + 管事产生更高利润并返回管事 ID
    const normalRes = settleMonthlyCompanies(
      {
        companies: managed,
        year: 1900,
        month: 6,
        privateTroops: 0,
        inChamber: true,
        livingAdultKinIds: new Set(['child_1']),
      },
      () => 0.5,
    );
    expect(normalRes.taxableProfit).toBeGreaterThan(0);
    expect(normalRes.activeManagerIds).toEqual(['child_1']);

    // 动乱年份蓄奴工坊遇骚动：私兵 >= 5 自动镇压，无私兵停产且受损
    const slaveShop = setCompanyLaborMode(
      foundCompany([], 'workshop', 1880, 1, '李', () => 0.4).companies,
      foundCompany([], 'workshop', 1880, 1, '李', () => 0.4).created.uid,
      'slave',
      1880,
      1,
    );
    const shopUid = slaveShop.companies[0].uid;
    const customSlave = [{ ...slaveShop.companies[0], uid: shopUid, laborMode: 'slave' as const }];
    const withTroops = settleMonthlyCompanies(
      { companies: customSlave, year: 1880, month: 6, privateTroops: 5, inChamber: false, livingAdultKinIds: new Set() },
      () => 0.01,
    );
    // rng=0.01 triggers slave revolt AND fails bankruptcy check only if < baseFailMonthly (~0.0033)
    expect(withTroops.healthDamage).toBe(0);
    expect(withTroops.companies[0].shutdownMonths).toBe(0);

    const noTroops = settleMonthlyCompanies(
      { companies: customSlave, year: 1880, month: 6, privateTroops: 0, inChamber: false, livingAdultKinIds: new Set() },
      () => 0.01,
    );
    expect(noTroops.healthDamage).toBeGreaterThan(0);
    expect(noTroops.companies[0].shutdownMonths).toBe(1);
  });
});

describe('社团政党系统（org.ts）', () => {
  it('校验各组织入会门槛、单月捐助声望限次、商会内部情报与 1920 时代变局', () => {
    const baseCtx = {
      isRegistered: true,
      age: 22,
      classId: 'commoner' as const,
      reputation: 10,
      year: 1885,
      month: 1,
      inPrison: false,
      secretSocietyInvited: false,
      education: EMPTY_EDUCATION_STATE,
    };

    expect(canJoinOrg('chamber', EMPTY_ORG_STATE, baseCtx)).toEqual({ ok: false, reason: 'need_merchant' });
    expect(canJoinOrg('chamber', EMPTY_ORG_STATE, { ...baseCtx, classId: 'merchant' })).toEqual({ ok: true });
    expect(canJoinOrg('society', EMPTY_ORG_STATE, baseCtx)).toEqual({ ok: false, reason: 'need_secondary' });
    expect(
      canJoinOrg('society', EMPTY_ORG_STATE, { ...baseCtx, education: { ...EMPTY_EDUCATION_STATE, knowledge: 35 } }),
    ).toEqual({ ok: true });
    expect(canJoinOrg('eagle_society', EMPTY_ORG_STATE, baseCtx)).toEqual({
      ok: false,
      reason: 'need_reputation_or_invite',
    });
    expect(canJoinOrg('eagle_society', EMPTY_ORG_STATE, { ...baseCtx, secretSocietyInvited: true })).toEqual({
      ok: true,
    });
    expect(canJoinOrg('bolshevik', EMPTY_ORG_STATE, { ...baseCtx, year: 1917, classId: 'noble' })).toEqual({
      ok: false,
      reason: 'nobility_barred',
    });
    expect(canJoinOrg('bolshevik', EMPTY_ORG_STATE, { ...baseCtx, year: 1917, classId: 'commoner' })).toEqual({
      ok: true,
    });

    // 自愿捐助：同月仅首次增声望
    const eagle = joinOrg('eagle_society', 1885, 2);
    expect(isSecretSocietyMember(eagle.orgId)).toBe(true);
    const d1 = donateToOrg(eagle, 0, 1885, 2);
    expect(d1.repGain).toBe(1);
    const d2 = donateToOrg(d1.state, 1, 1885, 2);
    expect(d2.repGain).toBe(0);

    // 商会情报每月固定
    const tipA = chamberInsiderTip(INITIAL_STOCKS, 1885, 3);
    const tipB = chamberInsiderTip(INITIAL_STOCKS, 1885, 3);
    expect(tipA).toEqual(tipB);
    expect(tipA?.stockId).toBeTruthy();

    // 地下结社宪兵查捕：死士挡灾 vs 无死士入狱
    const savedRes = settleMonthlyOrg(
      {
        state: eagle,
        year: 1885,
        month: 4,
        cash: 10_000,
        inPrison: false,
        isEmpireFallMonth: false,
        retainers: { ...EMPTY_RETAINERS, swornGuards: 1 },
      },
      () => 0.001,
    );
    expect(savedRes.arrested).toBeNull();
    expect(savedRes.retainers.swornGuards).toBe(0);

    const jailedRes = settleMonthlyOrg(
      {
        state: eagle,
        year: 1885,
        month: 4,
        cash: 10_000,
        inPrison: false,
        isEmpireFallMonth: false,
        retainers: EMPTY_RETAINERS,
      },
      () => 0.001,
    );
    expect(jailedRes.arrested?.crime).toBe(CRIME_SECRET_SOCIETY);

    // 1920.02 帝国总商会解散，布尔什维克获功勋声望且免捕
    const chamberFall = settleMonthlyOrg(
      {
        state: joinOrg('chamber', 1885, 1),
        year: 1920,
        month: 2,
        cash: 100_000,
        inPrison: false,
        isEmpireFallMonth: true,
        retainers: EMPTY_RETAINERS,
      },
      QUIET,
    );
    expect(chamberFall.state.orgId).toBeNull();

    const bolshFall = settleMonthlyOrg(
      {
        state: joinOrg('bolshevik', 1917, 11),
        year: 1920,
        month: 2,
        cash: 100_000,
        inPrison: false,
        isEmpireFallMonth: true,
        retainers: EMPTY_RETAINERS,
      },
      () => 0.0001,
    );
    expect(bolshFall.state.orgId).toBe('bolshevik');
    expect(bolshFall.repDelta).toBe(BOLSHEVIK_1920_MERIT_REP);
    expect(bolshFall.arrested).toBeNull();
  });
});

describe('跨模块联动与月结闭环（Job / Stock / Historical / FamilyRank / MonthTick）', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('学历与专业联动求职门槛、月薪 1.15 倍津贴与证券开户资格', () => {
    const lawyerJob = JOB_POSITIONS.find((j) => j.id === 'j14')!;
    const baseJobCtx = {
      age: 24,
      currentJobId: null,
      inPrison: false,
      hasCriminalRecord: false,
      ownedLicenses: [],
      reputation: 40,
    };

    // 学识不足被拦
    expect(checkJobApplication(lawyerJob, { ...baseJobCtx, education: EMPTY_EDUCATION_STATE })).toEqual({
      ok: false,
      reason: 'need_knowledge',
      minKnowledge: 45,
    });

    // 高等在读拦截正式求职
    const higherStudying = enrollSchool(
      { ...EMPTY_EDUCATION_STATE, level: 'secondary', knowledge: 50 },
      schoolById('ibuin_baptist_univ')!,
      'law',
    );
    expect(checkJobApplication(lawyerJob, { ...baseJobCtx, education: higherStudying })).toEqual({
      ok: false,
      reason: 'enrolled_higher',
    });

    // 法学专业毕业免检学识并获 1.15 倍薪酬加成
    const lawGrad = {
      ...EMPTY_EDUCATION_STATE,
      level: 'higher' as const,
      knowledge: 30,
      major: 'law' as const,
      completedMajors: ['law' as const],
    };
    expect(checkJobApplication(lawyerJob, { ...baseJobCtx, education: lawGrad })).toEqual({ ok: true });
    expect(jobMajorSalaryMultiplier(lawyerJob, lawGrad)).toBe(MAJOR_SALARY_MULTIPLIER);

    // 金融学毕业解锁证券开户
    const finGrad = {
      ...EMPTY_EDUCATION_STATE,
      level: 'higher' as const,
      knowledge: 50,
      major: 'finance' as const,
      completedMajors: ['finance' as const],
    };
    const bg = findFinanceBackground(
      { jobIds: [], playerName: '测试玩家', familyMembers: [], education: finGrad },
      () => undefined,
    );
    expect(bg).toContain('金融');
  });

  it('社团政党联动历史大事件冒险成功率与 1917 苏维埃立场声望，企业估值计入家族资产', () => {
    const eagleEvent = historicalEventById('eagle_uprising_1880')!;
    const baseHistCtx = { age: 25, gender: '男', classId: 'middle', coins: 100_000 };
    // rng=0.45 低于 0.30 + 0.20（神鹰会加成），但高于基础 0.30
    expect(resolveHistoricalOption(eagleEvent, 'join_army', baseHistCtx, () => 0.45)?.succeeded).toBe(false);
    expect(
      resolveHistoricalOption(eagleEvent, 'join_army', { ...baseHistCtx, orgId: 'eagle_society' }, () => 0.45)?.succeeded,
    ).toBe(true);

    const indep1917 = historicalEventById('independence_1917')!;
    const res1917 = resolveHistoricalOption(indep1917, 'support_soviet', { ...baseHistCtx, orgId: 'bolshevik' }, QUIET);
    expect(res1917?.reputation).toBe(3 + BOLSHEVIK_1917_BONUS_REP);

    // 企业变现估值计入家族净资产
    const before = familyNetWorth(10_000, 0, 0);
    const shop = foundCompany([], 'workshop', 1880, 1, '陈', () => 0.5).companies;
    saveCompanies(shop);
    const after = familyNetWorth(10_000, 0, 0);
    expect(after - before).toBe(companiesValue(shop));
  });

  it('月度结算同时推进学业毕业、企业盈利计税、学会 1 月学识加成与 1920 国有化', () => {
    const commonerFam = {
      ...INITIAL_FAMILY_STATE,
      origin: { ...LEGACY_ORIGIN, classId: 'commoner', classLabel: '平民', isValentine: false },
    };
    const co = foundCompany([], 'trading_house', 1880, 1, '周', () => 0.2).companies;
    const finGrad = {
      ...EMPTY_EDUCATION_STATE,
      level: 'higher' as const,
      knowledge: 50,
      major: 'finance' as const,
      completedMajors: ['finance' as const],
    };
    const broker = JOB_POSITIONS.find((j) => j.id === 'j4')!;

    const r1 = advanceMonth(
      baseMonthInput({
        family: commonerFam,
        job: broker,
        education: finGrad,
        companies: co,
        orgState: joinOrg('society', 1885, 6),
      }),
      QUIET,
    );
    // 1 月北城格致学会学识 +2
    expect(r1.education?.knowledge).toBe(52);
    // 对口专业月薪加成生效，企业盈利为正并计入月度税基
    expect(r1.companies?.[0].totalProfit).toBeGreaterThan(0);
    expect(r1.taxState?.history.length).toBeGreaterThanOrEqual(1);

    // 1920.02 帝国覆亡：商行国有化、商会解散
    const r1920 = advanceMonth(
      baseMonthInput({
        year: 1920,
        month: 1,
        nextYear: 1920,
        nextMonth: 2,
        birthRegisteredYear: 1898,
        companies: co,
        orgState: joinOrg('chamber', 1900, 1),
      }),
      QUIET,
    );
    expect(r1920.sovietReform?.nationalizedCompanies).toBe(1);
    expect(r1920.sovietReform?.nationalizationCompensation).toBeGreaterThan(0);
    expect(r1920.companies).toHaveLength(0);
    expect(r1920.orgState?.orgId).toBeNull();
  });
});

describe('第二阶段三语文案英文无中文泄漏', () => {
  afterEach(async () => {
    await changeLanguage(DEFAULT_LANGUAGE);
    localStorage.clear();
  });

  it('英文环境下院校、专业、企业、社团、罪名与新增人生日志零中文残留', async () => {
    await changeLanguage('en');
    const cjk = /[\u4e00-\u9fff]/;

    for (const s of SCHOOLS) {
      const st = schoolText(s);
      expect(st.name, `school ${s.id}`).not.toMatch(cjk);
      expect(st.location, `school loc ${s.id}`).not.toMatch(cjk);
      expect(st.desc, `school desc ${s.id}`).not.toMatch(cjk);
    }
    for (const m of MAJORS) {
      expect(majorLabel(m)).not.toMatch(cjk);
    }
    for (const lvl of ['none', 'primary', 'secondary', 'higher'] as const) {
      expect(educationLevelLabel(lvl)).not.toMatch(cjk);
    }
    const gradSummary = educationSummaryText({
      ...EMPTY_EDUCATION_STATE,
      level: 'higher',
      knowledge: 60,
      almaMaterId: 'lse_london',
      major: 'finance',
      completedMajors: ['finance'],
    });
    expect(gradSummary).toBeTruthy();
    expect(gradSummary!).not.toMatch(cjk);

    for (const def of COMPANY_DEFS) {
      const dt = companyDefText(def);
      expect(dt.name, `company ${def.id}`).not.toMatch(cjk);
      expect(dt.desc, `company desc ${def.id}`).not.toMatch(cjk);
    }
    for (const org of ORGS) {
      const ot = orgText(org);
      expect(ot.name, `org ${org.id}`).not.toMatch(cjk);
      expect(ot.desc, `org desc ${org.id}`).not.toMatch(cjk);
      expect(ot.perks, `org perks ${org.id}`).not.toMatch(cjk);
    }
    expect(crimeLabel(CRIME_SECRET_SOCIETY)).not.toMatch(cjk);

    const tLog = i18n.getFixedT('en', 'log');
    const gradLog = resolveLifeLogText(
      {
        title: 'fallback',
        desc: 'fallback',
        i18n: {
          key: 'eduGraduated',
          params: { schoolId: 'lse_london', school: '伦敦政治经济学院', stage: 'higher', major: 'finance', knowledge: 60 },
        },
      },
      tLog,
    );
    expect(gradLog.title).not.toMatch(cjk);
    expect(gradLog.desc).not.toMatch(cjk);

    const orgLog = resolveLifeLogText(
      {
        title: 'fallback',
        desc: 'fallback',
        i18n: { key: 'orgArrested', params: { orgId: 'eagle_society', name: '阿米诺斯神鹰会', months: 3 } },
      },
      tLog,
    );
    expect(orgLog.title).not.toMatch(cjk);
    expect(orgLog.desc).not.toMatch(cjk);

    expect(companyDefById('workshop')).toBeTruthy();
  });
});

describe('贵族与皇族弃爵带兵投义分支', () => {
  afterEach(async () => {
    await changeLanguage(DEFAULT_LANGUAGE);
    localStorage.clear();
  });

  it('在 1880/1905/1917 历史节点为贵族与皇族提供弃爵带兵投义选项，并按带兵人数加成声望与胜率', () => {
    const ev1880 = historicalEventById('eagle_uprising_1880')!;
    const ev1905 = historicalEventById('revolution_1905')!;
    const ev1917 = historicalEventById('independence_1917')!;

    const royalCtx = { age: 25, gender: '男', classId: 'royal', coins: 500_000, privateTroops: 15 };
    const commonerCtx = { age: 25, gender: '男', classId: 'commoner', coins: 50_000, privateTroops: 0 };

    expect(historicalOptionsFor(ev1880, royalCtx).some((o) => o.id === 'renounce_join')).toBe(true);
    expect(historicalOptionsFor(ev1880, commonerCtx).some((o) => o.id === 'renounce_join')).toBe(false);
    expect(historicalOptionsFor(ev1905, royalCtx).some((o) => o.id === 'renounce_revolt')).toBe(true);
    expect(historicalOptionsFor(ev1917, royalCtx).some((o) => o.id === 'renounce_soviet')).toBe(true);

    // 1880 皇族带 15 名私兵弃爵投义：胜率提升至 0.35 + 0.45 = 0.80，声望 = 25 + 9 = 34
    const res1880 = resolveHistoricalOption(ev1880, 'renounce_join', royalCtx, () => 0.7);
    expect(res1880?.succeeded).toBe(true);
    expect(res1880?.reputation).toBe(renounceRepReward('royal', 15));
    expect(res1880?.reputation).toBe(RENOUNCE_REP_ROYAL + 9);
    expect(res1880?.grantSecretSociety).toBe(true);
    expect(res1880?.renounceTitle).toEqual({ fromClassId: 'royal', troopsCommitted: 15 });

    // 1905 失败仍记弃爵、给半数基础声望并保留入狱风险
    const nobleCtx = { age: 28, gender: '男', classId: 'noble', coins: 100_000, privateTroops: 5 };
    const res1905Fail = resolveHistoricalOption(ev1905, 'renounce_revolt', nobleCtx, () => 0.99);
    expect(res1905Fail?.succeeded).toBe(false);
    expect(res1905Fail?.jail?.months).toBe(6);
    expect(res1905Fail?.reputation).toBe(Math.round(RENOUNCE_REP_NOBLE * 0.5));
    expect(res1905Fail?.renounceTitle).toEqual({ fromClassId: 'noble', troopsCommitted: 5 });

    // 1917 弃爵投奔苏维埃
    const res1917 = resolveHistoricalOption(ev1917, 'renounce_soviet', royalCtx, QUIET);
    expect(res1917?.reputation).toBe(renounceRepReward('royal', 15));
    expect(res1917?.renounceTitle).toEqual({ fromClassId: 'royal', troopsCommitted: 15 });
  });

  it('社团页允许 1917 起贵族/皇族弃爵直入布尔什维克；1920.02 识别昔日弃爵档案免予旧贵族清算并予功勋声望', async () => {
    expect(
      canRenounceToJoinBolshevik(EMPTY_ORG_STATE, {
        isRegistered: true,
        age: 22,
        classId: 'royal',
        reputation: 60,
        year: 1917,
        month: 11,
        inPrison: false,
        secretSocietyInvited: false,
        education: EMPTY_EDUCATION_STATE,
      }),
    ).toBe(true);
    expect(
      canRenounceToJoinBolshevik(EMPTY_ORG_STATE, {
        isRegistered: true,
        age: 22,
        classId: 'commoner',
        reputation: 60,
        year: 1917,
        month: 11,
        inPrison: false,
        secretSocietyInvited: false,
        education: EMPTY_EDUCATION_STATE,
      }),
    ).toBe(false);

    const royalFam = {
      ...INITIAL_FAMILY_STATE,
      origin: { ...LEGACY_ORIGIN, classId: 'royal', classLabel: '皇族', surname: '纳海' },
    };
    const renounced = renounceTitleForRevolution(royalFam, 1880, 4, 20, 'eagle_uprising_1880');
    expect(renounced.changed).toBe(true);
    expect(renounced.state.origin?.classId).toBe('commoner');
    expect(renounced.state.renouncedTitle).toEqual({
      fromClassId: 'royal',
      year: 1880,
      month: 4,
      troopsCommitted: 20,
      source: 'eagle_uprising_1880',
    });

    // 1920.02 推进：不再记为降级清算，而是记为昔日弃爵嘉奖并额外获声望
    const r1920 = advanceMonth(
      baseMonthInput({
        year: 1920,
        month: 1,
        nextYear: 1920,
        nextMonth: 2,
        birthRegisteredYear: 1898,
        family: renounced.state,
      }),
      QUIET,
    );
    expect(r1920.sovietReform?.demotedFromClassId).toBeNull();
    expect(r1920.sovietReform?.renouncedHonored).toBe(true);
    expect(r1920.repDelta).toBeGreaterThanOrEqual(RENOUNCE_1920_MERIT_REP);
    expect(r1920.historicalRecord?.renouncedFromClassId).toBe('royal');
    expect(r1920.historicalRecord?.renouncedTroops).toBe(20);

    // 英文模式下 1920.02 弃爵嘉奖与弃爵日志均无中文残留
    await changeLanguage('en');
    const cjk = /[\u4e00-\u9fff]/;
    const tLog = i18n.getFixedT('en', 'log');
    const fallLogEntry = r1920.logs.find((l) => l[4]?.key === 'historicalEmpireFall');
    expect(fallLogEntry).toBeTruthy();
    const localizedFall = resolveLifeLogText({ title: fallLogEntry![1], desc: fallLogEntry![2], i18n: fallLogEntry![4] }, tLog);
    expect(localizedFall.title).not.toMatch(cjk);
    expect(localizedFall.desc).not.toMatch(cjk);
    expect(localizedFall.desc).toContain('1880');

    const renLog = resolveLifeLogText(
      { title: 'fallback', desc: 'fallback', i18n: { key: 'titleRenounced', params: { fromClassId: 'royal', troops: 20, rep: 37 } } },
      tLog,
    );
    expect(renLog.title).not.toMatch(cjk);
    expect(renLog.desc).not.toMatch(cjk);
  });
});
