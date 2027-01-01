// 父母零花钱结算：待业月份按父母实际月收入、年龄比例、好感度与亲缘系数发放。
// 22 岁及以上成年待业时零花减半并受月度上限约束，防止高阶层无业空转刷钱。

import type { ClassId } from './lineage';
import { buildFamilyMembers, FamilyState, FamilyViewParams } from './family';

/** 父母好感度需高于此值才会给零花 */
export const ALLOWANCE_MIN_AFFINITY = 30;
export const STEP_PARENT_FACTOR = 0.5;
export const ILLEGITIMATE_FACTOR = 0.5;
/** 满 22 岁仍待业时父母零花减半 */
export const ADULT_ALLOWANCE_AGE = 22;
export const ADULT_ALLOWANCE_FACTOR = 0.5;

/** 单亲每月零花上限（按出身阶层分层，避免高阶层无业无限滚雪球） */
export const ALLOWANCE_PARENT_CAP: Record<ClassId, number> = {
  slave: 0,
  beggar: 120,
  commoner: 400,
  modest: 800,
  middle: 2_000,
  merchant: 5_000,
  noble: 10_000,
  royal: 20_000,
};

/** 零花占父母月收入的比例（随年龄增长；22 岁及以上减半） */
export const allowanceRate = (age: number): number => {
  const base = age < 12 ? 0.03 : age < 16 ? 0.05 : 0.08;
  return age >= ADULT_ALLOWANCE_AGE ? base * ADULT_ALLOWANCE_FACTOR : base;
};

/** 父母职业 → 月收入（₽），与 1870 帝国新工资基准（1,100–9,500 ₽/月）对齐 */
export const PARENT_INCOME: Record<string, number> = {
  // 奴隶
  庄园奴工: 0, 织坊奴婢: 0, 马厩苦役: 0, 浆洗奴婢: 0, 矿场苦役: 0, 灶房奴婢: 0,
  // 乞丐
  街头乞讨: 180, 码头零工: 550, 拾荒: 250, 流浪卖艺: 350, 洗衣帮工: 420,
  // 平民
  纺织厂工人: 1_300, 纺织厂女工: 1_150, 佃农: 950, 农妇: 700, 搬运工: 1_200, 洗衣妇: 800, 矿工: 1_850, 帮佣: 900, 铁路工人: 1_550,
  // 小康
  杂货铺店主: 2_800, 裁缝: 2_200, 木匠师傅: 2_500, 小学教员: 2_100, 邮局书记员: 2_400, 织布作坊主: 3_400,
  小店主: 2_800, 工匠: 2_500, 书记员: 2_400, 教员: 2_100,
  // 中产
  医生: 6_200, 学堂教师: 3_600, 工程师: 5_400, 药剂师: 4_200, 律政士: 6_500, 商行账房: 3_800, 教师: 3_600,
  // 富商
  商行东家: 18_000, 商行女掌柜: 12_000, 银行家: 28_000, 慈善会董事: 9_500, 船运公司老板: 24_000, 珠宝店东家: 16_000,
  银行经理: 15_000, 船运商: 20_000,
  // 贵族
  世袭男爵: 45_000, 男爵夫人: 18_000, 宫廷侍从官: 32_000, 伯爵夫人: 20_000, 将军: 38_000, 贵族沙龙女主人: 14_000,
  宫廷官员: 30_000, 军官: 16_000, 庄园主: 42_000,
  // 皇族
  '亲王（纳海王朝宗室）': 180_000, 王妃: 80_000, 亲王: 180_000, 公主: 60_000, 宗室大臣: 120_000,
  // 瓦伦丁家族
  帝国前皇家首席工匠: 40_000, 高级机械总工程师: 18_000, 帝国医学院讲师: 7_500, 远洋商队船长: 10_000,
  // 配偶候选人的职业（继承后成为继承人的父母）
  裁缝铺店主: 2_800, 医院护理员: 1_900, 钟表匠: 3_000, 画师: 2_500, 纺织厂工头: 2_600, 报社编辑: 3_400,
};

/** 职业不在表中时按家族阶层估算 */
export const CLASS_PARENT_INCOME: Record<ClassId, number> = {
  slave: 0,
  beggar: 350,
  commoner: 1_300,
  modest: 2_600,
  middle: 5_200,
  merchant: 18_000,
  noble: 36_000,
  royal: 140_000,
};

export const parentIncome = (occupation: string, classId: string): number =>
  PARENT_INCOME[occupation] ?? CLASS_PARENT_INCOME[classId as ClassId] ?? CLASS_PARENT_INCOME.commoner;

export interface ParentInfo {
  name: string;
  relation: string;
  occupation: string;
  affinity: number;
  status: '在世' | '已故' | '远游';
  /** 当前实际月收入（有工作记录时；失业、退休为 0）；缺省时按职业名称估算 */
  income?: number;
}

export interface AllowancePart {
  name: string;
  relation: string;
  amount: number;
  /** 没给零花的原因 */
  reason?: string;
}

const isStepParent = (relation: string) => relation === '继母' || relation === '继父';

/** 计算本月父母给的零花 */
export const computeAllowance = (
  parents: ParentInfo[],
  age: number,
  classId: string,
  illegitimate = false,
): { total: number; parts: AllowancePart[] } => {
  const cap = ALLOWANCE_PARENT_CAP[classId as ClassId] ?? ALLOWANCE_PARENT_CAP.commoner;
  const parts: AllowancePart[] = parents
    .filter((p) => p.status !== '已故')
    .map((p) => {
      if (classId === 'slave') {
        return { name: p.name, relation: p.relation, amount: 0, reason: '身负奴籍，无力给付零花' };
      }
      if (p.affinity <= ALLOWANCE_MIN_AFFINITY) {
        return { name: p.name, relation: p.relation, amount: 0, reason: `好感度 ${p.affinity}% 不足 ${ALLOWANCE_MIN_AFFINITY}%` };
      }
      if (p.income === 0) {
        return { name: p.name, relation: p.relation, amount: 0, reason: `${p.occupation}，没有收入` };
      }
      const raw = Math.round(
        (p.income ?? parentIncome(p.occupation, classId)) *
          allowanceRate(age) *
          (p.affinity / 100) *
          (isStepParent(p.relation) ? STEP_PARENT_FACTOR : 1) *
          (illegitimate ? ILLEGITIMATE_FACTOR : 1),
      );
      const amount = Math.min(cap, raw);
      return { name: p.name, relation: p.relation, amount };
    });
  return { total: parts.reduce((s, p) => s + p.amount, 0), parts };
};

/** 按族谱中的父母（职业收入、好感度、是否在世）计算本月零花 */
export const familyAllowance = (family: FamilyState, view: FamilyViewParams, age: number, classId: string) => {
  const parents = buildFamilyMembers(family, view)
    .filter((m) => m.kin === 'parent' && !m.isPlayer)
    .map((m) => ({ name: m.name, relation: m.relation, occupation: m.occupation, affinity: m.affinity, status: m.status, income: m.income }));
  return computeAllowance(parents, age, classId, !!family.playerIllegitimate);
};
