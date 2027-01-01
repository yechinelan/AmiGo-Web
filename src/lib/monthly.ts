// 月度核心循环的数值规则：工龄薪酬梯度、自然健康衰减与住房舒适度折算。

import { wageCpiMultiplier } from './cpi';

/** 帝国时期不发放无条件基本俸禄（保留常量以保持调用方接口稳定） */
export const BASE_STIPEND = 0;
/** 这一世最近一次领到月薪或童工收入的月份（年 × 12 + 月）；传承、重开人生时清除 */
export const LAST_WORK_MONTH_KEY = 'amigo_last_work_month';
/** 月薪 = 满工龄基准日薪 × 每月工作日 × 工龄系数 × 滞后通胀系数 */
export const WORK_DAYS_PER_MONTH = 22;
/** 正式就业最低年龄 */
export const MIN_WORK_AGE = 16;
/** 达到满额薪酬所需的累计在职月数（5 年工龄） */
export const FULL_SENIORITY_MONTHS = 60;

/** 按累计正式工作月数返回工龄薪酬系数（入职首年 60%，满 5 年 100%） */
export const seniorityFactor = (monthsWorked: number): number => {
  const m = Math.max(0, Math.floor(monthsWorked));
  if (m >= FULL_SENIORITY_MONTHS) {
    return 1;
  }
  if (m >= 48) {
    return 0.95;
  }
  if (m >= 36) {
    return 0.9;
  }
  if (m >= 24) {
    return 0.8;
  }
  if (m >= 12) {
    return 0.7;
  }
  return 0.6;
};

/** 每月自然健康衰减 */
export const healthDecayForAge = (age: number): number => {
  if (age >= 65) {
    return 5;
  }
  if (age >= 50) {
    return 3;
  }
  if (age >= 30) {
    return 2;
  }
  return 1;
};

/** 计算本月正式岗位月薪（默认满工龄且按 1870 基准，传入工龄与年份时应用梯度与滞后通胀） */
export const monthlySalary = (
  dailySalary: number | null | undefined,
  age: number,
  monthsWorked = FULL_SENIORITY_MONTHS,
  year = 1870,
  month = 1,
): number => {
  if (!dailySalary || age < MIN_WORK_AGE) {
    return 0;
  }
  const base = dailySalary * WORK_DAYS_PER_MONTH;
  return Math.round(base * seniorityFactor(monthsWorked) * wageCpiMultiplier(year, month));
};

/** 成年年龄界限；未满 18 岁无自有住处时计入父母家舒适度 */
export const ADULT_AGE = 18;
/** 未传入阶层时的默认父母家舒适度 */
export const PARENT_HOME_COMFORT = 5;
export const isMinor = (age: number) => age < ADULT_AGE;

/** 老年住房加成打折：50–64 岁保留 60%，65 岁及以上保留 30% */
export const housingComfortFactor = (age: number): number => {
  if (age >= 65) {
    return 0.3;
  }
  if (age >= 50) {
    return 0.6;
  }
  return 1;
};

/**
 * 本月实际的住房舒适度恢复。
 * @param ownComfort 自有住房/租房提供的舒适度（没有住处为 0）
 * @param parentHomeComfort 父母家的舒适度（由家族阶层决定，乞丐与奴隶家庭为 0）
 */
export const effectiveComfort = (ownComfort: number, age: number, parentHomeComfort = PARENT_HOME_COMFORT): number => {
  const base = ownComfort > 0 ? ownComfort : isMinor(age) ? parentHomeComfort : 0;
  return Math.floor(base * housingComfortFactor(age));
};

/**
 * 健康变化：住房舒适度恢复 − 年龄衰减 − 额外损耗（疾病、童工、高危岗位、服刑、兵役等），限制在 0–100。
 */
export const nextHealth = (health: number, comfortBonus: number, age: number, extraDamage = 0): number =>
  Math.max(0, Math.min(100, health + comfortBonus - healthDecayForAge(age) - extraDamage));
