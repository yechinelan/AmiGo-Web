import React, { useState } from 'react';
import { Coins, ShieldCheck, AlertTriangle, TrendingUp, History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { currencyForDate } from '../../data/seasons';
import { addLifeLog } from '../../lib/lifeLog';
import {
  GOLD_BAR_PRESETS,
  GOLD_BUY_SPREAD,
  GOLD_LOG_THRESHOLD_GRAMS,
  GOLD_SELL_SPREAD,
  GoldHoldings,
  buyGold,
  goldAverageCostPerGram,
  goldBuyPricePerGram,
  goldCrisisPremium,
  goldMarketValue,
  goldSellPricePerGram,
  goldSpotPricePerGram,
  goldTradePolicyAt,
  goldUnrealizedPnl,
  saveGoldHoldings,
  sellGold,
} from '../../lib/gold';

export interface GoldVaultPanelProps {
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  gameYear: number;
  gameMonth: number;
  holdings: GoldHoldings;
  onUpdateHoldings: (next: GoldHoldings) => void;
  onToast: (msg: string) => void;
  onBackToHall: () => void;
}

/** 银行内的实物黄金储藏与买卖柜台 */
export const GoldVaultPanel: React.FC<GoldVaultPanelProps> = ({
  coins,
  setCoins,
  gameYear,
  gameMonth,
  holdings,
  onUpdateHoldings,
  onToast,
  onBackToHall,
}) => {
  const { t } = useTranslation('bank');
  const [gramsInput, setGramsInput] = useState('');

  const activeCurrency = currencyForDate(gameYear, gameMonth);
  const symbol = activeCurrency.symbol;
  const spotPrice = goldSpotPricePerGram(gameYear, gameMonth);
  const buyPrice = goldBuyPricePerGram(gameYear, gameMonth);
  const sellPrice = goldSellPricePerGram(gameYear, gameMonth);
  const premium = goldCrisisPremium(gameYear, gameMonth);
  const policy = goldTradePolicyAt(gameYear, gameMonth);
  const marketValue = goldMarketValue(holdings, gameYear, gameMonth);
  const avgCost = goldAverageCostPerGram(holdings);
  const unrealizedPnl = goldUnrealizedPnl(holdings, gameYear, gameMonth);
  const maxBuyGrams = buyPrice > 0 ? Math.floor(coins / buyPrice) : 0;

  const formatMonth = (year: number, month: number) => `${year}.${month < 10 ? `0${month}` : month}`;

  const handleBuy = (grams: number) => {
    const res = buyGold(holdings, grams, coins, gameYear, gameMonth);
    if (!res.ok) {
      if (res.reason === 'buy_suspended') {
        onToast(t('gold.toast.buySuspended'));
      } else if (res.reason === 'insufficient_cash') {
        onToast(t('gold.toast.cashShort'));
      } else {
        onToast(t('gold.toast.invalidGrams'));
      }
      return;
    }

    const saved = saveGoldHoldings(res.holdings);
    onUpdateHoldings(saved);
    setCoins((prev) => prev - res.cost);
    setGramsInput('');
    if (grams >= GOLD_LOG_THRESHOLD_GRAMS) {
      addLifeLog(
        '财富',
        `购藏实物黄金 ${grams.toLocaleString()} 克`,
        `按每克 ${res.unitPrice.toLocaleString()} ${symbol} 购入足金 ${grams.toLocaleString()} 克，耗资 ${res.cost.toLocaleString()} ${symbol}。`,
        { year: gameYear, month: gameMonth },
        {
          key: 'goldBought',
          params: {
            grams: grams.toLocaleString(),
            unitPrice: res.unitPrice.toLocaleString(),
            amount: res.cost.toLocaleString(),
            symbol,
          },
        },
      );
    }
    onToast(
      t('gold.toast.bought', {
        grams: grams.toLocaleString(),
        amount: res.cost.toLocaleString(),
        symbol,
      }),
    );
  };

  const handleSell = (grams: number) => {
    const res = sellGold(holdings, grams, gameYear, gameMonth);
    if (!res.ok) {
      if (res.reason === 'insufficient_gold') {
        onToast(t('gold.toast.goldShort'));
      } else {
        onToast(t('gold.toast.invalidGrams'));
      }
      return;
    }

    const saved = saveGoldHoldings(res.holdings);
    onUpdateHoldings(saved);
    setCoins((prev) => prev + res.proceeds);
    setGramsInput('');
    if (grams >= GOLD_LOG_THRESHOLD_GRAMS) {
      addLifeLog(
        '财富',
        `变现实物黄金 ${grams.toLocaleString()} 克`,
        `按每克 ${res.unitPrice.toLocaleString()} ${symbol} 出售足金 ${grams.toLocaleString()} 克，回笼现金 ${res.proceeds.toLocaleString()} ${symbol}。`,
        { year: gameYear, month: gameMonth },
        {
          key: 'goldSold',
          params: {
            grams: grams.toLocaleString(),
            unitPrice: res.unitPrice.toLocaleString(),
            amount: res.proceeds.toLocaleString(),
            symbol,
          },
        },
      );
    }
    onToast(
      t('gold.toast.sold', {
        grams: grams.toLocaleString(),
        amount: res.proceeds.toLocaleString(),
        symbol,
      }),
    );
  };

  const parsedInput = parseInt(gramsInput, 10);

  return (
    <div className="space-y-4">
      {/* 黄金储藏总览卡 */}
      <div className="bg-gradient-to-br from-[#352f21] to-[#26221b] border-2 border-amber-500/80 rounded-2xl p-4 shadow-[0_4px_0_#000] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-amber-300 font-black flex items-center gap-1.5">
              <Coins size={15} className="text-yellow-400" />
              <span>{t('gold.vaultHeader')}</span>
            </div>
            <div className="text-white font-black text-2xl font-mono mt-1 tracking-wide">
              {holdings.grams.toLocaleString()}{' '}
              <span className="text-sm font-bold text-amber-300">{t('gold.gramUnit')}</span>
            </div>
            <div className="text-[11px] text-amber-200/80 font-bold mt-0.5">
              {t('gold.marketValueLabel', { value: marketValue.toLocaleString(), symbol })}
            </div>
          </div>
          <button
            onClick={onBackToHall}
            className="bg-[#21232e] text-yellow-300 hover:text-white text-[10px] font-black px-2.5 py-1 rounded-lg border border-black cursor-pointer shadow-[0_1px_0_#000]"
          >
            {t('gold.backHall')}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-amber-500/30 text-xs">
          <div className="bg-[#1d1c19] p-2 rounded-xl border border-black">
            <span className="text-gray-400 text-[10px] block font-bold">{t('gold.avgCost')}</span>
            <span className="text-amber-200 font-black font-mono text-xs">
              {avgCost > 0 ? `${avgCost.toLocaleString()} ${symbol}/g` : '—'}
            </span>
          </div>
          <div className="bg-[#1d1c19] p-2 rounded-xl border border-black">
            <span className="text-gray-400 text-[10px] block font-bold">{t('gold.unrealizedPnl')}</span>
            <span
              className={`font-black font-mono text-xs ${
                unrealizedPnl > 0 ? 'text-emerald-400' : unrealizedPnl < 0 ? 'text-rose-400' : 'text-gray-300'
              }`}
            >
              {holdings.grams > 0
                ? `${unrealizedPnl > 0 ? '+' : ''}${unrealizedPnl.toLocaleString()} ${symbol}`
                : '—'}
            </span>
          </div>
          <div className="bg-[#1d1c19] p-2 rounded-xl border border-black">
            <span className="text-gray-400 text-[10px] block font-bold">{t('cash')}</span>
            <span className="text-yellow-400 font-black font-mono text-xs">
              {coins.toLocaleString()} {symbol}
            </span>
          </div>
        </div>
      </div>

      {/* 挂牌金价与避险规则说明 */}
      <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
            <TrendingUp size={15} className="text-amber-400" />
            <span>{t('gold.quoteTitle')}</span>
          </span>
          {premium > 1 && (
            <span className="bg-amber-500/20 text-amber-300 border border-amber-500/60 text-[10px] font-black px-2 py-0.5 rounded-lg">
              {t('gold.crisisPremiumBadge', { pct: Math.round((premium - 1) * 100) })}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="bg-[#21232e] p-2.5 rounded-xl border border-black">
            <span className="text-gray-400 text-[10px] block font-bold">{t('gold.spotPrice')}</span>
            <span className="text-white font-black font-mono text-sm">
              {spotPrice.toLocaleString()} <span className="text-[10px] text-gray-400">{symbol}/g</span>
            </span>
          </div>
          <div className="bg-[#21232e] p-2.5 rounded-xl border border-black">
            <span className="text-gray-400 text-[10px] block font-bold">
              {t('gold.buyPrice', { pct: Math.round(GOLD_BUY_SPREAD * 100) })}
            </span>
            <span className="text-amber-300 font-black font-mono text-sm">
              {buyPrice.toLocaleString()} <span className="text-[10px] text-amber-400">{symbol}/g</span>
            </span>
          </div>
          <div className="bg-[#21232e] p-2.5 rounded-xl border border-black">
            <span className="text-gray-400 text-[10px] block font-bold">
              {t('gold.sellPrice', { pct: Math.round(GOLD_SELL_SPREAD * 100) })}
            </span>
            <span className="text-emerald-300 font-black font-mono text-sm">
              {sellPrice.toLocaleString()} <span className="text-[10px] text-emerald-400">{symbol}/g</span>
            </span>
          </div>
        </div>

        <div className="bg-emerald-950/50 border border-emerald-500/50 rounded-xl p-2.5 text-[11px] font-bold text-emerald-200 flex items-start gap-2 leading-relaxed">
          <ShieldCheck size={15} className="text-emerald-400 shrink-0 mt-0.5" />
          <span>{t('gold.hedgeRule')}</span>
        </div>

        {policy.mode !== 'open' && (
          <div className="bg-amber-950/60 border border-amber-500/50 rounded-xl p-2.5 text-[11px] font-bold text-amber-200 flex items-start gap-2 leading-relaxed">
            <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
            <span>{t(`gold.policy.${policy.mode}`)}</span>
          </div>
        )}
      </div>

      {/* 标准规格快捷购入 */}
      <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] space-y-3">
        <div className="text-xs font-black text-white">{t('gold.quickBuyTitle')}</div>
        <div className="grid grid-cols-3 gap-2">
          {GOLD_BAR_PRESETS.map((preset) => {
            const totalCost = preset.grams * buyPrice;
            const disabled = !policy.canBuy || coins < totalCost;
            return (
              <button
                key={preset.id}
                disabled={disabled}
                onClick={() => handleBuy(preset.grams)}
                className={`p-2.5 rounded-xl border-2 border-black text-left transition-all flex flex-col justify-between gap-1 ${
                  disabled
                    ? 'bg-[#21232e] text-gray-500 cursor-not-allowed opacity-60'
                    : 'bg-amber-400 hover:bg-yellow-300 text-black shadow-[0_2px_0_#000] active:translate-y-0.5 cursor-pointer'
                }`}
              >
                <div className="text-[11px] font-black leading-tight">{t(`gold.presets.${preset.id}`)}</div>
                <div className={`text-[10px] font-mono font-black ${disabled ? 'text-gray-500' : 'text-black/80'}`}>
                  {totalCost.toLocaleString()} {symbol}
                </div>
              </button>
            );
          })}
        </div>

        {/* 自定义克重买卖 */}
        <div className="space-y-2 pt-2 border-t border-gray-700/80">
          <div className="flex justify-between text-xs text-gray-300 font-bold">
            <span>{t('gold.customGramsLabel')}</span>
            <span className="text-amber-300 font-mono">
              {t('gold.maxCanBuy', { grams: maxBuyGrams.toLocaleString() })}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              step={1}
              placeholder={t('gold.gramsPlaceholder')}
              value={gramsInput}
              onChange={(e) => setGramsInput(e.target.value)}
              className="flex-1 bg-[#1b1c25] text-white font-black text-sm px-3 py-2 rounded-xl border-2 border-black focus:border-yellow-400 focus:outline-none font-mono"
            />
            <button
              disabled={!policy.canBuy || maxBuyGrams <= 0}
              onClick={() => setGramsInput(String(maxBuyGrams))}
              className="bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-yellow-300 font-black text-[11px] px-2.5 rounded-xl border-2 border-black cursor-pointer shadow-[0_2px_0_#000]"
            >
              {t('gold.fillMaxBuy')}
            </button>
            <button
              disabled={holdings.grams <= 0}
              onClick={() => setGramsInput(String(holdings.grams))}
              className="bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-emerald-300 font-black text-[11px] px-2.5 rounded-xl border-2 border-black cursor-pointer shadow-[0_2px_0_#000]"
            >
              {t('gold.fillAllOwned')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              disabled={!policy.canBuy}
              onClick={() => handleBuy(parsedInput)}
              className="bg-amber-400 hover:bg-yellow-300 disabled:bg-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed text-black font-black py-2.5 rounded-xl border-2 border-black shadow-[0_3px_0_#000] active:translate-y-0.5 transition-all text-xs cursor-pointer"
            >
              {t('gold.buyBtn')}
            </button>
            <button
              disabled={holdings.grams <= 0}
              onClick={() => handleSell(parsedInput)}
              className="bg-emerald-500 hover:bg-emerald-400 disabled:bg-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed text-black font-black py-2.5 rounded-xl border-2 border-black shadow-[0_3px_0_#000] active:translate-y-0.5 transition-all text-xs cursor-pointer"
            >
              {t('gold.sellBtn')}
            </button>
          </div>

          {holdings.grams > 0 && (
            <button
              onClick={() => handleSell(holdings.grams)}
              className="w-full bg-[#21232e] hover:bg-[#2c2f40] text-emerald-300 font-black py-2 rounded-xl border border-emerald-500/40 text-xs cursor-pointer"
            >
              {t('gold.sellAllBtn', {
                grams: holdings.grams.toLocaleString(),
                amount: marketValue.toLocaleString(),
                symbol,
              })}
            </button>
          )}
        </div>
      </div>

      {/* 黄金交易记录 */}
      <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-3 shadow-[0_4px_0_#000] space-y-2">
        <div className="text-white font-black text-xs border-b border-gray-700 pb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <History size={14} className="text-amber-400" />
            <span>{t('gold.historyTitle')}</span>
          </span>
          <span className="text-gray-400 text-[10px]">
            {t('historyCount', { count: holdings.transactions.length })}
          </span>
        </div>

        {holdings.transactions.length === 0 ? (
          <div className="text-center text-gray-400 text-xs font-bold py-4">{t('gold.historyEmpty')}</div>
        ) : (
          <div className="max-h-52 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
            {holdings.transactions.map((tx) => {
              const txSymbol = currencyForDate(tx.year, tx.month).symbol;
              return (
                <div
                  key={tx.id}
                  className="bg-[#21232e] border border-black rounded-xl p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-white font-black text-xs truncate">
                      {t(tx.kind === 'buy' ? 'gold.txBuy' : 'gold.txSell', {
                        grams: tx.grams.toLocaleString(),
                        unitPrice: tx.unitPrice.toLocaleString(),
                        symbol: txSymbol,
                      })}
                    </div>
                    <div className="text-gray-400 text-[10px] font-mono mt-0.5">
                      {formatMonth(tx.year, tx.month)}
                    </div>
                  </div>
                  <div
                    className={`font-black font-mono text-xs shrink-0 ${
                      tx.kind === 'buy' ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {tx.kind === 'buy' ? '-' : '+'}
                    {tx.totalAmount.toLocaleString()} {txSymbol}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
