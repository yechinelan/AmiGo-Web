import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, Receipt, ScrollText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import { addLifeLog } from '../lib/lifeLog';
import { loadOwnedProperties } from '../lib/housing';
import { loadFarms, ownedFarmLandPriceAt } from '../lib/farm';
import {
  POLL_TAX_BY_CLASS,
  TaxState,
  imperialSurtaxRate,
  loadTaxState,
  payTaxArrears,
  previewAnnualTax,
  saveTaxState,
} from '../lib/tax';
import type { ClassId } from '../lib/lineage';
import { CurrencyIcon } from './CurrencyIcon';

/** 税单查询与欠税补缴弹窗属性 */
export interface TaxModalProps {
  onClose: () => void;
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  isRegistered: boolean;
  age: number;
  classId: string;
  gameYear: number;
  gameMonth: number;
}

/** 帝国税单查询弹窗：展示年度应税累计、下年预计税单、历史税单与欠税补缴 */
export const TaxModal: React.FC<TaxModalProps> = ({
  onClose,
  coins,
  setCoins,
  isRegistered,
  age,
  classId,
  gameYear,
  gameMonth,
}) => {
  const { t } = useTranslation('tax');
  const [taxState, setTaxState] = useState<TaxState>(loadTaxState);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  const money = (n: number) => `${n.toLocaleString()} ${CURRENCY.symbol}`;
  const properties = loadOwnedProperties();
  const farmTaxProps = loadFarms().map((f) => ({
    currentValue: ownedFarmLandPriceAt(f, gameYear + 1, 1),
    isPrimaryResidence: false,
  }));
  // 当年 1 月税单在步入 1 月时已完成计征，因此始终预览次年 1 月的下一期税单
  const preview = previewAnnualTax({
    classId,
    age: age + 1,
    year: gameYear + 1,
    month: 1,
    annualIncome: taxState.ytdIncome,
    properties: [...properties, ...farmTaxProps],
    arrears: taxState.arrears,
  });
  const surtaxPct = Math.round(imperialSurtaxRate(gameYear + 1, 1) * 100);
  const nobleExempt = (classId === 'noble' || classId === 'royal') && (POLL_TAX_BY_CLASS[classId as ClassId] ?? 0) === 0;

  const handlePayArrears = () => {
    if (taxState.arrears <= 0) {
      return;
    }
    if (coins <= 0) {
      showToast(t('toast.noCash'));
      return;
    }
    const payAmt = Math.min(coins, taxState.arrears);
    const res = payTaxArrears(taxState, payAmt);
    if (res.paid <= 0) {
      return;
    }
    setCoins((prev) => Math.max(0, prev - res.paid));
    setTaxState(res.state);
    saveTaxState(res.state);
    addLifeLog(
      '财富',
      '补缴欠税',
      `向帝国税务署补缴欠税 ${money(res.paid)}${res.state.arrears > 0 ? `，尚欠 ${money(res.state.arrears)}` : '，欠税已结清'}。`,
      undefined,
      {
        key: 'taxArrearsPaid',
        params: { paid: money(res.paid), remaining: money(res.state.arrears) },
      },
    );
    showToast(
      res.state.arrears === 0
        ? t('toast.cleared', { amount: money(res.paid) })
        : t('toast.partial', { amount: money(res.paid), remaining: money(res.state.arrears) }),
    );
  };

  const card = 'bg-[#21232e] border-2 border-black rounded-2xl p-3.5 shadow-[0_3px_0_#000]';
  const btn =
    'bg-gradient-to-b from-[#ffe56c] to-[#f5b822] text-black text-xs font-black px-3.5 py-2 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="absolute inset-0 bg-[#161822] flex flex-col z-50 animate-in slide-in-from-bottom-4 duration-200 overflow-hidden font-sans text-white">
      {toast && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-black/95 text-amber-300 border-2 border-amber-500 text-xs font-black px-4 py-2 rounded-xl shadow-[0_4px_12px_rgba(0,0,0,0.8)] text-center max-w-[85%]">
          {toast}
        </div>
      )}

      <div className="relative w-full h-16 bg-[#1f2230] border-b-2 border-black shadow-[0_4px_10px_rgba(0,0,0,0.5)] z-20 flex items-center justify-between px-3 flex-shrink-0">
        <button
          onClick={onClose}
          className="p-2 bg-[#2d3042] hover:bg-[#393d54] border-2 border-black rounded-xl active:translate-y-0.5 shadow-[0_2px_0_#000] cursor-pointer text-white flex items-center justify-center"
        >
          <ChevronLeft size={20} className="text-white" strokeWidth={3} />
        </button>
        <div className="flex-1 flex items-center justify-center pointer-events-none px-2">
          <div className="bg-[#234338] border-2 border-emerald-400/80 px-5 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2">
            <Receipt size={18} className="text-emerald-200 flex-shrink-0" />
            <span className="text-emerald-100 text-sm font-black tracking-widest">{t('title')}</span>
          </div>
        </div>
        <div className="flex items-center bg-[#151722] rounded-full px-2.5 py-1 border border-black text-xs font-mono font-black">
          <CurrencyIcon size={14} className="text-yellow-400 mr-1" />
          <span>{money(coins)}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {!isRegistered ? (
          <div className={`${card} text-center text-xs text-gray-300 font-bold py-8`}>{t('notRegistered')}</div>
        ) : (
          <>
            {taxState.arrears > 0 && (
              <div className="bg-[#3a1f24] border-2 border-rose-500 rounded-2xl p-3.5 shadow-[0_3px_0_#000] flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 text-rose-300 font-black text-xs">
                    <AlertTriangle size={15} />
                    <span>{t('arrearsTitle', { amount: money(taxState.arrears) })}</span>
                  </div>
                  <p className="text-[11px] text-rose-100/80 font-bold">
                    {t('arrearsDesc', { months: taxState.arrearsMonths })}
                  </p>
                </div>
                <button onClick={handlePayArrears} disabled={coins <= 0} className={btn}>
                  {t('payArrears')}
                </button>
              </div>
            )}

            <div className={`${card} space-y-2.5`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-emerald-300">{t('previewTitle')}</span>
                <span className="text-[10px] font-black bg-black/50 px-2 py-0.5 rounded border border-white/15 text-amber-300">
                  {t('surtaxBadge', { pct: surtaxPct })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#181a24] rounded-xl p-2.5 border border-black">
                  <div className="text-[10px] text-gray-400 font-bold">{t('ytdIncome')}</div>
                  <div className="font-mono font-black text-white mt-0.5">{money(taxState.ytdIncome)}</div>
                </div>
                <div className="bg-[#181a24] rounded-xl p-2.5 border border-black">
                  <div className="text-[10px] text-gray-400 font-bold">{t('estimatedTotal')}</div>
                  <div className="font-mono font-black text-amber-300 mt-0.5">{money(preview.totalDue)}</div>
                </div>
              </div>

              <div className="space-y-1.5 text-[11px] border-t border-white/10 pt-2.5">
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('pollTax')}</span>
                  <span className="font-mono font-black text-white">
                    {nobleExempt ? t('exemptNoble') : money(preview.pollTax)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('incomeTax')}</span>
                  <span className="font-mono font-black text-white">{money(preview.incomeTax)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('propertyTax')}</span>
                  <span className="font-mono font-black text-white">{money(preview.propertyTax)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('surtax')}</span>
                  <span className="font-mono font-black text-amber-300">{money(preview.surtax)}</span>
                </div>
                {preview.penalty > 0 && (
                  <div className="flex justify-between">
                    <span className="text-rose-300 font-bold">{t('penalty')}</span>
                    <span className="font-mono font-black text-rose-300">{money(preview.penalty)}</span>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-gray-400 font-bold leading-relaxed">{t('rules')}</p>
            </div>

            <div className={`${card} space-y-2.5`}>
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-200">
                <ScrollText size={14} />
                <span>{t('historyTitle')}</span>
              </div>
              {taxState.history.length === 0 ? (
                <div className="text-[11px] text-gray-400 font-bold py-3 text-center">{t('noHistory')}</div>
              ) : (
                <div className="space-y-2">
                  {taxState.history.map((bill) => (
                    <div key={bill.year} className="bg-[#181a24] border border-black rounded-xl p-2.5 text-[11px] space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-black text-white">{t('billYear', { year: bill.year })}</span>
                        <span className="font-mono font-black text-amber-300">{money(bill.totalDue)}</span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-gray-400 font-bold">
                        <span>{t('pollShort', { amount: money(bill.pollTax) })}</span>
                        <span>{t('incomeShort', { amount: money(bill.incomeTax) })}</span>
                        <span>{t('propShort', { amount: money(bill.propertyTax) })}</span>
                        <span>{t('surtaxShort', { amount: money(bill.surtax) })}</span>
                      </div>
                      <div className="text-[10px] font-bold text-emerald-300">
                        {t('paidSummary', {
                          cash: money(bill.paidFromCash),
                          deposit: money(bill.paidFromDeposit),
                        })}
                        {bill.unpaidAdded > 0 && (
                          <span className="text-rose-300 ml-2">{t('unpaidShort', { amount: money(bill.unpaidAdded) })}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
