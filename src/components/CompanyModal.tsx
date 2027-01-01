import React, { useEffect, useRef, useState } from 'react';
import { Building2, ChevronLeft, Factory, PlusCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import {
  COMPANY_DEFS,
  COMPANY_SELL_RATIO,
  CompanyTypeId,
  OwnedCompany,
  SLAVE_LABOR_REP_PENALTY,
  assignCompanyManager,
  canFoundCompany,
  companiesValue,
  companyCapitalAt,
  companyDefById,
  companyDefText,
  foundCompany,
  loadCompanies,
  saveCompanies,
  sellCompany,
  setCompanyLaborMode,
} from '../lib/company';
import type { FamilyMemberView } from '../lib/family';
import { relationLabel } from '../lib/kinship';
import { isSovietEra } from '../lib/historicalEvents';
import { addLifeLog } from '../lib/lifeLog';
import type { ClassId } from '../lib/lineage';
import { loadOrg } from '../lib/org';
import { isInPrison } from '../lib/prison';
import { CurrencyIcon } from './CurrencyIcon';

/** 企业事务弹窗属性 */
export interface CompanyModalProps {
  onClose: () => void;
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  changeReputation: (delta: number) => void;
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  surname: string;
  gameYear: number;
  gameMonth: number;
  inMilitaryService: boolean;
  familyMembers: FamilyMemberView[];
}

/** 企业事务弹窗：创办手工作坊、厅和港商行与蒸汽纺织厂，管理自由/蓄奴用工、家人管事与企业转让 */
export const CompanyModal: React.FC<CompanyModalProps> = ({
  onClose,
  coins,
  setCoins,
  changeReputation,
  isRegistered,
  age,
  classId,
  surname,
  gameYear,
  gameMonth,
  inMilitaryService,
  familyMembers,
}) => {
  const { t } = useTranslation('company');
  const [companies, setCompanies] = useState<OwnedCompany[]>(loadCompanies);
  const [tab, setTab] = useState<'owned' | 'found'>(() => (loadCompanies().length > 0 ? 'owned' : 'found'));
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
    }, 2600);
  };

  const money = (n: number) => `${n.toLocaleString()} ${CURRENCY.symbol}`;
  const inChamber = loadOrg().orgId === 'chamber';
  const sovietNow = isSovietEra(gameYear, gameMonth);
  const inPrison = isInPrison();
  const livingAdultKin = familyMembers.filter((m) => !m.isPlayer && m.status !== '已故' && m.age >= 18);

  const persist = (next: OwnedCompany[]) => {
    setCompanies(next);
    saveCompanies(next);
  };

  const foundCtx = {
    isRegistered,
    age,
    classId,
    coins,
    year: gameYear,
    month: gameMonth,
    inPrison,
    inMilitaryService,
  };

  const reasonText = (check: Exclude<ReturnType<typeof canFoundCompany>, { ok: true }>): string => {
    if (check.reason === 'insufficient_cash') {
      return t('reasons.insufficient_cash', { amount: money(check.needed ?? 0) });
    }
    return t(`reasons.${check.reason}` as never) as string;
  };

  const handleFound = (typeId: CompanyTypeId) => {
    const check = canFoundCompany(typeId, companies, foundCtx);
    if (!check.ok) {
      showToast(reasonText(check));
      return;
    }
    const res = foundCompany(companies, typeId, gameYear, gameMonth, surname);
    setCoins((prev) => Math.max(0, prev - res.cost));
    persist(res.companies);
    addLifeLog('财富', `创办企业：${res.created.name}`, `出资 ${money(res.cost)} 创办「${res.created.name}」，开启家族实业经营。`, undefined, {
      key: 'companyFounded',
      params: { name: res.created.name, cost: money(res.cost) },
    });
    showToast(t('toast.founded', { cost: money(res.cost), name: res.created.name }));
    setTab('owned');
  };

  const handleSell = (uid: string) => {
    const res = sellCompany(companies, uid);
    if (!res.sold) {
      return;
    }
    setCoins((prev) => prev + res.proceeds);
    persist(res.companies);
    addLifeLog('财富', `盘出企业：${res.sold.name}`, `转让「${res.sold.name}」，收回现金 ${money(res.proceeds)}。`, undefined, {
      key: 'companySold',
      params: { name: res.sold.name, amount: money(res.proceeds) },
    });
    showToast(t('toast.sold', { name: res.sold.name, amount: money(res.proceeds) }));
  };

  const handleLaborMode = (co: OwnedCompany, mode: 'free' | 'slave') => {
    if (mode === 'slave' && sovietNow) {
      showToast(t('toast.laborSovietBlocked'));
      return;
    }
    const res = setCompanyLaborMode(companies, co.uid, mode, gameYear, gameMonth);
    if (!res.changed) {
      return;
    }
    persist(res.companies);
    if (res.repDelta !== 0) {
      changeReputation(res.repDelta);
    }
    showToast(
      mode === 'slave'
        ? t('toast.laborSlave', { name: co.name, rep: SLAVE_LABOR_REP_PENALTY })
        : t('toast.laborFree', { name: co.name }),
    );
  };

  const handleManager = (co: OwnedCompany, memberId: string) => {
    if (!memberId) {
      persist(assignCompanyManager(companies, co.uid));
      showToast(t('toast.managerCleared', { name: co.name }));
      return;
    }
    const kin = livingAdultKin.find((m) => m.id === memberId);
    if (!kin) {
      return;
    }
    persist(assignCompanyManager(companies, co.uid, kin.id, kin.name));
    showToast(t('toast.managerSet', { manager: kin.name, name: co.name }));
  };

  const card = 'bg-[#21232e] border-2 border-black rounded-2xl p-3.5 shadow-[0_3px_0_#000] space-y-2.5';
  const btn =
    'bg-gradient-to-b from-[#ffe56c] to-[#f5b822] text-black text-xs font-black px-3 py-1.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed';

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
          <div className="bg-[#233952] border-2 border-cyan-400/80 px-4 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2">
            <Building2 size={18} className="text-cyan-200 flex-shrink-0" />
            <span className="text-cyan-100 text-sm font-black tracking-wider">{t('title')}</span>
          </div>
        </div>
        <div className="flex items-center bg-[#151722] rounded-full px-2.5 py-1 border border-black text-xs font-mono font-black">
          <CurrencyIcon size={14} className="text-yellow-400 mr-1" />
          <span>{money(coins)}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
        {!isRegistered ? (
          <div className={`${card} text-center text-xs text-gray-300 font-bold py-8`}>{t('notRegistered')}</div>
        ) : (
          <>
            <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-3 shadow-[0_3px_0_#000] space-y-1.5">
              <div className="flex items-center justify-between text-xs font-black">
                <span>{t('summary.count', { count: companies.length })}</span>
                <span className="font-mono text-amber-300">{t('summary.valuation', { amount: money(companiesValue(companies)) })}</span>
              </div>
              {inChamber && (
                <div className="text-[10px] font-bold text-emerald-300">{t('summary.chamberActive')}</div>
              )}
              {sovietNow && (
                <div className="text-[10px] font-bold text-amber-200">{t('summary.sovietNotice')}</div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setTab('owned')}
                className={`py-2 rounded-xl border-2 border-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                  tab === 'owned' ? 'bg-cyan-400 text-black shadow-[0_2px_0_#000]' : 'bg-[#2d2f3d] text-gray-300'
                }`}
              >
                <Factory size={14} />
                <span>{t('tabs.owned')} ({companies.length})</span>
              </button>
              <button
                onClick={() => setTab('found')}
                className={`py-2 rounded-xl border-2 border-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                  tab === 'found' ? 'bg-cyan-400 text-black shadow-[0_2px_0_#000]' : 'bg-[#2d2f3d] text-gray-300'
                }`}
              >
                <PlusCircle size={14} />
                <span>{t('tabs.found')}</span>
              </button>
            </div>

            {tab === 'owned' ? (
              companies.length === 0 ? (
                <div className={`${card} text-center text-xs text-gray-400 font-bold py-8`}>{t('emptyOwned')}</div>
              ) : (
                <div className="space-y-2.5">
                  {companies.map((co) => {
                    const def = companyDefById(co.typeId);
                    const sellValue = Math.round(co.investedCapital * COMPANY_SELL_RATIO);
                    return (
                      <div key={co.uid} className={card}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-black text-white truncate">{co.name}</div>
                            <div className="text-[10px] text-gray-400 font-bold">
                              {def ? companyDefText(def).name : co.typeId} ·{' '}
                              {t('ownedCard.founded', {
                                year: co.foundedYear,
                                month: co.foundedMonth < 10 ? `0${co.foundedMonth}` : co.foundedMonth,
                              })}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-lg border shrink-0 ${
                              co.shutdownMonths > 0
                                ? 'bg-rose-950 text-rose-300 border-rose-500/50'
                                : 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                            }`}
                          >
                            {co.shutdownMonths > 0
                              ? t('ownedCard.shutdown', { months: co.shutdownMonths })
                              : t('ownedCard.running')}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="bg-[#181a24] rounded-xl p-2 border border-black">
                            <div className="text-[10px] text-gray-400 font-bold">
                              {t('ownedCard.capital', { amount: money(co.investedCapital) })}
                            </div>
                          </div>
                          <div className="bg-[#181a24] rounded-xl p-2 border border-black">
                            <div
                              className={`text-[10px] font-mono font-black ${
                                co.totalProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {t('ownedCard.totalProfit', { amount: money(co.totalProfit) })}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[10px] text-gray-400 font-bold">{t('ownedCard.laborLabel')}</div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              onClick={() => handleLaborMode(co, 'free')}
                              className={`py-1.5 rounded-xl border text-[11px] font-black cursor-pointer ${
                                co.laborMode === 'free'
                                  ? 'bg-emerald-500 text-black border-black'
                                  : 'bg-[#181a24] text-gray-300 border-black'
                              }`}
                            >
                              {t('ownedCard.laborFree')}
                            </button>
                            <button
                              onClick={() => handleLaborMode(co, 'slave')}
                              disabled={sovietNow}
                              className={`py-1.5 rounded-xl border text-[11px] font-black cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                co.laborMode === 'slave'
                                  ? 'bg-amber-400 text-black border-black'
                                  : 'bg-[#181a24] text-gray-300 border-black'
                              }`}
                            >
                              {t('ownedCard.laborSlave')}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="text-[10px] text-gray-400 font-bold">{t('ownedCard.managerLabel')}</div>
                          <select
                            value={co.managerId ?? ''}
                            onChange={(e) => handleManager(co, e.target.value)}
                            className="w-full bg-[#181a24] text-white text-xs font-bold px-2.5 py-2 rounded-xl border border-black focus:outline-none focus:border-cyan-400 cursor-pointer"
                          >
                            <option value="">{t('ownedCard.managerNone')}</option>
                            {livingAdultKin.map((kin) => (
                              <option key={kin.id} value={kin.id}>
                                {kin.name} ({relationLabel(kin.relation)} · {kin.age})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex justify-end pt-1 border-t border-white/10">
                          <button
                            onClick={() => handleSell(co.uid)}
                            className="bg-[#2d3042] hover:bg-rose-900/70 text-gray-200 hover:text-white text-[11px] font-black px-3 py-1.5 rounded-xl border-2 border-black cursor-pointer"
                          >
                            {t('ownedCard.sellBtn', { amount: money(sellValue) })}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="space-y-2.5">
                {COMPANY_DEFS.map((def) => {
                  const dt = companyDefText(def);
                  const capital = companyCapitalAt(def, gameYear, gameMonth);
                  const ownedCount = companies.filter((c) => c.typeId === def.id).length;
                  const check = canFoundCompany(def.id, companies, foundCtx);

                  return (
                    <div key={def.id} className={card}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-black text-white">{dt.name}</div>
                          <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                            {t('foundCard.ownedCount', { count: ownedCount, max: def.maxCount })}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-black text-amber-300">
                            {t('foundCard.capital', { amount: money(capital) })}
                          </div>
                          <div className="text-[10px] text-emerald-300 font-bold">
                            {t('foundCard.yield', { pct: (def.annualYield * 100).toFixed(1) })} ·{' '}
                            {t('foundCard.failRisk', { pct: (def.annualFailureChance * 100).toFixed(1) })}
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-gray-300 font-bold leading-relaxed">{dt.desc}</p>

                      <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                        {def.warBonus > 0 && (
                          <span className="bg-amber-950/70 text-amber-200 border border-amber-500/40 px-1.5 py-0.5 rounded">
                            {t('foundCard.warBonus', { pct: Math.round(def.warBonus * 100) })}
                          </span>
                        )}
                        {def.russianTaxPenalty > 0 && (
                          <span className="bg-rose-950/70 text-rose-200 border border-rose-500/40 px-1.5 py-0.5 rounded">
                            {t('foundCard.russianTax', { pct: (def.russianTaxPenalty * 100).toFixed(1) })}
                          </span>
                        )}
                        {def.strikeAffected && (
                          <span className="bg-orange-950/70 text-orange-200 border border-orange-500/40 px-1.5 py-0.5 rounded">
                            {t('foundCard.strikeRisk')}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded border ${
                            def.nationalizedIn1920
                              ? 'bg-red-950/70 text-red-200 border-red-500/40'
                              : 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40'
                          }`}
                        >
                          {def.nationalizedIn1920 ? t('foundCard.nationalize1920') : t('foundCard.survive1920')}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                        <div className="text-[10px] font-bold text-rose-300 min-w-0">
                          {!check.ok ? reasonText(check) : null}
                        </div>
                        <button onClick={() => handleFound(def.id)} disabled={!check.ok} className={btn}>
                          {t('foundCard.foundBtn')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
