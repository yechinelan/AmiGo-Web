// 教育学府系统（undefined.md 第 37–43 题）：
// 三级学制（学堂 3 年 → 中学 3 年 → 高等 3 年五专业）与学识属性，打通求职门槛、证券开户、医院八折与个人中心履历。

import { CURRENCY } from '../data/seasons';
import i18n from '../i18n';
import { adjustForCpi } from './cpi';
import type { ClassId } from './lineage';
import type { LifeLogI18n } from './lifeLog';
import { loadStored, saveStored } from './storage';
import { VISA_KEYS } from './visa';

/** 教育与学识状态本地存档键（个人属性：传承按年龄阶层补算，重置人生清空） */
export const EDUCATION_KEY = 'amigo_education';

export type EducationStage = 'primary' | 'secondary' | 'higher';
export type EducationLevel = 'none' | EducationStage;
export type MajorId = 'finance' | 'law' | 'medicine' | 'engineering' | 'language';
export type SchoolTier = 1 | 2 | 3;

export const MAJORS: readonly MajorId[] = ['finance', 'law', 'medicine', 'engineering', 'language'];

export const LEVEL_ORDER: readonly EducationLevel[] = ['none', 'primary', 'secondary', 'higher'];

export const LEVEL_KNOWLEDGE_FLOOR: Readonly<Record<EducationLevel, number>> = {
  none: 0,
  primary: 20,
  secondary: 35,
  higher: 50,
};

/** 首批重点院校要求的最低声望 */
export const TIER1_MIN_REPUTATION = 20;
/** 连续欠缴学费达到该月数后自动休学 */
export const UNPAID_DROP_MONTHS = 3;
/** 童工旁听累计达到该次数后获得「识字」学历与基础学识 */
export const AUDITOR_REQUIRED_SESSIONS = 6;
/** 童工每月在学堂外旁听成功概率 */
export const AUDITOR_MONTHLY_CHANCE = 0.2;
/** 医学专业毕业就医折扣倍率 */
export const MEDICINE_HOSPITAL_DISCOUNT = 0.8;
/** 对口高等专业岗位月薪津贴倍率 */
export const MAJOR_SALARY_MULTIPLIER = 1.15;

export interface SchoolDef {
  id: string;
  name: string;
  stage: EducationStage;
  location: string;
  /** 是否为出国留学院校（需先办理帝国护照） */
  abroad: boolean;
  minYear: number;
  tier: SchoolTier;
  /** 1870 基准月学费（按 CPI 折算） */
  baseTuition: number;
  /** 毕业所需累计在读月数 */
  durationMonths: number;
  /** 高等院校开设的专业 */
  majors?: readonly MajorId[];
  /** 毕业时附加健康奖励（如武备学校体魄训练） */
  graduateHealthBonus?: number;
  desc: string;
}

export interface ActiveEnrollment {
  schoolId: string;
  stage: EducationStage;
  major?: MajorId;
  monthsCompleted: number;
  monthsRequired: number;
  unpaidMonths: number;
}

export interface EducationState {
  level: EducationLevel;
  knowledge: number;
  almaMaterId: string | null;
  major: MajorId | null;
  completedMajors: MajorId[];
  enrollment: ActiveEnrollment | null;
  auditorCount: number;
}

export const EMPTY_EDUCATION_STATE: EducationState = {
  level: 'none',
  knowledge: 0,
  almaMaterId: null,
  major: null,
  completedMajors: [],
  enrollment: null,
  auditorCount: 0,
};

