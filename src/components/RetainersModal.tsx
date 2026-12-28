import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Shield, Swords, Unlock, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import { adjustForCpi } from '../lib/cpi';
import { FamilyState, emancipateFamily } from '../lib/family';
import { loadOwnedProperties } from '../lib/housing';
import { addLifeLog } from '../lib/lifeLog';
import type { ClassId } from '../lib/lineage';
import { recordOnRelease, saveCriminalRecord } from '../lib/prison';
import {
  DOMESTIC_SLAVE_CAP,
  DOMESTIC_SLAVE_PRICE,
  ESTATE_SLAVE_CAP,
  ESTATE_SLAVE_PRICE,
  ESTATE_SLAVE_RANCH_BONUS,
  ESTATE_SLAVE_UPKEEP_DISCOUNT,
  FREE_SLAVE_REPUTATION,
  HIRED_SERVANT_CAP,
  HIRED_SERVANT_WAGE,
  PRIVATE_TROOP_CAP,
  PRIVATE_TROOP_SUSPICION_THRESHOLD,
  PRIVATE_TROOP_WAGE,
  RetainerKind,
  RetainerState,
  SLAVE_REPUTATION,
  SWORN_GUARD_PRICE,
  SWORN_GUARD_REPUTATION,
  SWORN_GUARD_WAGE,
  loadRetainers,
  monthlyRetainerCosts,
  privateTroopInfluenceBonus,
  privateTroopPrice,
  retainerAddBlocked,
  saveRetainers,
  swornGuardCap,
} from '../lib/retainers';
import {
  CRIME_FUGITIVE_SLAVE,
  DEFAULT_SLAVE_STATUS,
  SELF_ESCAPE_RECORD_YEARS,
  SlaveStatus,
  currentRedemptionCost,
  loadSlaveStatus,
  resolveSelfEscape,
  saveSlaveStatus,
  selfEscapeChance,
} from '../lib/slavery';
import { SLAVE_FOOD, loadVehicles } from '../lib/vehicles';
import { CurrencyIcon } from './CurrencyIcon';

/** 府邸奴仆、私装管理与奴籍脱籍弹窗属性 */
export interface RetainersModalProps {
  onClose: () => void;
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  health: number;
  setHealth: React.Dispatch<React.SetStateAction<number>>;
  changeReputation: (delta: number) => void;
  isRegistered: boolean;
  classId: string;
  gameYear: number;
  gameMonth: number;
  secretSocietyInvited: boolean;
  family: FamilyState;
  setFamily: React.Dispatch<React.SetStateAction<FamilyState>>;
}

