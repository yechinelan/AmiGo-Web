import React from 'react';
import { ChevronLeft, Landmark, Shield, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import { activeCpiShock, buildCpiSeries, cpiIndex, cpiMultiplier, wageCpiMultiplier } from '../lib/cpi';
import { isSovietEra } from '../lib/historicalEvents';
import { DEPENDENT_CHILD_MAX_AGE, calculateLivingCost } from '../lib/livingCost';
import { ageAt, childLifespan, FamilyMemberView, FamilyState } from '../lib/family';
import { loadRetainers, monthlyRetainerCosts } from '../lib/retainers';
import { activeFarmLinkages, loadFarms } from '../lib/farm';
import { loadEducation } from '../lib/education';
import { CurrencyIcon } from './CurrencyIcon';

/** 物价指数与月度生活账单弹窗属性 */
export interface CostModalProps {
  onClose: () => void;
  coins: number;
  isRegistered: boolean;
  age: number;
  classId: string;
  gameYear: number;
  gameMonth: number;
  family: FamilyState;
  familyMembers: FamilyMemberView[];
  onOpenRetainers?: () => void;
}

/** 帝国物价指数与生活成本弹窗：展示 1870–1920 CPI 曲线、当月生活账单拆解与奴仆私装开支 */
export const CostModal: React.FC<CostModalProps> = ({
  onClose,
  coins,
  isRegistered,
  age,
  classId,
  gameYear,
  gameMonth,
  family,
  familyMembers,
  onOpenRetainers,
}) => {
  const { t } = useTranslation('cost');
  const money = (n: number) => `${n.toLocaleString()} ${CURRENCY.symbol}`;

  const currentIdx = cpiIndex(gameYear, gameMonth);
  const currentMult = cpiMultiplier(gameYear, gameMonth);
  const wageMult = wageCpiMultiplier(gameYear, gameMonth);
  const shock = activeCpiShock(gameYear);
  const shockKey = isSovietEra(gameYear, gameMonth) ? ('soviet' as const) : (shock?.labelKey ?? null);
  const series = buildCpiSeries(1870, Math.max(1920, gameYear));
  const maxIdx = Math.max(...series.map((p) => p.index), 260);
  const minIdx = 90;

  const retainers = loadRetainers();
  const retainerCost = monthlyRetainerCosts(retainers, gameYear, gameMonth);
  const farmLinkages = activeFarmLinkages(loadFarms());
  const education = loadEducation();
  const hasLivingParent = familyMembers.some((m) => m.kin === 'parent' && !m.isPlayer && m.status !== '已故');
  const spouseMember = familyMembers.find((m) => m.id === 'spouse' && m.status !== '已故');
  const minorChildrenCount = family.children.filter((c) => {
    const cAge = ageAt(c.birthYear, c.birthMonth, gameYear, gameMonth);
    return cAge >= 0 && cAge < DEPENDENT_CHILD_MAX_AGE && cAge < childLifespan(c);
  }).length;

  const living = calculateLivingCost({
    classId,
    age,
    year: gameYear,
    month: gameMonth,
    hasLivingParent,
    hasSpouse: Boolean(spouseMember),
    spouseEmployed: Boolean(spouseMember && (spouseMember.income ?? 0) > 0),
    minorChildrenCount,
    domesticSlaves: retainers.domesticSlaves,
    hiredServants: retainers.hiredServants,
    farmGrainDiscountRate: farmLinkages.grainLivingDiscountRate,
    enrolledHigher: education.enrollment?.stage === 'higher',
  });

  const width = 320;
  const height = 110;
  const padX = 12;
  const padY = 12;
  const points = series
    .map((p, idx) => {
      const x = padX + (idx / Math.max(1, series.length - 1)) * (width - padX * 2);
      const y = height - padY - ((p.index - minIdx) / Math.max(1, maxIdx - minIdx)) * (height - padY * 2);
      return { x, y, ...p };
    });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const currentPoint = points.find((p) => p.year === gameYear) ?? points[points.length - 1];

  const card = 'bg-[#21232e] border-2 border-black rounded-2xl p-3.5 shadow-[0_3px_0_#000]';

  return (
    <div className="absolute inset-0 bg-[#161822] flex flex-col z-50 animate-in slide-in-from-bottom-4 duration-200 overflow-hidden font-sans text-white">
      <div className="relative w-full h-16 bg-[#1f2230] border-b-2 border-black shadow-[0_4px_10px_rgba(0,0,0,0.5)] z-20 flex items-center justify-between px-3 flex-shrink-0">
        <button
          onClick={onClose}
          className="p-2 bg-[#2d3042] hover:bg-[#393d54] border-2 border-black rounded-xl active:translate-y-0.5 shadow-[0_2px_0_#000] cursor-pointer text-white flex items-center justify-center"
        >
          <ChevronLeft size={20} className="text-white" strokeWidth={3} />
        </button>
        <div className="flex-1 flex items-center justify-center pointer-events-none px-2">
          <div className="bg-[#234147] border-2 border-cyan-400/80 px-5 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2">
            <Landmark size={18} className="text-cyan-200 flex-shrink-0" />
            <span className="text-cyan-100 text-sm font-black tracking-widest">{t('title')}</span>
          </div>
        </div>
        <div className="flex items-center bg-[#151722] rounded-full px-2.5 py-1 border border-black text-xs font-mono font-black">
          <CurrencyIcon size={14} className="text-yellow-400 mr-1" />
          <span>{money(coins)}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <div className={`${card} space-y-2.5`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black text-cyan-300">
              <TrendingUp size={15} />
              <span>{t('cpiTitle', { year: gameYear })}</span>
            </div>
            <span className="text-xs font-mono font-black bg-cyan-950/80 text-cyan-200 px-2 py-0.5 rounded-lg border border-cyan-500/40">
              CPI {currentIdx} ({currentMult.toFixed(2)}×)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-[#181a24] rounded-xl p-2.5 border border-black">
              <div className="text-[10px] text-gray-400 font-bold">{t('wageLag')}</div>
              <div className="font-mono font-black text-white mt-0.5">{wageMult.toFixed(2)}×</div>
            </div>
            <div className="bg-[#181a24] rounded-xl p-2.5 border border-black">
              <div className="text-[10px] text-gray-400 font-bold">{t('realPurchasingPower')}</div>
              <div className="font-mono font-black text-amber-300 mt-0.5">
                {Math.round((wageMult / Math.max(0.01, currentMult)) * 100)}%
              </div>
            </div>
          </div>

          {shockKey && (
            <div className="bg-amber-950/60 border border-amber-500/50 rounded-xl px-3 py-2 text-[11px] font-bold text-amber-200">
              {t(`shocks.${shockKey}`)}
            </div>
          )}

          <div className="bg-[#151722] rounded-xl border border-black p-2">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28">
              <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#334155" strokeWidth="1" />
              <polyline fill="none" stroke="#38bdf8" strokeWidth="2.5" points={polyline} />
              {currentPoint && (
                <circle cx={currentPoint.x} cy={currentPoint.y} r="4.5" fill="#fbbf24" stroke="#000" strokeWidth="1.5" />
              )}
            </svg>
            <div className="flex justify-between text-[9px] text-gray-400 font-mono px-1">
              <span>1870 (100)</span>
              <span>1895</span>
              <span>1920 ({series[series.length - 1]?.index})</span>
            </div>
          </div>
          <p className="text-[10px] text-gray-400 font-bold">{t('noSubsidyNote')}</p>
        </div>

        {isRegistered && (
          <div className={`${card} space-y-2`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-white">{t('livingTitle')}</span>
              <span className="font-mono font-black text-sm text-rose-300">
                {living.coveredByParents ? t('coveredByParents') : money(living.totalCost)}
              </span>
            </div>
            {!living.coveredByParents && (
              <div className="space-y-1 text-[11px] border-t border-white/10 pt-2">
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('baseClass')}</span>
                  <span className="font-mono font-black text-white">{money(living.baseCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('spouseCost')}</span>
                  <span className="font-mono font-black text-white">{money(living.spouseCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300 font-bold">{t('childrenCost', { count: minorChildrenCount })}</span>
                  <span className="font-mono font-black text-white">{money(living.childrenCost)}</span>
                </div>
                {living.serviceDiscountAmount > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span className="font-bold">
                      {t('serviceDiscount', { pct: Math.round(living.serviceDiscountRate * 100) })}
                    </span>
                    <span className="font-mono font-black">-{money(living.serviceDiscountAmount)}</span>
                  </div>
                )}
                {living.farmGrainDiscountAmount > 0 && (
                  <div className="flex justify-between text-lime-300">
                    <span className="font-bold">
                      {t('farmGrainDiscount', { pct: Math.round(living.farmGrainDiscountRate * 100) })}
                    </span>
                    <span className="font-mono font-black">-{money(living.farmGrainDiscountAmount)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {isRegistered && (
          <div className={`${card} space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-white">{t('retainersTitle')}</div>
                <div className="text-[11px] text-amber-300 font-mono font-black mt-0.5">
                  {t('retainersMonthly', { amount: money(retainerCost.total) })}
                </div>
              </div>
              {onOpenRetainers && (
                <button
                  onClick={onOpenRetainers}
                  className="bg-amber-400 hover:bg-amber-300 text-black text-xs font-black px-3 py-2 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer flex items-center gap-1 shrink-0"
                >
                  <Shield size={14} />
                  <span>{t('manageRetainers')}</span>
                </button>
              )}
            </div>
            <div className="text-[10px] text-gray-400 font-bold">
              {t('retainersSummary', {
                domestic: retainers.domesticSlaves,
                servants: retainers.hiredServants,
                estate: retainers.estateSlaves,
                troops: retainers.privateTroops,
                guards: retainers.swornGuards,
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