/** 帝国及同期欧俄院校目录（对齐 undefined.md 第 43 题并校准至 1870 基准物价） */
export const SCHOOLS: readonly SchoolDef[] = [
  // 学堂（8–15 岁可入读，毕业得「识字」，学识 ≥ 20）
  {
    id: 'amino_temple_school',
    name: '阿米诺寺经学堂',
    stage: 'primary',
    location: '本国 · 启明教经学网络',
    abroad: false,
    minYear: 1870,
    tier: 3,
    baseTuition: 40,
    durationMonths: 36,
    desc: '启明教依托阿米诺寺兴办的启蒙学堂，教授阿米诺斯语识字与日常算术。',
  },
  {
    id: 'orthodox_parish_school',
    name: '东正教教区小学',
    stage: 'primary',
    location: '本国 · 俄式教区',
    abroad: false,
    minYear: 1870,
    tier: 2,
    baseTuition: 120,
    durationMonths: 36,
    desc: '俄国教会在卡罗尼亚开办的教区小学，兼授基础俄语读写与算术。',
  },
  // 中学（12–22 岁可入读，毕业得「中学」，学识 ≥ 35）
  {
    id: 'ibuin_christian_school',
    name: '伊布因基督教学校',
    stage: 'secondary',
    location: '本国 · 伊布因',
    abroad: false,
    minYear: 1901,
    tier: 2,
    baseTuition: 320,
    durationMonths: 36,
    desc: '1901 年由达维代在伊布因创立的新式学校，讲授近代文理与外语。',
  },
  {
    id: 'tashkent_gymnasium',
    name: '塔什干男子中学',
    stage: 'secondary',
    location: '俄属突厥斯坦 · 塔什干',
    abroad: true,
    minYear: 1876,
    tier: 2,
    baseTuition: 480,
    durationMonths: 36,
    desc: '中亚就近的俄式文理中学，为报考沙俄帝国大学打下扎实基础。',
  },
  {
    id: 'kazan_first_gymnasium',
    name: '喀山第一中学',
    stage: 'secondary',
    location: '俄罗斯 · 喀山',
    abroad: true,
    minYear: 1870,
    tier: 1,
    baseTuition: 800,
    durationMonths: 36,
    desc: '创办于 1758 年的老牌文理中学，名师云集，声望卓著。',
  },
  {
    id: 'orenburg_cadet_school',
    name: '奥伦堡武备学校',
    stage: 'secondary',
    location: '俄罗斯 · 奥伦堡',
    abroad: true,
    minYear: 1870,
    tier: 2,
    baseTuition: 420,
    durationMonths: 36,
    graduateHealthBonus: 5,
    desc: '沙俄边防武备学堂，严苛操练体魄与算学，毕业时健康额外 +5。',
  },
  // 高等学府（16 岁起可入读，毕业得「高等（专业）」，学识 ≥ 50）
  {
    id: 'ibuin_baptist_univ',
    name: '伊布因浸会大学',
    stage: 'higher',
    location: '本国 · 伊布因',
    abroad: false,
    minYear: 1901,
    tier: 3,
    baseTuition: 1_000,
    durationMonths: 36,
    majors: ['language', 'law'],
    desc: '本国高等学府，设语言学与法学讲席，学费平实且无需出境。',
  },
  {
    id: 'kazan_imperial_univ',
    name: '喀山帝国大学',
    stage: 'higher',
    location: '俄罗斯 · 喀山',
    abroad: true,
    minYear: 1870,
    tier: 2,
    baseTuition: 2_000,
    durationMonths: 36,
    majors: ['medicine', 'law', 'language'],
    desc: '伏尔加河畔名校，以东方语言学、法学与临床医学享誉中亚。',
  },
  {
    id: 'spb_mining_inst',
    name: '圣彼得堡矿业学院',
    stage: 'higher',
    location: '俄罗斯 · 圣彼得堡',
    abroad: true,
    minYear: 1870,
    tier: 2,
    baseTuition: 2_400,
    durationMonths: 36,
    majors: ['engineering'],
    desc: '帝国工业工程重镇，精研采矿、机械与蒸汽动力工程。',
  },
  {
    id: 'moscow_commercial_inst',
    name: '莫斯科商业学院',
    stage: 'higher',
    location: '俄罗斯 · 莫斯科',
    abroad: true,
    minYear: 1907,
    tier: 2,
    baseTuition: 2_600,
    durationMonths: 36,
    majors: ['finance'],
    desc: '专注近代金融会计、银行信用与证券交易实务的新式商学院。',
  },
  {
    id: 'moscow_imperial_univ',
    name: '莫斯科帝国大学',
    stage: 'higher',
    location: '俄罗斯 · 莫斯科',
    abroad: true,
    minYear: 1870,
    tier: 1,
    baseTuition: 3_800,
    durationMonths: 36,
    majors: ['medicine', 'law', 'finance'],
    desc: '俄国顶尖综合学府，医学、法政与财政金融科系人才辈出。',
  },
  {
    id: 'spb_imperial_univ',
    name: '圣彼得堡帝国大学',
    stage: 'higher',
    location: '俄罗斯 · 圣彼得堡',
    abroad: true,
    minYear: 1870,
    tier: 1,
    baseTuition: 3_800,
    durationMonths: 36,
    majors: ['law', 'language', 'finance'],
    desc: '帝国首都名校，外交语言、帝国法理与金融政策研究首屈一指。',
  },
  {
    id: 'eth_zurich',
    name: '苏黎世联邦理工学院',
    stage: 'higher',
    location: '瑞士 · 苏黎世',
    abroad: true,
    minYear: 1870,
    tier: 1,
    baseTuition: 5_500,
    durationMonths: 36,
    majors: ['engineering'],
    desc: '欧洲大陆工程殿堂，水电机械与精密制造学术声望冠绝一时。',
  },
  {
    id: 'lse_london',
    name: '伦敦政治经济学院',
    stage: 'higher',
    location: '英国 · 伦敦',
    abroad: true,
    minYear: 1895,
    tier: 1,
    baseTuition: 6_000,
    durationMonths: 36,
    majors: ['finance', 'law'],
    desc: '泰晤士河畔金融与法政名校，深谙国际贸易与资本市场运作。',
  },
];

