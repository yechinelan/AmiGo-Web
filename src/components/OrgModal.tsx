import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Flag, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import { loadEducation } from '../lib/education';
import { type FamilyState, renounceRepReward, renounceTitleForRevolution } from '../lib/family';
import { addLifeLog } from '../lib/lifeLog';
import type { ClassId } from '../lib/lineage';
import {
  ORGS,
  ORG_DONATE_TIERS,
  OrgId,
  OrgState,
  canJoinOrg,
  canRenounceToJoinBolshevik,
  donateToOrg,
  joinOrg,
  leaveOrg,
  loadOrg,
  orgById,
  orgDonateCostAt,
  orgMonthlyDuesAt,
  orgText,
  saveOrg,
} from '../lib/org';
import { isInPrison } from '../lib/prison';
import { loadRetainers, saveRetainers } from '../lib/retainers';
import { unlockAchievement } from '../lib/achievements';
import {
  ACHIEVEMENT_REBEL_PRINCE,
  loadRoyalRevolution,
  recordRoyalRenunciation,
  saveRoyalRevolution,
} from '../lib/royalRevolution';
import { CurrencyIcon } from './CurrencyIcon';

/** 社团政党弹窗属性 */
export interface OrgModalProps {
  onClose: () => void;
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  changeReputation: (delta: number) => void;
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  reputation: number;
  gameYear: number;
  gameMonth: number;
  secretSocietyInvited: boolean;
  family: FamilyState;
  setFamily: React.Dispatch<React.SetStateAction<FamilyState>>;
  onGrantSecretSociety: () => void;
}

