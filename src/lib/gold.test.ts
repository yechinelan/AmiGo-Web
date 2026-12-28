import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_GOLD_HOLDINGS,
  GOLD_BASE_PRICE_PER_GRAM,
  GOLD_KEY,
  buyGold,
  goldAverageCostPerGram,
  goldBuyPricePerGram,
  goldCrisisPremium,
  goldMarketValue,
  goldSellPricePerGram,
  goldSpotPricePerGram,
  goldTradePolicyAt,
  goldUnrealizedPnl,
  grantGoldForTesting,
  loadGoldHoldings,
  saveGoldHoldings,
  sellGold,
} from './gold';
import { convertTransitionAssets, transitionRuleBetween } from './eraProfile';
import { familyNetWorth } from './familyRank';
import { isSyncableSaveKey } from './saveSchema';

beforeEach(() => {
  localStorage.clear();
});

describe('实物黄金定价与通胀避险', () => {
  it('存档键满足云存档同步白名单约束，支持持久化读写', () => {
    expect(isSyncableSaveKey(GOLD_KEY)).toBe(true);
    const saved = saveGoldHoldings({ grams: 120, totalCost: 13_000, transactions: [] });
    expect(saved.grams).toBe(120);
    expect(loadGoldHoldings().grams).toBe(120);
  });

  it('1870 基准金价为 100 ₽/g，并随 CPI 通胀与历史动乱溢价抬升', () => {
    expect(goldSpotPricePerGram(1870, 1)).toBe(GOLD_BASE_PRICE_PER_GRAM);
    expect(goldCrisisPremium(1870, 1)).toBe(1);
    expect(goldCrisisPremium(1880, 4)).toBe(1.06);
    expect(goldCrisisPremium(1914, 11)).toBe(1.12);
    expect(goldCrisisPremium(1919, 6)).toBe(1.2);

    const price1870 = goldSpotPricePerGram(1870, 1);
    const price1910 = goldSpotPricePerGram(1910, 1);
    const price1919 = goldSpotPricePerGram(1919, 6);
    expect(price1910).toBeGreaterThan(price1870);
    expect(price1919).toBeGreaterThan(price1910 * 1.5);
  });

  it('存在买卖双向点差，同月买进立即卖出必亏，杜绝短线无风险套利', () => {
    const buyUnit = goldBuyPricePerGram(1890, 6);
    const sellUnit = goldSellPricePerGram(1890, 6);
    expect(buyUnit).toBeGreaterThan(sellUnit);

    const bought = buyGold(EMPTY_GOLD_HOLDINGS, 100, 100_000, 1890, 6);
    expect(bought.ok).toBe(true);
    if (!bought.ok) {
      return;
    }

    const sold = sellGold(bought.holdings, 100, 1890, 6);
    expect(sold.ok).toBe(true);
    if (!sold.ok) {
      return;
    }

    expect(sold.proceeds).toBeLessThan(bought.cost);
    expect(sold.realizedPnl).toBeLessThan(0);
    expect(sold.holdings.grams).toBe(0);
    expect(sold.holdings.totalCost).toBe(0);
  });

  it('长期持有跨通胀与动乱期能够覆盖点差并形成正账面收益', () => {
    const bought = buyGold(EMPTY_GOLD_HOLDINGS, 100, 100_000, 1870, 1);
    expect(bought.ok).toBe(true);
    if (!bought.ok) {
      return;
    }

    expect(goldAverageCostPerGram(bought.holdings)).toBe(goldBuyPricePerGram(1870, 1));
    expect(goldUnrealizedPnl(bought.holdings, 1919, 6)).toBeGreaterThan(0);
  });
});