export const schoolById = (id: string | null | undefined): SchoolDef | undefined =>
  id ? SCHOOLS.find((s) => s.id === id) : undefined;

export const schoolsForStage = (stage: EducationStage, year: number): SchoolDef[] =>
  SCHOOLS.filter((s) => s.stage === stage && year >= s.minYear);

export const levelRank = (level: EducationLevel): number => LEVEL_ORDER.indexOf(level);

const isValidMajor = (v: unknown): v is MajorId => typeof v === 'string' && (MAJORS as readonly string[]).includes(v);

const isValidLevel = (v: unknown): v is EducationLevel =>
  typeof v === 'string' && (LEVEL_ORDER as readonly string[]).includes(v);

/** 规范化存档中的教育状态 */
export const sanitizeEducation = (raw: unknown): EducationState => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_EDUCATION_STATE };
  }
  const obj = raw as Partial<EducationState>;
  const level = isValidLevel(obj.level) ? obj.level : 'none';
  const knowledge =
    typeof obj.knowledge === 'number' && Number.isFinite(obj.knowledge)
      ? Math.max(0, Math.min(100, Math.floor(obj.knowledge)))
      : LEVEL_KNOWLEDGE_FLOOR[level];
  const almaMaterId = typeof obj.almaMaterId === 'string' && schoolById(obj.almaMaterId) ? obj.almaMaterId : null;
  const major = isValidMajor(obj.major) ? obj.major : null;
  const completedMajors = Array.isArray(obj.completedMajors)
    ? [...new Set(obj.completedMajors.filter(isValidMajor))]
    : major
      ? [major]
      : [];
  let enrollment: ActiveEnrollment | null = null;
  if (obj.enrollment && typeof obj.enrollment === 'object') {
    const e = obj.enrollment as Partial<ActiveEnrollment>;
    const school = schoolById(e.schoolId);
    if (school && typeof e.monthsCompleted === 'number' && e.monthsCompleted >= 0) {
      enrollment = {
        schoolId: school.id,
        stage: school.stage,
        ...(isValidMajor(e.major) ? { major: e.major } : {}),
        monthsCompleted: Math.floor(e.monthsCompleted),
        monthsRequired: school.durationMonths,
        unpaidMonths: typeof e.unpaidMonths === 'number' && e.unpaidMonths >= 0 ? Math.floor(e.unpaidMonths) : 0,
      };
    }
  }
  const auditorCount =
    typeof obj.auditorCount === 'number' && Number.isFinite(obj.auditorCount) && obj.auditorCount >= 0
      ? Math.floor(obj.auditorCount)
      : 0;
  return { level, knowledge, almaMaterId, major, completedMajors, enrollment, auditorCount };
};

export const loadEducation = (): EducationState => sanitizeEducation(loadStored<unknown>(EDUCATION_KEY, EMPTY_EDUCATION_STATE));

export const saveEducation = (state: EducationState): void => saveStored(EDUCATION_KEY, state);

