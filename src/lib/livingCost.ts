// 阶层生活开销与家庭抚养费结算：按社会阶层、家庭赡养人口、物价指数与家奴/仆从抵扣计算当月支出。
// 付不起时扣减声望并在极端赤贫时损耗健康，避免无底线透支。

import type { ClassId } from './lineage';
import { adjustForCpi } from './cpi';
import { ADULT_AGE } from './monthly';

/** 1870 年基准下的各阶层月度体面生活开销（₽） */
export const CLASS_LIVING_COST: Record<ClassId, number> = {
  slave: 0,
  beggar: 80,
  commoner: 450,
  modest: 1_100,
  middle: 2_800,
  merchant: 5_000,
  noble: 22_000,
  royal: 65_000,
};

/** 结婚礼金与置办费用（按阶层分级，1870 基准） */
export const CLASS_MARRIAGE_FEE: Record<ClassId, number> = {
  slave: 500,
  beggar: 500,
  commoner: 1_000,
  modest: 2_500,
  middle: 6_000,
  merchant: 18_000,
  noble: 45_000,
  royal: 100_000,
};

/** 无业配偶附加生活费比例 */
export const IDLE_SPOUSE_COST_RATIO = 0.35;
/** 在职配偶共同持家附加比例 */
export const WORKING_SPOUSE_COST_RATIO = 0.1;
/** 每名未成年子女（<16 岁）附加生活费比例 */
export const MINOR_CHILD_COST_RATIO = 0.2;
/** 计入家庭抚养费的未成年子女年龄上限（不含） */
export const DEPENDENT_CHILD_MAX_AGE = 16;

/** 全职高等学府在读期间仍由在世父母承担基本生活费的年龄上限（不含） */
export const STUDENT_DEPENDENT_MAX_AGE = 25;

/** 家奴每人抵扣的体面生活费比例及上限 */
export const DOMESTIC_SLAVE_COST_DISCOUNT = 0.12;
export const DOMESTIC_SLAVE_MAX_DISCOUNT = 0.48;
/** 自由雇佣仆从每人抵扣的体面生活费比例及上限 */
export const HIRED_SERVANT_COST_DISCOUNT = 0.15;
export const HIRED_SERVANT_MAX_DISCOUNT = 0.45;
/** 家奴与仆从合计最高抵扣比例（保留最低刚性开销） */
export const TOTAL_SERVICE_MAX_DISCOUNT = 0.6;

/** 极端赤贫阈值（低于此实际支付额时触发营养不良健康扣减） */
export const DESTITUTE_THRESHOLD_BASE = 80;

/** 返回当前阶层与年代对应的结婚置办费用 */
export const marriageCostForClass = (classId: string, year = 1870, month = 1): number => {
  const base = CLASS_MARRIAGE_FEE[classId as ClassId] ?? CLASS_MARRIAGE_FEE.commoner;
  return adjustForCpi(base, year, month);
};

/** 月度生活成本计算输入 */
export interface LivingCostInput {
  classId: string;
  age: number;
  year: number;
  month: number;
  /** 未成年时是否有在世父母承担生活费 */
  hasLivingParent: boolean;
  /** 是否有在世配偶 */
  hasSpouse: boolean;
  /** 配偶当前是否在职有收入 */
  spouseEmployed: boolean;
  /** 在世未成年（<16 岁）子女人数 */
  minorChildrenCount: number;
  /** 家中家奴人数 */
  domesticSlaves?: number;
  /** 家中雇佣自由仆从人数 */
  hiredServants?: number;
  /** 自有农场主粮口粮抵扣比例（最高 25%） */
  farmGrainDiscountRate?: number;
  /** 是否正处于全职高等学府在读（未满 25 岁且有在世父母时由父母承担基础生活费） */
  enrolledHigher?: boolean;
}

/** 月度生活成本拆解结果 */
export interface LivingCostBreakdown {
  baseCost: number;
  spouseCost: number;
  childrenCost: number;
  grossCost: number;
  serviceDiscountRate: number;
  serviceDiscountAmount: number;
  farmGrainDiscountRate: number;
  farmGrainDiscountAmount: number;
  totalCost: number;
  coveredByParents: boolean;
}