/** 府邸蓄养与私装弹窗：自由身份可管理家奴、自由仆从、庄园奴工、私兵与死士；奴籍身份可攒钱赎身或冒险逃亡 */
export const RetainersModal: React.FC<RetainersModalProps> = ({
  onClose,
  coins,
  setCoins,
  health,
  setHealth,
  changeReputation,
  isRegistered,
  classId,
  gameYear,
  gameMonth,
  secretSocietyInvited,
  family,
  setFamily,
}) => {
  const { t } = useTranslation('retainers');
  const [tab, setTab] = useState<'household' | 'armed'>('household');
  const [retainers, setRetainers] = useState<RetainerState>(loadRetainers);
  const [slaveStatus, setSlaveStatus] = useState<SlaveStatus>(loadSlaveStatus);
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
  const updateRetainers = (next: RetainerState) => {
    setRetainers(next);
    saveRetainers(next);
  };

  const vehicles = loadVehicles();
  const properties = loadOwnedProperties();
  const hasRanchOrEstate = vehicles.includes('ranch') || properties.some((p) => p.category === '豪华庄园');
  const ctx = {
    isRegistered,
    classId,
    coins,
    year: gameYear,
    month: gameMonth,
    retainers,
    hasRanchOrEstate,
    secretSocietyInvited,
  };
  const costs = monthlyRetainerCosts(retainers, gameYear, gameMonth);
  const slaveFoodNow = adjustForCpi(SLAVE_FOOD, gameYear, gameMonth);
  const servantWageNow = adjustForCpi(HIRED_SERVANT_WAGE, gameYear, gameMonth);
  const troopPriceNow = privateTroopPrice(gameYear);
  const troopWageNow = adjustForCpi(PRIVATE_TROOP_WAGE, gameYear, gameMonth);
  const guardWageNow = adjustForCpi(SWORN_GUARD_WAGE, gameYear, gameMonth);

  const currentMonthIndex = gameYear * 12 + gameMonth;

  const handleAdd = (kind: RetainerKind) => {
    const blocked = retainerAddBlocked(kind, ctx);
    if (blocked) {
      showToast(blocked);
      return;
    }
    if (kind === 'domesticSlave') {
      setCoins((c) => Math.max(0, c - DOMESTIC_SLAVE_PRICE));
      changeReputation(SLAVE_REPUTATION);
      updateRetainers({ ...retainers, domesticSlaves: retainers.domesticSlaves + 1, lastSlaveBuyMonth: currentMonthIndex });
      addLifeLog('财富', '购入家奴', `花费 ${money(DOMESTIC_SLAVE_PRICE)} 购入 1 名家奴照料府邸，声望 ${SLAVE_REPUTATION}。`, undefined, {
        key: 'domesticSlaveBought',
        params: { price: money(DOMESTIC_SLAVE_PRICE), rep: SLAVE_REPUTATION },
      });
      showToast(t('toast.boughtDomestic', { rep: SLAVE_REPUTATION }));
    } else if (kind === 'hiredServant') {
      updateRetainers({ ...retainers, hiredServants: retainers.hiredServants + 1 });
      showToast(t('toast.hiredServant', { wage: money(servantWageNow) }));
    } else if (kind === 'estateSlave') {
      setCoins((c) => Math.max(0, c - ESTATE_SLAVE_PRICE));
      changeReputation(SLAVE_REPUTATION);
      updateRetainers({ ...retainers, estateSlaves: retainers.estateSlaves + 1, lastSlaveBuyMonth: currentMonthIndex });
      addLifeLog('财富', '购入庄园奴工', `花费 ${money(ESTATE_SLAVE_PRICE)} 购入 1 名马场/庄园奴工，声望 ${SLAVE_REPUTATION}。`, undefined, {
        key: 'estateSlaveBought',
        params: { price: money(ESTATE_SLAVE_PRICE), rep: SLAVE_REPUTATION },
      });
      showToast(t('toast.boughtEstate', { rep: SLAVE_REPUTATION }));
    } else if (kind === 'privateTroop') {
      setCoins((c) => Math.max(0, c - troopPriceNow));
      updateRetainers({ ...retainers, privateTroops: retainers.privateTroops + 1 });
      addLifeLog('财富', '招募私兵', `花费 ${money(troopPriceNow)} 招募并武装 1 名府中私兵。`, undefined, {
        key: 'privateTroopRecruited',
        params: { price: money(troopPriceNow) },
      });
      showToast(t('toast.recruitedTroop'));
    } else if (kind === 'swornGuard') {
      setCoins((c) => Math.max(0, c - SWORN_GUARD_PRICE));
      changeReputation(SWORN_GUARD_REPUTATION);
      updateRetainers({ ...retainers, swornGuards: retainers.swornGuards + 1 });
      addLifeLog('大事', '蓄养死士', `秘耗 ${money(SWORN_GUARD_PRICE)} 招纳 1 名死士贴身护卫，声望 ${SWORN_GUARD_REPUTATION}。`, undefined, {
        key: 'swornGuardRecruited',
        params: { price: money(SWORN_GUARD_PRICE), rep: SWORN_GUARD_REPUTATION },
      });
      showToast(t('toast.recruitedGuard', { rep: SWORN_GUARD_REPUTATION }));
    }
  };

  const handleRelease = (kind: RetainerKind) => {
    const canGainFreeRep = retainers.lastSlaveBuyMonth !== currentMonthIndex;
    if (kind === 'domesticSlave' && retainers.domesticSlaves > 0) {
      updateRetainers({ ...retainers, domesticSlaves: retainers.domesticSlaves - 1 });
      const gained = canGainFreeRep ? FREE_SLAVE_REPUTATION : 0;
      if (gained > 0) {
        changeReputation(gained);
      }
      showToast(t('toast.freedSlave', { rep: gained }));
    } else if (kind === 'hiredServant' && retainers.hiredServants > 0) {
      updateRetainers({ ...retainers, hiredServants: retainers.hiredServants - 1 });
      showToast(t('toast.dismissedServant'));
    } else if (kind === 'estateSlave' && retainers.estateSlaves > 0) {
      updateRetainers({ ...retainers, estateSlaves: retainers.estateSlaves - 1 });
      const gained = canGainFreeRep ? FREE_SLAVE_REPUTATION : 0;
      if (gained > 0) {
        changeReputation(gained);
      }
      showToast(t('toast.freedSlave', { rep: gained }));
    } else if (kind === 'privateTroop' && retainers.privateTroops > 0) {
      updateRetainers({ ...retainers, privateTroops: retainers.privateTroops - 1 });
      showToast(t('toast.disbandedTroop'));
    } else if (kind === 'swornGuard' && retainers.swornGuards > 0) {
      updateRetainers({ ...retainers, swornGuards: retainers.swornGuards - 1 });
      showToast(t('toast.dismissedGuard'));
    }
  };

  const redemptionCost = currentRedemptionCost(slaveStatus, gameYear, gameMonth);
  const escapeChancePct = Math.round(selfEscapeChance(gameYear) * 100);

  const handleRedeem = () => {
    if (classId !== 'slave') {
      return;
    }
    if (coins < redemptionCost) {
      showToast(t('toast.redeemNoMoney', { amount: money(redemptionCost) }));
      return;
    }
    setCoins((prev) => Math.max(0, prev - redemptionCost));
    setFamily((prev) => emancipateFamily(prev, 'commoner', gameYear, gameMonth, `支付赎身款 ${money(redemptionCost)}，正式重获自由。`));
    const cleared = { ...DEFAULT_SLAVE_STATUS };
    setSlaveStatus(cleared);
    saveSlaveStatus(cleared);
    addLifeLog('大事', '赎身脱籍', `向主人缴足赎身款 ${money(redemptionCost)}，脱离奴籍成为自由平民。`, undefined, {
      key: 'slaveRedeemed',
      params: { amount: money(redemptionCost) },
    });
    showToast(t('toast.redeemed'));
  };

  const handleEscape = () => {
    if (classId !== 'slave') {
      return;
    }
    const res = resolveSelfEscape(slaveStatus, gameYear);
    if (!res.ok) {
      showToast(t('toast.escapeCooldown', { months: res.cooldownMonths }));
      return;
    }
    if (res.escaped) {
      setFamily((prev) => emancipateFamily(prev, 'beggar', gameYear, gameMonth, '趁夜冒险逃亡成功，流落市井成为自由身。'));
      saveCriminalRecord(recordOnRelease(CRIME_FUGITIVE_SLAVE, gameYear, gameMonth, SELF_ESCAPE_RECORD_YEARS));
      const cleared = { ...DEFAULT_SLAVE_STATUS };
      setSlaveStatus(cleared);
      saveSlaveStatus(cleared);
      addLifeLog('大事', '冒险逃亡脱籍', `逃离奴主掌控成为自由人，但背负 ${SELF_ESCAPE_RECORD_YEARS} 年逃奴通缉前科。`, undefined, {
        key: 'slaveEscapedSuccess',
        params: { years: SELF_ESCAPE_RECORD_YEARS },
      });
      showToast(t('toast.escapedSuccess', { years: SELF_ESCAPE_RECORD_YEARS }));
      return;
    }
    setSlaveStatus(res.nextStatus);
    saveSlaveStatus(res.nextStatus);
    setHealth(Math.max(1, health - res.healthLoss));
    addLifeLog('健康', '逃亡失败受刑', `逃跑途中被抓回鞭笞，健康 -${res.healthLoss}，半年内严加看管。`, undefined, {
      key: 'slaveEscapedFail',
      params: { loss: res.healthLoss },
    });
    showToast(t('toast.escapedFail', { loss: res.healthLoss }));
  };

  const card = 'bg-[#21232e] border-2 border-black rounded-2xl p-3.5 shadow-[0_3px_0_#000] space-y-2';
  const btn =
    'bg-gradient-to-b from-[#ffe56c] to-[#f5b822] text-black text-xs font-black px-3 py-2 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed';
  const grayBtn =
    'bg-[#2b2f42] hover:bg-[#363b53] text-gray-200 text-xs font-black px-3 py-2 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed';

  const domesticCap = DOMESTIC_SLAVE_CAP[classId as ClassId] ?? 0;
  const servantCap = HIRED_SERVANT_CAP[classId as ClassId] ?? 0;
  const troopCap = PRIVATE_TROOP_CAP[classId as ClassId] ?? 0;
  const guardCap = swornGuardCap(classId, secretSocietyInvited);
  const blockedDomestic = retainerAddBlocked('domesticSlave', ctx);
  const blockedServant = retainerAddBlocked('hiredServant', ctx);
  const blockedEstate = retainerAddBlocked('estateSlave', ctx);
  const blockedTroop = retainerAddBlocked('privateTroop', ctx);
  const blockedGuard = retainerAddBlocked('swornGuard', ctx);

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
          <div className="bg-[#33273d] border-2 border-amber-400/80 px-4 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2">
            <Shield size={17} className="text-amber-300 flex-shrink-0" />
            <span className="text-amber-100 text-sm font-black tracking-wider">
              {classId === 'slave' ? t('slaveSelfTitle') : t('title')}
            </span>
          </div>
        </div>
        <div className="flex items-center bg-[#151722] rounded-full px-2.5 py-1 border border-black text-xs font-mono font-black">
          <CurrencyIcon size={14} className="text-yellow-400 mr-1" />
          <span>{money(coins)}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {!isRegistered ? (
          <div className={`${card} text-center text-xs text-gray-300 font-bold py-8`}>{t('blocked.notRegistered')}</div>
        ) : classId === 'slave' ? (
          <>
            <div className="bg-[#381e24] border-2 border-rose-500 rounded-2xl p-4 shadow-[0_3px_0_#000] space-y-2">
              <div className="flex items-center gap-2 text-rose-200 font-black text-sm">
                <Unlock size={16} />
                <span>{slaveStatus.reason === 'debt' ? t('self.debtBadge') : t('self.birthBadge')}</span>
              </div>
              <p className="text-[11px] text-rose-100/85 font-bold leading-relaxed">{t('self.desc')}</p>
            </div>

            <div className={card}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-white">{t('self.redeemTitle')}</div>
                  <div className="text-[11px] text-amber-300 font-mono font-black mt-0.5">{money(redemptionCost)}</div>
                  <div className="text-[10px] text-gray-400 font-bold mt-0.5">{t('self.redeemDesc')}</div>
                </div>
                <button onClick={handleRedeem} disabled={coins < redemptionCost} className={btn}>
                  {t('self.redeemBtn')}
                </button>
              </div>
            </div>

            <div className={card}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-white">{t('self.escapeTitle')}</div>
                  <div className="text-[11px] text-cyan-300 font-black mt-0.5">
                    {t('self.escapeChance', { pct: escapeChancePct })}
                  </div>
                  <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                    {slaveStatus.escapeCooldownMonths > 0
                      ? t('toast.escapeCooldown', { months: slaveStatus.escapeCooldownMonths })
                      : t('self.escapeDesc', { years: SELF_ESCAPE_RECORD_YEARS })}
                  </div>
                </div>
                <button onClick={handleEscape} disabled={slaveStatus.escapeCooldownMonths > 0} className={grayBtn}>
                  {t('self.escapeBtn')}
                </button>
              </div>
            </div>

            <div className={`${card} text-[11px] text-emerald-300/90 font-bold`}>{t('self.emancipationNote')}</div>
          </>
        ) : (
          <>
            <div className="flex gap-1.5">
              <button
                onClick={() => setTab('household')}
                className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-black py-2 rounded-xl border-2 border-black cursor-pointer ${
                  tab === 'household' ? 'bg-amber-300 text-black' : 'bg-[#2d2f3d] text-gray-300'
                }`}
              >
                <Users size={14} />
                <span>{t('tabs.household')}</span>
              </button>
              <button
                onClick={() => setTab('armed')}
                className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-black py-2 rounded-xl border-2 border-black cursor-pointer ${
                  tab === 'armed' ? 'bg-amber-300 text-black' : 'bg-[#2d2f3d] text-gray-300'
                }`}
              >
                <Swords size={14} />
                <span>{t('tabs.armed')}</span>
              </button>
            </div>

            <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-3 shadow-[0_3px_0_#000] flex items-center justify-between text-xs">
              <span className="text-gray-300 font-bold">{t('monthlyTotal')}</span>
              <span className="font-mono font-black text-amber-300">{money(costs.total)}</span>
            </div>

            {tab === 'household' && (
              <>
                <div className={card}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white">
                        {t('domestic.title', { count: retainers.domesticSlaves, cap: domesticCap })}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                        {t('domestic.desc', {
                          price: money(DOMESTIC_SLAVE_PRICE),
                          food: money(slaveFoodNow),
                          rep: SLAVE_REPUTATION,
                        })}
                      </div>
                      {blockedDomestic && (
                        <div className="text-[10px] text-rose-300 font-bold mt-0.5">{blockedDomestic}</div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button onClick={() => handleAdd('domesticSlave')} disabled={!!blockedDomestic} className={btn}>
                        {t('actions.buy')}
                      </button>
                      {retainers.domesticSlaves > 0 && (
                        <button onClick={() => handleRelease('domesticSlave')} className={grayBtn}>
                          {t('actions.free')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white">
                        {t('servant.title', { count: retainers.hiredServants, cap: servantCap })}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                        {t('servant.desc', { wage: money(servantWageNow) })}
                      </div>
                      {blockedServant && (
                        <div className="text-[10px] text-rose-300 font-bold mt-0.5">{blockedServant}</div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button onClick={() => handleAdd('hiredServant')} disabled={!!blockedServant} className={btn}>
                        {t('actions.hire')}
                      </button>
                      {retainers.hiredServants > 0 && (
                        <button onClick={() => handleRelease('hiredServant')} className={grayBtn}>
                          {t('actions.dismiss')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white">
                        {t('estate.title', { count: retainers.estateSlaves, cap: ESTATE_SLAVE_CAP })}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                        {t('estate.desc', {
                          price: money(ESTATE_SLAVE_PRICE),
                          food: money(slaveFoodNow),
                          ranchPct: Math.round(ESTATE_SLAVE_RANCH_BONUS * 100),
                          upkeepPct: Math.round(ESTATE_SLAVE_UPKEEP_DISCOUNT * 100),
                        })}
                      </div>
                      {blockedEstate && (
                        <div className="text-[10px] text-rose-300 font-bold mt-0.5">{blockedEstate}</div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button onClick={() => handleAdd('estateSlave')} disabled={!!blockedEstate} className={btn}>
                        {t('actions.buy')}
                      </button>
                      {retainers.estateSlaves > 0 && (
                        <button onClick={() => handleRelease('estateSlave')} className={grayBtn}>
                          {t('actions.free')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === 'armed' && (
              <>
                <div className={card}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white">
                        {t('troops.title', { count: retainers.privateTroops, cap: troopCap })}
                      </div>
                      <div className="text-[10px] text-emerald-300 font-bold mt-0.5">
                        {t('troops.bonus', { influence: privateTroopInfluenceBonus(retainers.privateTroops) })}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                        {t('troops.desc', {
                          price: money(troopPriceNow),
                          wage: money(troopWageNow),
                          threshold: PRIVATE_TROOP_SUSPICION_THRESHOLD,
                        })}
                      </div>
                      {blockedTroop && (
                        <div className="text-[10px] text-rose-300 font-bold mt-0.5">{blockedTroop}</div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button onClick={() => handleAdd('privateTroop')} disabled={!!blockedTroop} className={btn}>
                        {t('actions.recruit')}
                      </button>
                      {retainers.privateTroops > 0 && (
                        <button onClick={() => handleRelease('privateTroop')} className={grayBtn}>
                          {t('actions.disband')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className={card}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white">
                        {t('guards.title', { count: retainers.swornGuards, cap: guardCap })}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold mt-0.5">
                        {t('guards.desc', {
                          price: money(SWORN_GUARD_PRICE),
                          wage: money(guardWageNow),
                          rep: SWORN_GUARD_REPUTATION,
                        })}
                      </div>
                      {blockedGuard && (
                        <div className="text-[10px] text-rose-300 font-bold mt-0.5">{blockedGuard}</div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button onClick={() => handleAdd('swornGuard')} disabled={!!blockedGuard} className={btn}>
                        {t('actions.recruit')}
                      </button>
                      {retainers.swornGuards > 0 && (
                        <button onClick={() => handleRelease('swornGuard')} className={grayBtn}>
                          {t('actions.dismiss')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