/** 判断本地是否已申领有效帝国护照（用于海外留学门槛校验） */
export const hasIssuedPassport = (): boolean => {
  try {
    const raw =
      localStorage.getItem(VISA_KEYS.passport) || localStorage.getItem(VISA_KEYS.passportLegacy);
    if (!raw) {
      return false;
    }
    const parsed = JSON.parse(raw) as { issued?: boolean };
    return parsed?.issued === true;
  } catch (err) {
    console.warn('[教育] 读取护照状态失败', err);
    return false;
  }
};

/** 计算某院校在当月物价指数下的实际月学费（学会会员读高等学府享九折） */
export const tuitionForSchool = (
  school: SchoolDef,
  year: number,
  month = 1,
  discountRatio = 0,
): number => {
  const factor = Math.max(0.5, 1 - Math.max(0, discountRatio));
  return adjustForCpi(Math.round(school.baseTuition * factor), year, month);
};

/** 未满 18 岁、有在世父母且家境达小康及以上时，父母承担本国学堂与中学学费 */
export const parentsCoverTuition = (
  school: SchoolDef,
  age: number,
  classId: ClassId,
  hasLivingParent: boolean,
): boolean => {
  if (age >= 18 || !hasLivingParent || school.abroad || school.stage === 'higher') {
    return false;
  }
  return classId !== 'slave' && classId !== 'beggar' && classId !== 'commoner';
};

export interface EnrollContext {
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  reputation: number;
  year: number;
  month: number;
  coins: number;
  inPrison: boolean;
  inMilitaryService: boolean;
  hasPassport: boolean;
  hasLivingParent: boolean;
  hasFormalJob: boolean;
  hasChildJob: boolean;
}

export type EnrollCheck =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'unregistered'
        | 'enslaved'
        | 'beggar_no_primary'
        | 'in_prison'
        | 'in_military'
        | 'already_enrolled'
        | 'not_founded'
        | 'age_range'
        | 'need_prereq'
        | 'need_reputation'
        | 'need_passport'
        | 'need_major'
        | 'already_graduated_stage'
        | 'has_job'
        | 'has_child_job'
        | 'insufficient_cash';
      needed?: number;
    };

/** 校验当前角色是否满足报读指定院校及专业的全部条件 */
export const canEnrollSchool = (
  school: SchoolDef,
  state: EducationState,
  ctx: EnrollContext,
  major?: MajorId,
  tuitionDiscount = 0,
): EnrollCheck => {
  if (!ctx.isRegistered) {
    return { ok: false, reason: 'unregistered' };
  }
  if (ctx.classId === 'slave') {
    return { ok: false, reason: 'enslaved' };
  }
  if (ctx.inPrison) {
    return { ok: false, reason: 'in_prison' };
  }
  if (ctx.inMilitaryService) {
    return { ok: false, reason: 'in_military' };
  }
  if (state.enrollment) {
    return { ok: false, reason: 'already_enrolled' };
  }
  if (ctx.year < school.minYear) {
    return { ok: false, reason: 'not_founded' };
  }
  if (ctx.classId === 'beggar' && school.stage === 'primary') {
    return { ok: false, reason: 'beggar_no_primary' };
  }
  if (school.stage === 'primary') {
    if (levelRank(state.level) >= levelRank('primary')) {
      return { ok: false, reason: 'already_graduated_stage' };
    }
    if (ctx.age < 8 || ctx.age > 15) {
      return { ok: false, reason: 'age_range' };
    }
    if (ctx.hasChildJob) {
      return { ok: false, reason: 'has_child_job' };
    }
  } else if (school.stage === 'secondary') {
    if (levelRank(state.level) >= levelRank('secondary')) {
      return { ok: false, reason: 'already_graduated_stage' };
    }
    if (ctx.age < 12 || ctx.age > 22) {
      return { ok: false, reason: 'age_range' };
    }
    if (levelRank(state.level) < levelRank('primary') && state.knowledge < LEVEL_KNOWLEDGE_FLOOR.primary) {
      return { ok: false, reason: 'need_prereq' };
    }
    if (ctx.hasChildJob) {
      return { ok: false, reason: 'has_child_job' };
    }
  } else {
    if (ctx.age < 16) {
      return { ok: false, reason: 'age_range' };
    }
    if (levelRank(state.level) < levelRank('secondary') && state.knowledge < LEVEL_KNOWLEDGE_FLOOR.secondary) {
      return { ok: false, reason: 'need_prereq' };
    }
    if (!major || !school.majors?.includes(major)) {
      return { ok: false, reason: 'need_major' };
    }
    if (state.completedMajors.includes(major)) {
      return { ok: false, reason: 'already_graduated_stage' };
    }
    if (ctx.hasFormalJob) {
      return { ok: false, reason: 'has_job' };
    }
  }
  if (school.tier === 1 && ctx.reputation < TIER1_MIN_REPUTATION) {
    return { ok: false, reason: 'need_reputation', needed: TIER1_MIN_REPUTATION };
  }
  if (school.abroad && !ctx.hasPassport) {
    return { ok: false, reason: 'need_passport' };
  }
  const parentPaid = parentsCoverTuition(school, ctx.age, ctx.classId, ctx.hasLivingParent);
  if (!parentPaid) {
    const firstMonthTuition = tuitionForSchool(school, ctx.year, ctx.month, school.stage === 'higher' ? tuitionDiscount : 0);
    if (ctx.coins < firstMonthTuition) {
      return { ok: false, reason: 'insufficient_cash', needed: firstMonthTuition };
    }
  }
  return { ok: true };
};

