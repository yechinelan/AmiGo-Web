import { describe, expect, it } from 'vitest';
import {
  HOUSING_CATEGORY_ALL,
  HOUSING_MARKET_PROPERTIES,
  MIN_BUY_PROPERTY_AGE,
  PROPERTY_SELL_NET_RATE,
  buyPropertyState,
  calculateRenovationUpgrade,
  calculateSellProceeds,
  canBuyProperty,
  filterAndSortProperties,
  mergeInheritedProperties,
  payArrearsState,
  sellPropertyState,
  setPrimaryResidenceState,
  summarizeHousingPortfolio,
  toggleRentOutState,
  upgradeRenovationState,
} from './housing';
import {
  ORPHANAGE_NAME,
  heldCashValue,
  heldPropertiesValue,
  monthlyGuardianship,
  takePropertyCustody,
} from './guardianship';

describe('住房地产交易、装潢与居所状态流转', () => {
  const apt = HOUSING_MARKET_PROPERTIES[0];
  const pushkin = HOUSING_MARKET_PROPERTIES[1];

  it('按房产类型、总价、单价与年化租售比筛选排序', () => {
    const onlyApt = filterAndSortProperties(HOUSING_MARKET_PROPERTIES, '住宅公寓', 'price_asc');
    expect(onlyApt.every((p) => p.category === '住宅公寓')).toBe(true);
    expect(onlyApt[0].price).toBeLessThanOrEqual(onlyApt[1].price);

    const byYield = filterAndSortProperties(HOUSING_MARKET_PROPERTIES, HOUSING_CATEGORY_ALL, 'yield_desc');
    for (let i = 1; i < byYield.length; i++) {
      const prevYield = (byYield[i - 1].rentPerMonth * 12) / byYield[i - 1].price;
      const curYield = (byYield[i].rentPerMonth * 12) / byYield[i].price;
      expect(prevYield).toBeGreaterThanOrEqual(curYield);
    }

    const byUnit = filterAndSortProperties(HOUSING_MARKET_PROPERTIES, HOUSING_CATEGORY_ALL, 'unit_price_asc');
    expect(byUnit[0].price / byUnit[0].area).toBeLessThanOrEqual(byUnit[byUnit.length - 1].price / byUnit[byUnit.length - 1].area);
  });

  it('首套购房默认成为主居所，后续购房不覆盖原主居所；售出主居所时自动迁入未出租房产', () => {
    const first = buyPropertyState([], apt, 1875, 3, 'o1');
    expect(first.isFirst).toBe(true);
    expect(first.owned.isPrimaryResidence).toBe(true);

    const second = buyPropertyState(first.nextList, pushkin, 1876, 4, 'o2');
    expect(second.isFirst).toBe(false);
    expect(second.owned.isPrimaryResidence).toBe(false);

    const third = buyPropertyState(second.nextList, pushkin, 1877, 5, 'o3');
    const withRentedSecond = toggleRentOutState(third.nextList, second.owned)!;
    const afterSellPrimary = sellPropertyState(withRentedSecond, first.owned);

    expect(afterSellPrimary).toHaveLength(2);
    expect(afterSellPrimary.find((p) => p.id === 'o2')?.isPrimaryResidence).toBe(false);
    expect(afterSellPrimary.find((p) => p.id === 'o3')?.isPrimaryResidence).toBe(true);
  });

  it('出售房产时先扣除 4% 交易税费与居家开销欠费，结清欠费后归零欠费月数', () => {
    const bought = buyPropertyState([], apt, 1875, 3, 'o1');
    const indebted = { ...bought.owned, upkeepArrears: 500, upkeepArrearsMonths: 4 };
    const proceeds = calculateSellProceeds(indebted);
    expect(proceeds.arrears).toBe(500);
    expect(proceeds.refund).toBe(Math.floor(apt.price * PROPERTY_SELL_NET_RATE) - 500);

    const cleared = payArrearsState([indebted], indebted.id);
    expect(cleared[0].upkeepArrears).toBe(0);
    expect(cleared[0].upkeepArrearsMonths).toBe(0);
  });

  it('自住主居所不可直接出租，出租中房产不可直接设为主居所', () => {
    const first = buyPropertyState([], apt, 1875, 3, 'o1');
    expect(toggleRentOutState(first.nextList, first.owned)).toBeNull();

    const second = buyPropertyState(first.nextList, pushkin, 1876, 4, 'o2');
    const rented = toggleRentOutState(second.nextList, second.owned)!;
    expect(rented.find((p) => p.id === 'o2')?.isRentedOut).toBe(true);
    expect(setPrimaryResidenceState(rented, rented.find((p) => p.id === 'o2')!)).toBeNull();
  });

  it('翻新升级提升装潢档次、估值与租金，满级后禁止继续翻新', () => {
    let list = buyPropertyState([], apt, 1875, 3, 'o1').nextList;
    const firstUpgrade = calculateRenovationUpgrade(list[0]);
    expect(firstUpgrade?.nextTier).toBe(1);

    list = upgradeRenovationState(list, list[0]);
    expect(list[0].renovationTier).toBe(1);
    expect(list[0].currentValue).toBeGreaterThan(apt.price);
    expect(list[0].rentPerMonth).toBeGreaterThan(apt.rentPerMonth);

    list = upgradeRenovationState(list, list[0]);
    list = upgradeRenovationState(list, list[0]);
    expect(list[0].renovationTier).toBe(3);
    expect(calculateRenovationUpgrade(list[0])).toBeNull();

    const summary = summarizeHousingPortfolio(list);
    expect(summary.totalPropertyValue).toBe(list[0].currentValue);
  });

  it('未满 18 岁禁止购房，满 18 岁允许购房；有个人监护人时继承房产托管至 18 岁，无监护人直接归继承人', () => {
    expect(canBuyProperty(MIN_BUY_PROPERTY_AGE - 1)).toBe(false);
    expect(canBuyProperty(MIN_BUY_PROPERTY_AGE)).toBe(true);

    const inherited = buyPropertyState([], apt, 1872, 2, 'inh1').nextList;
    const withGuardian = takePropertyCustody(inherited, '母亲安娜');
    expect(withGuardian.keptProperties).toEqual([]);
    expect(withGuardian.heldProperties).toHaveLength(1);
    expect(withGuardian.heldProperties[0].isPrimaryResidence).toBe(false);

    const withoutGuardian = takePropertyCustody(inherited, ORPHANAGE_NAME);
    expect(withoutGuardian.keptProperties).toHaveLength(1);
    expect(withoutGuardian.heldProperties).toEqual([]);

    const holding = {
      guardianName: '母亲安娜',
      held: 20_000,
      heldProperties: withGuardian.heldProperties,
      phase: 'holding' as const,
      supportPerMonth: 0,
      supportMonthsLeft: 0,
    };
    expect(heldCashValue(holding)).toBe(20_000);
    expect(heldPropertiesValue(holding)).toBe(apt.price);

    const underageStep = monthlyGuardianship(holding, 17, true, 5000);
    expect(underageStep.returned).toBe(0);
    expect(underageStep.returnedProperties).toEqual([]);

    const adultStep = monthlyGuardianship(holding, 18, true, 5000);
    expect(adultStep.returned).toBe(20_000);
    expect(adultStep.returnedProperties).toHaveLength(1);
    expect(adultStep.noteKind).toBe('returnedWithProperties');
    expect(adultStep.guardianship?.phase).toBe('supporting');
    expect(adultStep.guardianship?.heldProperties).toBeUndefined();
    expect(heldCashValue(adultStep.guardianship)).toBe(0);
    expect(heldPropertiesValue(adultStep.guardianship)).toBe(0);

    const mergedWithoutRental = mergeInheritedProperties([], adultStep.returnedProperties, false);
    expect(mergedWithoutRental[0].isPrimaryResidence).toBe(true);

    const mergedWithRental = mergeInheritedProperties([], adultStep.returnedProperties, true);
    expect(mergedWithRental[0].isPrimaryResidence).toBe(false);

    const guardianDiedEarly = monthlyGuardianship(holding, 14, false, 5000);
    expect(guardianDiedEarly.returnedProperties).toHaveLength(1);
    expect(guardianDiedEarly.noteKind).toBe('guardianDeceasedProperties');
    expect(guardianDiedEarly.guardianship?.heldProperties).toEqual([]);
  });
});