/** 计算指定月份应承担的阶层生活费与家庭抚养费明细 */
export const calculateLivingCost = (input: LivingCostInput): LivingCostBreakdown => {
  const classBase = CLASS_LIVING_COST[input.classId as ClassId] ?? CLASS_LIVING_COST.commoner;
  if (classBase <= 0) {
    return {
      baseCost: 0,
      spouseCost: 0,
      childrenCost: 0,
      grossCost: 0,
      serviceDiscountRate: 0,
      serviceDiscountAmount: 0,
      farmGrainDiscountRate: 0,
      farmGrainDiscountAmount: 0,
      totalCost: 0,
      coveredByParents: false,
    };
  }

  // 未满 18 岁或 25 岁以下全职高等学府在读、且有在世父母照料时，基础生活费由父母承担
  const dependentStudent = Boolean(input.enrolledHigher) && input.age < STUDENT_DEPENDENT_MAX_AGE;
  if ((input.age < ADULT_AGE || dependentStudent) && input.hasLivingParent) {
    return {
      baseCost: 0,
      spouseCost: 0,
      childrenCost: 0,
      grossCost: 0,
      serviceDiscountRate: 0,
      serviceDiscountAmount: 0,
      farmGrainDiscountRate: 0,
      farmGrainDiscountAmount: 0,
      totalCost: 0,
      coveredByParents: true,
    };
  }

  const baseCost = adjustForCpi(classBase, input.year, input.month);
  const spouseRatio = input.hasSpouse
    ? (input.spouseEmployed ? WORKING_SPOUSE_COST_RATIO : IDLE_SPOUSE_COST_RATIO)
    : 0;
  const spouseCost = Math.round(baseCost * spouseRatio);
  const childrenCost = Math.round(baseCost * Math.max(0, input.minorChildrenCount) * MINOR_CHILD_COST_RATIO);
  const grossCost = baseCost + spouseCost + childrenCost;

  const slaveDiscount = Math.min(
    DOMESTIC_SLAVE_MAX_DISCOUNT,
    Math.max(0, input.domesticSlaves ?? 0) * DOMESTIC_SLAVE_COST_DISCOUNT,
  );
  const servantDiscount = Math.min(
    HIRED_SERVANT_MAX_DISCOUNT,
    Math.max(0, input.hiredServants ?? 0) * HIRED_SERVANT_COST_DISCOUNT,
  );
  const serviceDiscountRate = Math.min(TOTAL_SERVICE_MAX_DISCOUNT, slaveDiscount + servantDiscount);
  const serviceDiscountAmount = Math.round(grossCost * serviceDiscountRate);
  const farmGrainDiscountRate = Math.min(0.25, Math.max(0, input.farmGrainDiscountRate ?? 0));
  const afterService = Math.max(0, grossCost - serviceDiscountAmount);
  const farmGrainDiscountAmount = Math.round(afterService * farmGrainDiscountRate);
  const totalCost = Math.max(0, afterService - farmGrainDiscountAmount);

  return {
    baseCost,
    spouseCost,
    childrenCost,
    grossCost,
    serviceDiscountRate,
    serviceDiscountAmount,
    farmGrainDiscountRate,
    farmGrainDiscountAmount,
    totalCost,
    coveredByParents: false,
  };
};

/** 月度生活开销结算结果 */
export interface LivingCostSettlement {
  breakdown: LivingCostBreakdown;
  paid: number;
  shortfall: number;
  repPenalty: number;
  healthDamage: number;
  downgraded: boolean;
}

/** 按可用现金结算月度生活费：现金不足时按实有现金支付，并计算降档声望与健康代价 */
export const settleLivingCost = (input: LivingCostInput, availableCash: number): LivingCostSettlement => {
  const breakdown = calculateLivingCost(input);
  if (breakdown.totalCost <= 0) {
    return {
      breakdown,
      paid: 0,
      shortfall: 0,
      repPenalty: 0,
      healthDamage: 0,
      downgraded: false,
    };
  }

  const cash = Math.max(0, availableCash);
  const paid = Math.min(cash, breakdown.totalCost);
  const shortfall = breakdown.totalCost - paid;
  const downgraded = shortfall > 0;
  const repPenalty = downgraded && input.classId !== 'beggar' && input.classId !== 'slave' ? -1 : 0;
  const destituteLine = adjustForCpi(DESTITUTE_THRESHOLD_BASE, input.year, input.month);
  const healthDamage = downgraded && paid < destituteLine ? 2 : 0;

  return {
    breakdown,
    paid,
    shortfall,
    repPenalty,
    healthDamage,
    downgraded,
  };
};