/** 报名入学，写入当前在读记录 */
export const enrollSchool = (
  state: EducationState,
  school: SchoolDef,
  major?: MajorId,
): EducationState => ({
  ...state,
  enrollment: {
    schoolId: school.id,
    stage: school.stage,
    ...(school.stage === 'higher' && major ? { major } : {}),
    monthsCompleted: 0,
    monthsRequired: school.durationMonths,
    unpaidMonths: 0,
  },
});

/** 主动休学或退学（保留已累积学识与既有学历） */
export const dropEnrollment = (state: EducationState): EducationState => ({
  ...state,
  enrollment: null,
});

export interface MonthlyEducationInput {
  state: EducationState;
  age: number;
  classId: ClassId;
  year: number;
  month: number;
  cash: number;
  inPrison: boolean;
  inMilitaryService: boolean;
  hasLivingParent: boolean;
  hasChildJob: boolean;
  /** 学会等组织提供的高等学府学费减免比例（如 0.1） */
  higherTuitionDiscount?: number;
}

export interface MonthlyEducationResult {
  state: EducationState;
  tuitionPaid: number;
  healthBonus: number;
  graduated: boolean;
  auditorLiteracyEarned: boolean;
  notes: string[];
  logs: Array<[string, string, LifeLogI18n]>;
}