/** 社团政党弹窗：加入或退出商会、学会、反俄秘密结社与布尔什维克支部，并支持自愿捐助与贵族皇族弃爵投义 */
export const OrgModal: React.FC<OrgModalProps> = ({
  onClose,
  coins,
  setCoins,
  changeReputation,
  isRegistered,
  age,
  classId,
  reputation,
  gameYear,
  gameMonth,
  secretSocietyInvited,
  setFamily,
  onGrantSecretSociety,
}) => {
  const { t } = useTranslation('org');
  const [orgState, setOrgState] = useState<OrgState>(loadOrg);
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
  const edu = loadEducation();
  const inPrison = isInPrison();
  const currentOrg = orgById(orgState.orgId);

  const joinCtx = {
    isRegistered,
    age,
    classId,
    reputation,
    year: gameYear,
    month: gameMonth,
    inPrison,
    secretSocietyInvited,
    education: edu,
  };

  const handleJoin = (orgId: OrgId) => {
    const check = canJoinOrg(orgId, orgState, joinCtx);
    if (!check.ok) {
      showToast(t(`reasons.${check.reason}` as never) as string);
      return;
    }
    const def = orgById(orgId)!;
    const next = joinOrg(orgId, gameYear, gameMonth);
    setOrgState(next);
    saveOrg(next);
    addLifeLog('大事', `加入${def.name}`, `正式成为「${def.name}」成员。`, undefined, {
      key: 'orgJoined',
      params: { orgId: def.id, name: def.name },
    });
    showToast(t('toast.joined', { name: orgText(def).name }));
  };

  const handleRenounceJoinBolshevik = () => {
    if (!canRenounceToJoinBolshevik(orgState, joinCtx)) {
      return;
    }
    if (classId !== 'noble' && classId !== 'royal') {
      return;
    }
    const def = orgById('bolshevik')!;
    const retainers = loadRetainers();
    const troops = retainers.privateTroops;
    if (troops > 0) {
      saveRetainers({ ...retainers, privateTroops: 0 });
    }
    const repGain = renounceRepReward(classId, troops);
    setFamily((prev) => renounceTitleForRevolution(prev, gameYear, gameMonth, troops, 'bolshevik').state);
    saveRoyalRevolution(recordRoyalRenunciation(loadRoyalRevolution(), classId, troops));
    unlockAchievement(ACHIEVEMENT_REBEL_PRINCE);
    onGrantSecretSociety();
    changeReputation(repGain);
    const next = joinOrg('bolshevik', gameYear, gameMonth);
    setOrgState(next);
    saveOrg(next);
    addLifeLog(
      '大事',
      '弃爵带兵投义',
      `放弃旧爵位转为平民，率 ${troops} 名私兵投身布尔什维克阵营，声望 +${repGain}。`,
      undefined,
      { key: 'titleRenounced', params: { fromClassId: classId, troops, rep: repGain } },
    );
    addLifeLog('大事', `加入${def.name}`, `正式成为「${def.name}」成员。`, undefined, {
      key: 'orgJoined',
      params: { orgId: def.id, name: def.name },
    });
    showToast(t('toast.renouncedJoined', { troops, rep: repGain, name: orgText(def).name }));
  };

  const handleLeave = () => {
    if (!currentOrg) {
      return;
    }
    const next = leaveOrg();
    setOrgState(next);
    saveOrg(next);
    addLifeLog('大事', `退出${currentOrg.name}`, `办理退会手续，脱离「${currentOrg.name}」。`, undefined, {
      key: 'orgLeft',
      params: { orgId: currentOrg.id, name: currentOrg.name },
    });
    showToast(t('toast.left', { name: orgText(currentOrg).name }));
  };

  const handleDonate = (tierIndex: number) => {
    if (!currentOrg || !currentOrg.voluntaryDonation) {
      return;
    }
    const tier = ORG_DONATE_TIERS[tierIndex];
    if (!tier) {
      return;
    }
    const cost = orgDonateCostAt(tier.baseAmount, gameYear, gameMonth);
    if (coins < cost) {
      showToast(t('toast.donateNoCash', { amount: money(cost) }));
      return;
    }
    const res = donateToOrg(orgState, tierIndex, gameYear, gameMonth);
    setCoins((prev) => Math.max(0, prev - res.cost));
    setOrgState(res.state);
    saveOrg(res.state);
    if (res.repGain > 0) {
      changeReputation(res.repGain);
    }
    addLifeLog('财富', `捐助${currentOrg.name}`, `向「${currentOrg.name}」自愿捐助活动经费 ${money(res.cost)}。`, undefined, {
      key: 'orgDonated',
      params: { orgId: currentOrg.id, name: currentOrg.name, amount: money(res.cost) },
    });
    showToast(
      res.repGain > 0
        ? t('toast.donatedRep', { name: orgText(currentOrg).name, amount: money(res.cost), rep: res.repGain })
        : t('toast.donatedPlain', { name: orgText(currentOrg).name, amount: money(res.cost) }),
    );
  };

  const monthKey = gameYear * 12 + gameMonth;
  const card = 'bg-[#21232e] border-2 border-black rounded-2xl p-3.5 shadow-[0_3px_0_#000] space-y-2';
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
          <div className="bg-[#38274d] border-2 border-purple-400/80 px-4 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2">
            <Users size={18} className="text-purple-200 flex-shrink-0" />
            <span className="text-purple-100 text-sm font-black tracking-wider">{t('title')}</span>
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
            <div className={card}>
              <div className="flex items-center gap-1.5 text-xs font-black text-purple-300">
                <Flag size={14} />
                <span>{t('current.title')}</span>
              </div>
              {currentOrg ? (
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-black text-white">{orgText(currentOrg).name}</div>
                      <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                        {t('current.since', {
                          year: orgState.joinedYear,
                          month: orgState.joinedMonth < 10 ? `0${orgState.joinedMonth}` : orgState.joinedMonth,
                        })}{' '}
                        ·{' '}
                        {currentOrg.baseMonthlyDues > 0
                          ? t('current.dues', { amount: money(orgMonthlyDuesAt(currentOrg, gameYear, gameMonth)) })
                          : t('current.freeDues')}
                      </div>
                    </div>
                    <button
                      onClick={handleLeave}
                      className="bg-rose-900/70 hover:bg-rose-800 text-rose-100 text-[10px] font-black px-2.5 py-1.5 rounded-xl border border-black cursor-pointer shrink-0"
                    >
                      {t('current.leaveBtn')}
                    </button>
                  </div>
                  <p className="text-[11px] text-emerald-300 font-bold leading-relaxed">{orgText(currentOrg).perks}</p>

                  {currentOrg.voluntaryDonation && (
                    <div className="bg-[#181a24] border border-black rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-gray-300">{t('current.donateTitle')}</span>
                        <span className="text-amber-300 font-mono">
                          {t('current.donated', { amount: money(orgState.totalDonated) })}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {ORG_DONATE_TIERS.map((tier, idx) => {
                          const amt = orgDonateCostAt(tier.baseAmount, gameYear, gameMonth);
                          return (
                            <button
                              key={tier.baseAmount}
                              onClick={() => handleDonate(idx)}
                              disabled={coins < amt}
                              className="bg-purple-700 hover:bg-purple-600 text-white text-[10px] font-black py-1.5 px-2 rounded-lg border border-black cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {t('current.donateBtn', { amount: money(amt), rep: tier.repGain })}
                            </button>
                          );
                        })}
                      </div>
                      {orgState.lastDonateMonth === monthKey && (
                        <div className="text-[10px] text-gray-400 font-bold">{t('current.donatedThisMonth')}</div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-gray-400 font-bold">{t('current.none')}</div>
              )}
            </div>

            <div className="text-xs font-black text-gray-300 px-1">{t('directoryTitle')}</div>

            <div className="space-y-2.5">
              {ORGS.map((org) => {
                const ot = orgText(org);
                const dues = orgMonthlyDuesAt(org, gameYear, gameMonth);
                const check = canJoinOrg(org.id, orgState, joinCtx);
                const isMember = orgState.orgId === org.id;
                const canRenounceJoin = org.id === 'bolshevik' && canRenounceToJoinBolshevik(orgState, joinCtx);
                const troopsNow = canRenounceJoin ? loadRetainers().privateTroops : 0;
                const renounceRep =
                  canRenounceJoin && (classId === 'noble' || classId === 'royal')
                    ? renounceRepReward(classId, troopsNow)
                    : 0;

                return (
                  <div key={org.id} className={card}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white">{ot.name}</div>
                        <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                          {t('card.minYear', { year: org.minYear })} · {t('card.minAge', { age: org.minAge })}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-black text-amber-300 shrink-0">
                        {dues > 0 ? t('card.dues', { amount: money(dues) }) : t('card.free')}
                      </span>
                    </div>

                    <p className="text-[11px] text-gray-300 font-bold leading-relaxed">{ot.desc}</p>
                    <p className="text-[11px] text-emerald-300 font-bold leading-relaxed">{ot.perks}</p>

                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      {org.monthlyArrestChance > 0 && (
                        <span className="bg-rose-950/70 text-rose-200 border border-rose-500/40 px-1.5 py-0.5 rounded">
                          {t('card.arrestRisk')}
                        </span>
                      )}
                      {org.empireOnly && (
                        <span className="bg-amber-950/70 text-amber-200 border border-amber-500/40 px-1.5 py-0.5 rounded">
                          {t('card.empireOnly')}
                        </span>
                      )}
                      {org.id === 'bolshevik' && (
                        <span className="bg-emerald-950/70 text-emerald-200 border border-emerald-500/40 px-1.5 py-0.5 rounded">
                          {t('card.legalSoviet')}
                        </span>
                      )}
                      {org.id === 'eagle_society' && secretSocietyInvited && (
                        <span className="bg-purple-950/80 text-purple-200 border border-purple-400/50 px-1.5 py-0.5 rounded">
                          {t('card.invitedBadge')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                      <div className="text-[10px] font-bold text-rose-300 min-w-0">
                        {isMember ? (
                          <span className="text-purple-300">{t('card.joinedBadge')}</span>
                        ) : canRenounceJoin ? (
                          <span className="text-amber-300">
                            {t('card.renounceHint', { troops: troopsNow, rep: renounceRep })}
                          </span>
                        ) : !check.ok ? (
                          (t(`reasons.${check.reason}` as never) as string)
                        ) : null}
                      </div>
                      {canRenounceJoin ? (
                        <button
                          onClick={handleRenounceJoinBolshevik}
                          className="bg-gradient-to-b from-rose-500 to-red-700 text-amber-100 text-xs font-black px-3 py-1.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer shrink-0"
                        >
                          {t('card.renounceJoinBtn')}
                        </button>
                      ) : (
                        <button onClick={() => handleJoin(org.id)} disabled={!check.ok} className={btn}>
                          {isMember ? t('card.joinedBadge') : t('card.joinBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