describe('实物黄金买卖校验、时代管制与跨时代换币对冲', () => {
  it('校验现金不足、持仓不足与非法克重，部分卖出按比例结转持仓成本', () => {
    expect(buyGold(EMPTY_GOLD_HOLDINGS, 0, 100_000, 1880, 1)).toEqual({ ok: false, reason: 'invalid_grams' });
    expect(buyGold(EMPTY_GOLD_HOLDINGS, 10.5, 100_000, 1880, 1)).toEqual({ ok: false, reason: 'invalid_grams' });
    expect(buyGold(EMPTY_GOLD_HOLDINGS, 100, 500, 1880, 1)).toEqual({ ok: false, reason: 'insufficient_cash' });
    expect(sellGold(EMPTY_GOLD_HOLDINGS, 10, 1880, 1)).toEqual({ ok: false, reason: 'insufficient_gold' });

    const bought = buyGold(EMPTY_GOLD_HOLDINGS, 100, 50_000, 1870, 1);
    expect(bought.ok).toBe(true);
    if (!bought.ok) {
      return;
    }

    const halfSold = sellGold(bought.holdings, 50, 1900, 1);
    expect(halfSold.ok).toBe(true);
    if (!halfSold.ok) {
      return;
    }
    expect(halfSold.holdings.grams).toBe(50);
    expect(halfSold.holdings.totalCost).toBe(Math.round(bought.cost / 2));
  });

  it('S2 计划经济期禁止银行私人购金但允许向国库变现，NEP 窗口与 S3 联邦恢复自由买卖', () => {
    expect(goldTradePolicyAt(1919, 12)).toEqual({ canBuy: true, canSell: true, mode: 'open' });
    expect(goldTradePolicyAt(1920, 2)).toEqual({ canBuy: false, canSell: true, mode: 'sell_only_state' });
    expect(goldTradePolicyAt(1924, 6)).toEqual({ canBuy: true, canSell: true, mode: 'nep_limited' });
    expect(goldTradePolicyAt(1935, 1)).toEqual({ canBuy: false, canSell: true, mode: 'sell_only_state' });
    expect(goldTradePolicyAt(1992, 6)).toEqual({ canBuy: true, canSell: true, mode: 'open' });

    const blockedBuy = buyGold(EMPTY_GOLD_HOLDINGS, 10, 10_000, 1935, 1);
    expect(blockedBuy).toEqual({ ok: false, reason: 'buy_suspended' });

    const holdings = grantGoldForTesting(EMPTY_GOLD_HOLDINGS, 50, 1919, 1);
    const stateSell = sellGold(holdings, 20, 1935, 1);
    expect(stateSell.ok).toBe(true);
    if (stateSell.ok) {
      expect(stateSell.proceeds).toBe(20 * goldSellPricePerGram(1935, 1));
      expect(stateSell.holdings.grams).toBe(30);
    }
  });

  it('实物黄金市值计入家族资产净值，购金不会导致家族净值骤降', () => {
    const baseWorth = familyNetWorth(200_000, 0, 0, 0, 0, 0, 1890, 1);
    const bought = buyGold(EMPTY_GOLD_HOLDINGS, 1_000, 200_000, 1890, 1);
    expect(bought.ok).toBe(true);
    if (!bought.ok) {
      return;
    }
    saveGoldHoldings(bought.holdings);

    const remainingCash = 200_000 - bought.cost;
    const afterWorth = familyNetWorth(remainingCash, 0, 0, 0, 0, 0, 1890, 1);
    const expectedGoldVal = goldMarketValue(bought.holdings, 1890, 1);
    expect(afterWorth).toBe(remainingCash + expectedGoldVal);
    // 仅损失买卖双向点差，主体净值得以保留
    expect(afterWorth).toBeGreaterThan(baseWorth * 0.9);
  });

  it('S1 末期将超额纸币购藏为黄金，跨越 1920.02 与 1992.06 两次换币上限后仍保留完整购买力', () => {
    const s1ToS2 = transitionRuleBetween('imperial', 'soviet');
    const s2ToS3 = transitionRuleBetween('soviet', 'federal');
    expect(s1ToS2).toBeDefined();
    expect(s2ToS3).toBeDefined();
    if (!s1ToS2 || !s2ToS3) {
      return;
    }

    // 对比：玩家在 1919 年手握 1,000,000 帝国卢布
    // 方案 1：全持纸币 -> 1920.02 仅能直接到账 50,000 苏维埃卢布，剩余 50,000 被锁入无息公债
    const allCashS2 = convertTransitionAssets({ sourceCash: 1_000_000, goldGrams: 0 }, s1ToS2);
    expect(allCashS2.convertedCash).toBe(50_000);
    expect(allCashS2.bondOverflow).toBe(50_000);

    // 方案 2：将超出 500,000 限额的 500,000 帝国卢布在 1919 年购入黄金
    const unit1919 = goldBuyPricePerGram(1919, 12);
    const gramsBought = Math.floor(500_000 / unit1919);
    const buyRes = buyGold(EMPTY_GOLD_HOLDINGS, gramsBought, 500_000, 1919, 12);
    expect(buyRes.ok).toBe(true);
    if (!buyRes.ok) {
      return;
    }

    const hedgedS2 = convertTransitionAssets({ sourceCash: 500_000, goldGrams: buyRes.holdings.grams }, s1ToS2);
    expect(hedgedS2.convertedCash).toBe(50_000);
    expect(hedgedS2.bondOverflow).toBe(0);
    expect(hedgedS2.preservedGoldGrams).toBe(gramsBought);
    expect(hedgedS2.goldValueInTarget).toBeGreaterThan(30_000);

    // 继续深藏该批黄金穿过 S2 进入 1992.06 S3 联邦时代，远超 2,000 诺镑单户现金上限
    const hedgedS3 = convertTransitionAssets({ sourceCash: 50_000, goldGrams: hedgedS2.preservedGoldGrams }, s2ToS3);
    expect(hedgedS3.convertedCash).toBe(600);
    expect(hedgedS3.preservedGoldGrams).toBe(gramsBought);
    expect(hedgedS3.goldValueInTarget).toBeGreaterThan(s2ToS3.cashCapTarget * 5);
  });
});