/** 每月结算学业进度、学费扣缴、毕业授证与童工旁听生识字事件 */
export const settleMonthlyEducation = (
  input: MonthlyEducationInput,
  rng: () => number = Math.random,
): MonthlyEducationResult => {
  const { state, age, classId, year, month, cash, inPrison, inMilitaryService, hasLivingParent, hasChildJob } = input;
  const notes: string[] = [];
  const logs: Array<[string, string, LifeLogI18n]> = [];
  let next: EducationState = { ...state };
  let tuitionPaid = 0;
  let healthBonus = 0;
  let graduated = false;
  let auditorLiteracyEarned = false;

  // 1. 童工「旁听生」逆袭通道：无学历且做童工时，每月有机会在学堂窗外旁听，累计 6 次获「识字」学历
  if (hasChildJob && next.level === 'none' && !next.enrollment && !inPrison && !inMilitaryService) {
    if (rng() < AUDITOR_MONTHLY_CHANCE) {
      const nextCount = next.auditorCount + 1;
      const gainedKnowledge = Math.min(LEVEL_KNOWLEDGE_FLOOR.primary, next.knowledge + 3);
      if (nextCount >= AUDITOR_REQUIRED_SESSIONS) {
        next = {
          ...next,
          level: 'primary',
          knowledge: Math.max(LEVEL_KNOWLEDGE_FLOOR.primary, gainedKnowledge),
          auditorCount: nextCount,
        };
        auditorLiteracyEarned = true;
        notes.push(i18n.t('education:notes.auditorGraduated'));
        logs.push([
          '旁听成才：习得识字',
          '做童工之余坚持在学堂窗外旁听，终于通晓读写算术，获得「识字」学历。',
          { key: 'eduAuditorLiteracy' },
        ]);
      } else {
        next = { ...next, knowledge: gainedKnowledge, auditorCount: nextCount };
        notes.push(
          i18n.t('education:notes.auditorProgress', {
            done: nextCount,
            total: AUDITOR_REQUIRED_SESSIONS,
          }),
        );
      }
    }
  }

  // 2. 在读学业月结
  if (!next.enrollment) {
    return { state: next, tuitionPaid, healthBonus, graduated, auditorLiteracyEarned, notes, logs };
  }
  const school = schoolById(next.enrollment.schoolId);
  if (!school) {
    return {
      state: { ...next, enrollment: null },
      tuitionPaid,
      healthBonus,
      graduated,
      auditorLiteracyEarned,
      notes,
      logs,
    };
  }
  // 狱中、服役或沦为奴籍暂停学业
  if (inPrison || inMilitaryService || classId === 'slave') {
    return { state: next, tuitionPaid, healthBonus, graduated, auditorLiteracyEarned, notes, logs };
  }

  const parentPaid = parentsCoverTuition(school, age, classId, hasLivingParent);
  const due = parentPaid
    ? 0
    : tuitionForSchool(school, year, month, school.stage === 'higher' ? (input.higherTuitionDiscount ?? 0) : 0);

  if (due > 0 && cash < due) {
    const unpaid = next.enrollment.unpaidMonths + 1;
    if (unpaid >= UNPAID_DROP_MONTHS) {
      next = { ...next, enrollment: null };
      notes.push(i18n.t('education:notes.droppedUnpaid', { school: schoolText(school).name }));
      logs.push([
        `因欠缴学费休学`,
        `连续 ${UNPAID_DROP_MONTHS} 个月无力支付${school.name}学费，被迫暂时休学。`,
        { key: 'eduDroppedUnpaid', params: { schoolId: school.id, school: school.name, months: UNPAID_DROP_MONTHS } },
      ]);
      return { state: next, tuitionPaid, healthBonus, graduated, auditorLiteracyEarned, notes, logs };
    }
    next = {
      ...next,
      enrollment: { ...next.enrollment, unpaidMonths: unpaid },
    };
    notes.push(
      i18n.t('education:notes.tuitionUnpaid', {
        amount: due.toLocaleString(),
        symbol: CURRENCY.symbol,
        count: unpaid,
        limit: UNPAID_DROP_MONTHS,
      }),
    );
    return { state: next, tuitionPaid, healthBonus, graduated, auditorLiteracyEarned, notes, logs };
  }

  tuitionPaid = due;
  const completed = next.enrollment.monthsCompleted + 1;
  const knowledgeGain = completed % 2 === 0 ? 1 : 0;
  let nextKnowledge = Math.min(100, next.knowledge + knowledgeGain);

  if (completed >= next.enrollment.monthsRequired) {
    const nextLevel: EducationLevel =
      levelRank(school.stage) > levelRank(next.level) ? school.stage : next.level;
    nextKnowledge = Math.max(nextKnowledge, LEVEL_KNOWLEDGE_FLOOR[school.stage]);
    const major = next.enrollment.major ?? next.major;
    const completedMajors =
      next.enrollment.major && !next.completedMajors.includes(next.enrollment.major)
        ? [...next.completedMajors, next.enrollment.major]
        : next.completedMajors;
    healthBonus = school.graduateHealthBonus ?? 0;
    next = {
      ...next,
      level: nextLevel,
      knowledge: nextKnowledge,
      almaMaterId: school.id,
      major,
      completedMajors,
      enrollment: null,
    };
    graduated = true;
    const st = schoolText(school);
    const majorSuffix =
      next.major && school.stage === 'higher'
        ? i18n.t('education:majorParen', { major: majorLabel(next.major) })
        : '';
    notes.push(i18n.t('education:notes.graduated', { school: st.name, major: majorSuffix }));
    logs.push([
      `毕业于${school.name}`,
      `顺利完成${school.name}${majorSuffix}学业，学识达到 ${nextKnowledge}。`,
      {
        key: 'eduGraduated',
        params: {
          schoolId: school.id,
          school: school.name,
          stage: school.stage,
          major: next.major ?? '',
          majorSuffix,
          knowledge: nextKnowledge,
        },
      },
    ]);
  } else {
    next = {
      ...next,
      knowledge: nextKnowledge,
      enrollment: {
        ...next.enrollment,
        monthsCompleted: completed,
        unpaidMonths: 0,
      },
    };
    if (tuitionPaid > 0) {
      notes.push(i18n.t('education:notes.tuitionPaid', { amount: tuitionPaid.toLocaleString() }));
    }
  }

  return { state: next, tuitionPaid, healthBonus, graduated, auditorLiteracyEarned, notes, logs };
};

/** 家族传承时按新继承人的年龄与阶层补算合理初始学历（第 42 题） */
export const inferHeirEducation = (age: number, classId: ClassId): EducationState => {
  if (classId === 'slave' || classId === 'beggar') {
    return { ...EMPTY_EDUCATION_STATE };
  }
  if (age >= 16) {
    if (classId === 'middle' || classId === 'merchant' || classId === 'noble' || classId === 'royal') {
      return {
        ...EMPTY_EDUCATION_STATE,
        level: 'secondary',
        knowledge: LEVEL_KNOWLEDGE_FLOOR.secondary,
        almaMaterId: 'tashkent_gymnasium',
      };
    }
    return {
      ...EMPTY_EDUCATION_STATE,
      level: 'primary',
      knowledge: LEVEL_KNOWLEDGE_FLOOR.primary,
      almaMaterId: 'amino_temple_school',
    };
  }
  if (age >= 12 && classId !== 'commoner') {
    return {
      ...EMPTY_EDUCATION_STATE,
      level: 'primary',
      knowledge: LEVEL_KNOWLEDGE_FLOOR.primary,
      almaMaterId: 'amino_temple_school',
    };
  }
  return { ...EMPTY_EDUCATION_STATE };
};

export const hasCompletedMajor = (state: EducationState | null | undefined, major: MajorId): boolean =>
  Boolean(state && (state.major === major || state.completedMajors.includes(major)));

export const hasFinanceDegree = (state: EducationState | null | undefined): boolean =>
  hasCompletedMajor(state, 'finance');

export const hasMedicineDegree = (state: EducationState | null | undefined): boolean =>
  hasCompletedMajor(state, 'medicine');

/** 返回当前语言下的学历层级标签 */
export const educationLevelLabel = (level: EducationLevel): string =>
  i18n.t(`education:levels.${level}` as never, { defaultValue: level }) as string;

/** 返回当前语言下的高等专业名称 */
export const majorLabel = (major: MajorId): string =>
  i18n.t(`education:majors.${major}` as never, { defaultValue: major }) as string;

/** 返回当前语言下的院校名称、地点与简介 */
export const schoolText = (school: SchoolDef): { name: string; location: string; desc: string } => {
  const tr = i18n.t.bind(i18n) as unknown as (key: string, opts?: Record<string, unknown>) => string;
  return {
    name: tr(`education:schools.${school.id}.name`, { defaultValue: school.name }),
    location: tr(`education:schools.${school.id}.location`, { defaultValue: school.location }),
    desc: tr(`education:schools.${school.id}.desc`, { defaultValue: school.desc }),
  };
};

/** 个人中心展示用的学历与毕业院校摘要 */
export const educationSummaryText = (state: EducationState): string | null => {
  const school = schoolById(state.almaMaterId);
  if (state.enrollment) {
    const cur = schoolById(state.enrollment.schoolId);
    const curName = cur ? schoolText(cur).name : state.enrollment.schoolId;
    const majorPart = state.enrollment.major ? ` · ${majorLabel(state.enrollment.major)}` : '';
    return i18n.t('education:summary.enrolled', {
      school: curName,
      major: majorPart,
      done: state.enrollment.monthsCompleted,
      total: state.enrollment.monthsRequired,
      knowledge: state.knowledge,
    });
  }
  if (state.level === 'none') {
    return null;
  }
  const lvl = educationLevelLabel(state.level);
  const majorPart =
    state.level === 'higher' && state.major
      ? i18n.t('education:majorParen', { major: majorLabel(state.major) })
      : '';
  const schoolPart = school ? ` · ${schoolText(school).name}` : '';
  return i18n.t('education:summary.graduated', {
    level: `${lvl}${majorPart}`,
    school: schoolPart,
    knowledge: state.knowledge,
  });
};
