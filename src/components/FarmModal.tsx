import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Hammer,
  Package,
  PlusCircle,
  Sprout,
  Tractor,
  Trash2,
  Users,
  Warehouse,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import { adjustForCpi } from '../lib/cpi';
import type { FamilyMemberView } from '../lib/family';
import {
  CropId,
  FARM_CROPS,
  FARM_FACILITIES,
  FARM_TIERS,
  FacilityId,
  FarmTierId,
  GRANARY_MAX_MONTHS,
  MAX_FARMS_PER_FAMILY,
  MAX_FARM_HELPERS,
  MAX_STEAM_TRACTORS,
  OwnedFarm,
  PERMANENT_WORKER_BASE_WAGE,
  SEASONAL_WORKER_BASE_WAGE,
  WW1_SEASONAL_WAGE_MULTIPLIER,
  activeFarmLinkages,
  assignFarmManager,
  buildFacility,
  buyFarm,
  canBuildFacility,
  canBuyFarm,
  canPlantCrop,
  clearPlot,
  cropById,
  farmCropInputCostAt,
  farmCropText,
  farmFacilityCostAt,
  farmFacilityText,
  farmGranaryValueAt,
  farmLaborSummary,
  farmLandPriceAt,
  farmSeasonStage,
  farmSeasonStageText,
  farmSeasonalPriceFactor,
  farmSellProceedsAt,
  farmTierById,
  farmTierText,
  farmsValue,
  granaryLotValueAt,
  hasRoyalEstateProperty,
  isSeasonalPeakMonth,
  loadFarmMeta,
  loadFarms,
  ownedFarmLandPriceAt,
  plantPlot,
  saveFarms,
  sellAllGranaryLots,
  sellFarm,
  sellGranaryLot,
  setFarmAutoSell,
  setFarmHelpers,
  setFarmPermanentWorkers,
  setFarmSeasonalWorkers,
  setFarmUseEstateSlaves,
} from '../lib/farm';
import { isSovietEra } from '../lib/historicalEvents';
import { loadOwnedProperties } from '../lib/housing';
import { relationLabel } from '../lib/kinship';
import { addLifeLog } from '../lib/lifeLog';
import type { ClassId } from '../lib/lineage';
import { isInPrison } from '../lib/prison';
import { loadRetainers } from '../lib/retainers';
import { readCurrentJobId } from './JobModal';
import { CurrencyIcon } from './CurrencyIcon';

/** 帝国农场经营弹窗属性 */
export interface FarmModalProps {
  onClose: () => void;
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  isRegistered: boolean;
  age: number;
  health: number;
  classId: ClassId;
  surname: string;
  gameYear: number;
  gameMonth: number;
  inMilitaryService: boolean;
  familyMembers: FamilyMemberView[];
}

type FarmTab = 'plots' | 'granary' | 'staff' | 'buy';

const MARKET_PREVIEW_CROPS: readonly CropId[] = [
  'spring_wheat',
  'winter_wheat',
  'cotton',
  'vineyard',
  'beet_potato',
];

/** 帝国农场经营弹窗：覆盖田块耕作、粮仓行情、用工设施与置地扩张四大面板 */
export const FarmModal: React.FC<FarmModalProps> = ({
  onClose,
  coins,
  setCoins,
  isRegistered,
  age,
  health,
  classId,
  surname,
  gameYear,
  gameMonth,
  inMilitaryService,
  familyMembers,
}) => {
  const { t } = useTranslation('farm');
  const [farms, setFarms] = useState<OwnedFarm[]>(loadFarms);
  const [selectedUid, setSelectedUid] = useState<string>(() => loadFarms()[0]?.uid ?? '');
  const [tab, setTab] = useState<FarmTab>(() => (loadFarms().length > 0 ? 'plots' : 'buy'));
  const [plantingPlotIndex, setPlantingPlotIndex] = useState<number | null>(null);
  const [confirmSellUid, setConfirmSellUid] = useState<string | null>(null);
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
  const persist = (next: OwnedFarm[]) => {
    setFarms(next);
    saveFarms(next);
    if (next.length > 0 && !next.some((f) => f.uid === selectedUid)) {
      setSelectedUid(next[0].uid);
    }
  };

  const activeFarm = farms.find((f) => f.uid === selectedUid) ?? farms[0] ?? null;
  const farmMeta = loadFarmMeta();
  const retainers = loadRetainers();
  const hasRoyalEstate = hasRoyalEstateProperty(loadOwnedProperties());
  const inPrison = isInPrison();
  const sovietNow = isSovietEra(gameYear, gameMonth);
  const isPeak = isSeasonalPeakMonth(gameMonth);
  const seasonStage = farmSeasonStage(gameMonth);
  const linkages = activeFarmLinkages(farms);
  const totalValuation = farmsValue(farms, gameYear, gameMonth);
  const playerEmployed = Boolean(readCurrentJobId());

  const eligibleKin = familyMembers.filter(
    (m) => !m.isPlayer && m.status !== '已故' && m.age >= 18 && !(m.income && m.income > 0),
  );

  const permWage = adjustForCpi(PERMANENT_WORKER_BASE_WAGE, gameYear, gameMonth);
  const seasonalWage = Math.round(
    adjustForCpi(SEASONAL_WORKER_BASE_WAGE, gameYear, gameMonth) *
      (gameYear >= 1914 && gameYear <= 1916 ? WW1_SEASONAL_WAGE_MULTIPLIER : 1),
  );

  const playerLaborTotal = inPrison || inMilitaryService || health < 30 ? 0 : playerEmployed ? 0.5 : 1;
  const playerLaborShare = farms.length > 0 ? playerLaborTotal / farms.length : 0;
  const slaveFarmCount = sovietNow ? 0 : farms.filter((f) => f.useEstateSlaves).length;
  const slaveShare = slaveFarmCount > 0 ? retainers.estateSlaves / slaveFarmCount : 0;

  const activeLabor = activeFarm
    ? farmLaborSummary(activeFarm, {
        month: gameMonth,
        playerLaborShare,
        hasLivingManager: Boolean(activeFarm.managerId && eligibleKin.some((k) => k.id === activeFarm.managerId)),
        livingHelperCount: (activeFarm.helperIds ?? []).filter((id) => eligibleKin.some((k) => k.id === id)).length,
        estateSlaveShare: slaveShare,
      })
    : null;

  const reasonMsg = (reason: string, extra?: { needed?: number; minYear?: number }): string => {
    if (reason === 'insufficient_cash') {
      return t('reasons.insufficient_cash', { amount: money(extra?.needed ?? 0) });
    }
    if (reason === 'year_locked') {
      return t('reasons.year_locked', { year: extra?.minYear ?? 1905 });
    }
    return t(`reasons.${reason}` as never) as string;
  };

  const handleBuyFarm = (tierId: FarmTierId) => {
    const check = canBuyFarm(tierId, farms, {
      isRegistered,
      age,
      classId,
      coins,
      year: gameYear,
      month: gameMonth,
      inPrison,
      inMilitaryService,
    });
    if (!check.ok) {
      showToast(reasonMsg(check.reason, { needed: check.needed }));
      return;
    }
    const res = buyFarm(farms, tierId, gameYear, gameMonth, surname);
    setCoins((prev) => Math.max(0, prev - res.cost));
    persist(res.farms);
    setSelectedUid(res.created.uid);
    addLifeLog(
      '财富',
      `购置农场：${res.created.name}`,
      `出资 ${money(res.cost)} 购入「${res.created.name}」，开启家族农牧经营。`,
      undefined,
      { key: 'farmBought', params: { name: res.created.name, cost: money(res.cost) } },
    );
    showToast(t('toast.bought', { cost: money(res.cost), name: res.created.name }));
    setTab('plots');
  };

  const handleSellFarm = (uid: string) => {
    const res = sellFarm(farms, uid, gameYear, gameMonth);
    if (!res.sold) {
      return;
    }
    setCoins((prev) => prev + res.proceeds);
    persist(res.farms);
    setConfirmSellUid(null);
    addLifeLog(
      '财富',
      `出售农场：${res.sold.name}`,
      `转让「${res.sold.name}」并清结存货，到账 ${money(res.proceeds)}。`,
      undefined,
      { key: 'farmSold', params: { name: res.sold.name, amount: money(res.proceeds) } },
    );
    showToast(t('toast.sold', { name: res.sold.name, amount: money(res.proceeds) }));
    if (res.farms.length === 0) {
      setTab('buy');
    }
  };

  const handlePlant = (cropId: CropId) => {
    if (!activeFarm || plantingPlotIndex === null) {
      return;
    }
    const check = canPlantCrop(activeFarm, plantingPlotIndex, cropId, coins, gameYear, gameMonth);
    if (!check.ok) {
      showToast(reasonMsg(check.reason, { needed: check.needed }));
      return;
    }
    const res = plantPlot(farms, activeFarm.uid, plantingPlotIndex, cropId, gameYear, gameMonth);
    if (!res.planted) {
      return;
    }
    setCoins((prev) => Math.max(0, prev - res.cost));
    persist(res.farms);
    setPlantingPlotIndex(null);
    const cropDef = cropById(cropId);
    showToast(
      t('toast.planted', {
        cost: money(res.cost),
        crop: cropDef ? farmCropText(cropDef).name : cropId,
      }),
    );
  };

  const handleClearPlot = (plotIndex: number) => {
    if (!activeFarm) {
      return;
    }
    persist(clearPlot(farms, activeFarm.uid, plotIndex));
    showToast(t('toast.cleared', { num: plotIndex + 1 }));
  };

  const handleBuildFacility = (facilityId: FacilityId) => {
    if (!activeFarm) {
      return;
    }
    const check = canBuildFacility(activeFarm, facilityId, coins, gameYear, gameMonth);
    if (!check.ok) {
      showToast(reasonMsg(check.reason, { needed: check.needed, minYear: check.minYear }));
      return;
    }
    const res = buildFacility(farms, activeFarm.uid, facilityId, gameYear, gameMonth);
    if (!res.built) {
      return;
    }
    setCoins((prev) => Math.max(0, prev - res.cost));
    persist(res.farms);
    const facDef = FARM_FACILITIES.find((f) => f.id === facilityId);
    showToast(
      t('toast.facilityBuilt', {
        cost: money(res.cost),
        facility: facDef ? farmFacilityText(facDef).name : facilityId,
      }),
    );
  };

  const handleSellLot = (lotId: string) => {
    if (!activeFarm) {
      return;
    }
    const res = sellGranaryLot(farms, activeFarm.uid, lotId, gameYear, gameMonth);
    if (!res.sold) {
      return;
    }
    setCoins((prev) => prev + res.proceeds);
    persist(res.farms);
    const cropDef = cropById(res.sold.cropId);
    showToast(
      t('toast.lotSold', {
        crop: cropDef ? farmCropText(cropDef).name : res.sold.cropId,
        amount: money(res.proceeds),
      }),
    );
  };

  const handleSellAllLots = () => {
    if (!activeFarm || activeFarm.granary.length === 0) {
      return;
    }
    const res = sellAllGranaryLots(farms, activeFarm.uid, gameYear, gameMonth);
    if (res.soldCount === 0) {
      return;
    }
    setCoins((prev) => prev + res.proceeds);
    persist(res.farms);
    showToast(t('toast.allSold', { count: res.soldCount, amount: money(res.proceeds) }));
  };

  const handleManager = (memberId: string) => {
    if (!activeFarm) {
      return;
    }
    if (!memberId) {
      persist(assignFarmManager(farms, activeFarm.uid));
      showToast(t('toast.managerCleared'));
      return;
    }
    const kin = eligibleKin.find((k) => k.id === memberId);
    if (!kin) {
      return;
    }
    persist(assignFarmManager(farms, activeFarm.uid, kin.id, kin.name));
    showToast(t('toast.managerSet', { manager: kin.name }));
  };

  const handleToggleHelper = (memberId: string) => {
    if (!activeFarm) {
      return;
    }
    const current = activeFarm.helperIds ?? [];
    const next = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId].slice(0, MAX_FARM_HELPERS);
    persist(setFarmHelpers(farms, activeFarm.uid, next));
  };

  const formatPlantMonths = (months: readonly number[]): string => {
    if (months.length === 12) {
      return t('ui.allYear');
    }
    return months.join('/');
  };

  const card = 'bg-[#212430] border-2 border-black rounded-2xl p-3.5 shadow-[0_3px_0_#000]';
  const hasAnyLinkage =
    linkages.grainLivingDiscountRate > 0 ||
    linkages.alfalfaForageDiscountRate > 0 ||
    linkages.cottonSupplyActive ||
    linkages.woolSupplyActive;

  return (
    <div className="absolute inset-0 bg-[#151821] flex flex-col z-50 animate-in slide-in-from-bottom-4 duration-200 overflow-hidden font-sans text-white">
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[70] bg-black/95 text-emerald-300 border-2 border-emerald-400 text-xs font-black px-4 py-2 rounded-xl shadow-[0_4px_0_#000] text-center max-w-[88%] pointer-events-none">
          {toast}
        </div>
      )}

      <div className="relative w-full h-16 bg-[#1e2521] border-b-2 border-black shadow-[0_4px_10px_rgba(0,0,0,0.5)] z-20 flex items-center justify-between px-3 flex-shrink-0">
        <button
          onClick={onClose}
          className="p-2 bg-[#2c342f] hover:bg-[#38443d] border-2 border-black rounded-xl active:translate-y-0.5 shadow-[0_2px_0_#000] cursor-pointer text-white flex items-center justify-center"
        >
          <ChevronLeft size={20} strokeWidth={3} />
        </button>
        <div className="flex-1 flex flex-col items-center justify-center pointer-events-none px-2 min-w-0">
          <div className="bg-[#284730] border-2 border-emerald-400/80 px-4 py-1 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-1.5 max-w-full">
            <Sprout size={17} className="text-emerald-200 flex-shrink-0" />
            <span className="text-emerald-100 text-sm font-black tracking-wider truncate">{t('title')}</span>
          </div>
          <span className="text-[10px] text-emerald-200/80 font-bold mt-0.5 truncate max-w-full">
            {t('ui.headerSub', { count: farms.length, max: MAX_FARMS_PER_FAMILY, value: money(totalValuation) })}
          </span>
        </div>
        <div className="flex items-center bg-[#141816] rounded-full px-2.5 py-1 border border-black text-xs font-mono font-black shrink-0">
          <CurrencyIcon size={14} className="text-yellow-400 mr-1" />
          <span>{money(coins)}</span>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 px-3 pt-2.5 pb-2 bg-[#1a1d26] border-b border-black flex-shrink-0">
        {(
          [
            ['plots', Sprout],
            ['granary', Warehouse],
            ['staff', Hammer],
            ['buy', PlusCircle],
          ] as const
        ).map(([id, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setPlantingPlotIndex(null);
              }}
              className={`flex items-center justify-center gap-1 py-2 rounded-xl border-2 border-black text-[11px] font-black transition-all cursor-pointer ${
                active
                  ? 'bg-emerald-500 text-black shadow-[0_2px_0_#000]'
                  : 'bg-[#262a38] text-gray-300 hover:bg-[#303547]'
              }`}
            >
              <Icon size={13} />
              <span className="truncate">{t(`tabs.${id}`)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1b221e] border border-emerald-500/40 rounded-xl px-3 py-2 text-[11px]">
          <span className="font-black text-emerald-300">
            {gameYear}.{gameMonth < 10 ? `0${gameMonth}` : gameMonth} · {farmSeasonStageText(seasonStage)}
          </span>
          {farmMeta.stateFarmCommittee && (
            <span className="bg-red-900/80 text-amber-200 border border-amber-400/60 px-2 py-0.5 rounded-lg text-[10px] font-black">
              {t('ui.committeeBadge')}
            </span>
          )}
        </div>

        {farms.length > 1 && tab !== 'buy' && (
          <div className="grid grid-cols-2 gap-2">
            {farms.map((farm) => {
              const isSelected = activeFarm?.uid === farm.uid;
              return (
                <button
                  key={farm.uid}
                  onClick={() => {
                    setSelectedUid(farm.uid);
                    setPlantingPlotIndex(null);
                    setConfirmSellUid(null);
                  }}
                  className={`px-3 py-2 rounded-xl border-2 border-black text-xs font-black truncate cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-black shadow-[0_2px_0_#000]'
                      : 'bg-[#252936] text-gray-200 hover:bg-[#2f3445]'
                  }`}
                >
                  {farm.name}
                </button>
              );
            })}
          </div>
        )}

        {tab !== 'buy' && !activeFarm && (
          <div className={`${card} text-center py-8 space-y-3`}>
            <Sprout size={36} className="mx-auto text-emerald-400 opacity-80" />
            <div className="text-sm font-black text-white">{t('ui.emptyTitle')}</div>
            <p className="text-xs text-gray-400 leading-relaxed">{t('ui.emptyDesc')}</p>
            <button
              onClick={() => setTab('buy')}
              className="bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black px-4 py-2 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer"
            >
              {t('ui.goBuy')}
            </button>
          </div>
        )}

        {tab === 'plots' && activeFarm && (
          <>
            <div className={`${card} space-y-2.5`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-black text-white truncate">{activeFarm.name}</div>
                  {activeFarm.tierId === 'great_estate' && hasRoyalEstate && (
                    <div className="inline-block mt-1 bg-amber-950/70 text-amber-200 border border-amber-400/50 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                      {t('ui.royalDiscountTag')}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-gray-400 font-bold">{t('ui.farmValuation')}</div>
                  <div className="text-xs font-mono font-black text-amber-300">
                    {money(ownedFarmLandPriceAt(activeFarm, gameYear, gameMonth))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-[#181a24] border border-black rounded-xl px-2.5 py-1.5">
                  <div className="text-[10px] text-gray-400 font-bold">{t('ui.netProfit')}</div>
                  <div
                    className={`font-mono font-black ${
                      (activeFarm.totalNetProfit ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {(activeFarm.totalNetProfit ?? 0) >= 0 ? '+' : ''}
                    {money(activeFarm.totalNetProfit ?? 0)}
                  </div>
                </div>
                {activeLabor && (
                  <div className="bg-[#181a24] border border-black rounded-xl px-2.5 py-1.5">
                    <div className="text-[10px] text-gray-400 font-bold">
                      {t('ui.laborLabel', {
                        supplied: activeLabor.supplied,
                        required: activeLabor.required,
                        pct: Math.round(activeLabor.yieldFactor * 100),
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-[#171b22] border border-white/10 rounded-xl p-2 space-y-1">
                <div className="text-[10px] font-black text-emerald-300">{t('ui.linkageTitle')}</div>
                {hasAnyLinkage ? (
                  <div className="flex flex-wrap gap-1.5">
                    {linkages.grainLivingDiscountRate > 0 && (
                      <span className="bg-emerald-950/80 text-emerald-200 border border-emerald-500/40 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        {t('ui.linkageGrain', { pct: Math.round(linkages.grainLivingDiscountRate * 100) })}
                      </span>
                    )}
                    {linkages.alfalfaForageDiscountRate > 0 && (
                      <span className="bg-lime-950/80 text-lime-200 border border-lime-500/40 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        {t('ui.linkageAlfalfa', { pct: Math.round(linkages.alfalfaForageDiscountRate * 100) })}
                      </span>
                    )}
                    {linkages.cottonSupplyActive && (
                      <span className="bg-sky-950/80 text-sky-200 border border-sky-500/40 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        {t('ui.linkageCotton')}
                      </span>
                    )}
                    {linkages.woolSupplyActive && (
                      <span className="bg-amber-950/80 text-amber-200 border border-amber-500/40 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        {t('ui.linkageWool')}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-[10px] text-gray-400">{t('ui.linkageNone')}</div>
                )}
              </div>
            </div>

            {plantingPlotIndex !== null && (
              <div className={`${card} border-emerald-400/80 space-y-2.5`}>
                <div className="flex items-center justify-between">
                  <div className="text-xs font-black text-emerald-300">
                    {t('ui.plotLabel', { num: plantingPlotIndex + 1 })} · {t('ui.selectCropTitle', { month: gameMonth })}
                  </div>
                  <button
                    onClick={() => setPlantingPlotIndex(null)}
                    className="text-[11px] font-black text-gray-300 hover:text-white px-2 py-0.5 rounded bg-[#2d3244] border border-black cursor-pointer"
                  >
                    {t('ui.cancel')}
                  </button>
                </div>
                <div className="space-y-2">
                  {FARM_CROPS.map((crop) => {
                    const check = canPlantCrop(activeFarm, plantingPlotIndex, crop.id, coins, gameYear, gameMonth);
                    const loc = farmCropText(crop);
                    const cost = farmCropInputCostAt(crop.id, gameYear, gameMonth, activeFarm.tierId);
                    const yieldBase = Math.round(crop.baseYield * (farmTierById(activeFarm.tierId)?.acreageScale ?? 1));
                    return (
                      <div
                        key={crop.id}
                        className={`bg-[#181a24] border border-black rounded-xl p-2.5 flex items-center justify-between gap-2 ${
                          check.ok ? '' : 'opacity-70'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-white">{loc.name}</span>
                            <span className="text-[10px] font-mono bg-[#252a3a] text-sky-200 px-1.5 py-0.5 rounded">
                              {t('ui.plantMonths', { months: formatPlantMonths(crop.plantMonths) })}
                            </span>
                          </div>
                          <p className="text-[10px] text-gray-400 leading-snug">{loc.desc}</p>
                          <div className="text-[10px] font-mono text-amber-300">
                            {t('ui.costLabel', { cost: money(cost) })} · {t('ui.yieldLabel', { yield: money(yieldBase) })}
                          </div>
                        </div>
                        <button
                          onClick={() => handlePlant(crop.id)}
                          className={`shrink-0 px-2.5 py-1.5 rounded-xl border-2 border-black text-[11px] font-black cursor-pointer ${
                            check.ok
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_2px_0_#000]'
                              : 'bg-[#2c3040] text-gray-400'
                          }`}
                        >
                          {t('ui.plantBtn')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              {activeFarm.plots.map((plot) => {
                const crop = plot.cropId ? cropById(plot.cropId) : null;
                const fertColor =
                  plot.fertility >= 70
                    ? 'text-emerald-300 bg-emerald-950/80 border-emerald-500/40'
                    : plot.fertility >= 40
                      ? 'text-amber-300 bg-amber-950/80 border-amber-500/40'
                      : 'text-rose-300 bg-rose-950/80 border-rose-500/40';
                return (
                  <div key={plot.index} className="bg-[#212430] border-2 border-black rounded-2xl p-2.5 shadow-[0_3px_0_#000] flex flex-col justify-between gap-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-gray-300">
                          {t('ui.plotLabel', { num: plot.index + 1 })}
                        </span>
                        <span className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded border ${fertColor}`}>
                          {t('ui.fertility', { val: plot.fertility })}
                        </span>
                      </div>
                      {crop ? (
                        <>
                          <div className="text-xs font-black text-white truncate">{farmCropText(crop).name}</div>
                          <div className="text-[10px] text-emerald-200 font-bold">
                            {crop.perennial
                              ? crop.growMonths > 0 && plot.monthsGrown < crop.growMonths
                                ? t('ui.perennialGrowing', { cur: plot.monthsGrown, total: crop.growMonths })
                                : t('ui.perennialReady')
                              : t('ui.progress', { cur: plot.monthsGrown, total: crop.growMonths })}
                          </div>
                          {plot.damagedRatio > 0 && (
                            <div className="text-[10px] text-rose-300 font-black">
                              {t('ui.damaged', { pct: Math.round(plot.damagedRatio * 100) })}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-xs font-bold text-gray-400 py-1">{t('ui.fallow')}</div>
                      )}
                    </div>

                    {crop ? (
                      <button
                        onClick={() => handleClearPlot(plot.index)}
                        className="w-full py-1.5 rounded-xl bg-[#2d2229] hover:bg-[#3e2a35] text-rose-200 border border-rose-500/40 text-[10px] font-black cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Trash2 size={11} />
                        <span>{t('ui.clearBtn')}</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => setPlantingPlotIndex(plot.index)}
                        className="w-full py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black border-2 border-black shadow-[0_2px_0_#000] text-[11px] font-black cursor-pointer"
                      >
                        {t('ui.plantBtn')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'granary' && activeFarm && (
          <>
            <div className={`${card} space-y-2`}>
              <div className="text-xs font-black text-amber-300">{t('ui.priceIndexTitle', { month: gameMonth })}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {MARKET_PREVIEW_CROPS.map((cid) => {
                  const def = cropById(cid)!;
                  const factor = farmSeasonalPriceFactor(cid, gameYear, gameMonth);
                  const tone = factor > 1.05 ? 'text-emerald-300' : factor < 0.95 ? 'text-rose-300' : 'text-gray-200';
                  return (
                    <div
                      key={cid}
                      className="bg-[#181a24] border border-black rounded-xl px-2.5 py-1.5 flex items-center justify-between text-[11px]"
                    >
                      <span className="font-bold text-gray-200 truncate">{farmCropText(def).name}</span>
                      <span className={`font-mono font-black ${tone}`}>
                        {t('ui.priceFactor', { factor: factor.toFixed(2) })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={`${card} flex items-center justify-between gap-2`}>
              <div>
                <div className="text-xs font-black text-white">{t('ui.autoSellLabel')}</div>
                <div className="text-[10px] text-gray-400 font-bold">
                  {activeFarm.autoSellHarvest ? t('ui.autoSellOn') : t('ui.autoSellOff')}
                </div>
              </div>
              <button
                onClick={() => persist(setFarmAutoSell(farms, activeFarm.uid, !activeFarm.autoSellHarvest))}
                className={`px-3 py-1.5 rounded-xl border-2 border-black text-[11px] font-black cursor-pointer ${
                  activeFarm.autoSellHarvest ? 'bg-amber-400 text-black' : 'bg-emerald-500 text-black'
                }`}
              >
                {activeFarm.autoSellHarvest ? t('ui.autoSellOn') : t('ui.autoSellOff')}
              </button>
            </div>

            <div className={`${card} space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-white">
                  <Package size={15} className="text-amber-300" />
                  <span>{t('tabs.granary')}</span>
                </div>
                {activeFarm.granary.length > 0 && (
                  <button
                    onClick={handleSellAllLots}
                    className="bg-amber-400 hover:bg-amber-300 text-black text-[11px] font-black px-2.5 py-1 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer"
                  >
                    {t('ui.sellAllBtn', { amount: money(farmGranaryValueAt(activeFarm, gameYear, gameMonth)) })}
                  </button>
                )}
              </div>

              {activeFarm.granary.length === 0 ? (
                <p className="text-xs text-gray-400 leading-relaxed">{t('ui.granaryEmpty')}</p>
              ) : (
                <div className="space-y-2">
                  {activeFarm.granary.map((lot) => {
                    const def = cropById(lot.cropId);
                    const val = granaryLotValueAt(lot, gameYear, gameMonth);
                    return (
                      <div
                        key={lot.id}
                        className="bg-[#181a24] border border-black rounded-xl p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-white">
                              {def ? farmCropText(def).name : lot.cropId}
                            </span>
                            {lot.agedWine && (
                              <span className="bg-purple-900/80 text-purple-200 border border-purple-400/50 text-[10px] font-black px-1.5 py-0.5 rounded">
                                {t('ui.agedWineBadge')}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                            {t('ui.storedMonths', { cur: lot.storedMonths, max: GRANARY_MAX_MONTHS })}
                          </div>
                        </div>
                        <button
                          onClick={() => handleSellLot(lot.id)}
                          className="shrink-0 bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-black px-2.5 py-1.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer"
                        >
                          {t('ui.sellLotBtn', { amount: money(val) })}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'staff' && activeFarm && (
          <>
            <div className={`${card} space-y-3`}>
              <div className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
                <Users size={15} />
                <span>{t('ui.laborSection')}</span>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] text-gray-300 font-bold">{t('ui.managerLabel')}</div>
                <select
                  value={activeFarm.managerId ?? ''}
                  onChange={(e) => handleManager(e.target.value)}
                  className="w-full bg-[#151722] border-2 border-black rounded-xl px-2.5 py-2 text-xs font-bold text-white"
                >
                  <option value="">{t('ui.noManager')}</option>
                  {eligibleKin.map((kin) => (
                    <option key={kin.id} value={kin.id}>
                      {kin.name} ({relationLabel(kin.relation)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] text-gray-300 font-bold">{t('ui.helpersLabel')}</div>
                {eligibleKin.filter((k) => k.id !== activeFarm.managerId).length === 0 ? (
                  <div className="text-[10px] text-gray-400">{t('ui.noEligibleKin')}</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {eligibleKin
                      .filter((k) => k.id !== activeFarm.managerId)
                      .map((kin) => {
                        const chosen = (activeFarm.helperIds ?? []).includes(kin.id);
                        return (
                          <button
                            key={kin.id}
                            onClick={() => handleToggleHelper(kin.id)}
                            className={`px-2.5 py-1 rounded-xl border text-[11px] font-black cursor-pointer ${
                              chosen
                                ? 'bg-emerald-500 text-black border-black'
                                : 'bg-[#181a24] text-gray-300 border-white/15'
                            }`}
                          >
                            {kin.name} ({relationLabel(kin.relation)})
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="bg-[#181a24] border border-black rounded-xl p-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-gray-200">
                  {t('ui.permanentWorkers', { wage: money(permWage) })}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => persist(setFarmPermanentWorkers(farms, activeFarm.uid, activeFarm.permanentWorkers - 1))}
                    className="w-7 h-7 rounded-lg bg-[#2b3040] border border-black font-black cursor-pointer"
                  >
                    -
                  </button>
                  <span className="font-mono font-black text-sm w-5 text-center">{activeFarm.permanentWorkers}</span>
                  <button
                    onClick={() => persist(setFarmPermanentWorkers(farms, activeFarm.uid, activeFarm.permanentWorkers + 1))}
                    className="w-7 h-7 rounded-lg bg-emerald-500 text-black border border-black font-black cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="bg-[#181a24] border border-black rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-gray-200">
                    {t('ui.seasonalWorkers', { wage: money(seasonalWage) })}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        persist(setFarmSeasonalWorkers(farms, activeFarm.uid, activeFarm.seasonalWorkers - 1, gameMonth))
                      }
                      className="w-7 h-7 rounded-lg bg-[#2b3040] border border-black font-black cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono font-black text-sm w-5 text-center">{activeFarm.seasonalWorkers}</span>
                    <button
                      disabled={!isPeak}
                      onClick={() =>
                        persist(setFarmSeasonalWorkers(farms, activeFarm.uid, activeFarm.seasonalWorkers + 1, gameMonth))
                      }
                      className={`w-7 h-7 rounded-lg border border-black font-black ${
                        isPeak ? 'bg-amber-400 text-black cursor-pointer' : 'bg-[#252834] text-gray-500 cursor-not-allowed'
                      }`}
                    >
                      +
                    </button>
                  </div>
                </div>
                {!isPeak && <div className="text-[10px] text-gray-400">{t('ui.seasonalOffSeason')}</div>}
              </div>

              <div className="bg-[#181a24] border border-black rounded-xl p-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-gray-200">
                  {t('ui.estateSlavesLabel', { count: retainers.estateSlaves })}
                </span>
                <button
                  disabled={sovietNow}
                  onClick={() =>
                    persist(setFarmUseEstateSlaves(farms, activeFarm.uid, !activeFarm.useEstateSlaves, gameYear, gameMonth))
                  }
                  className={`shrink-0 px-3 py-1.5 rounded-xl border-2 border-black text-[11px] font-black ${
                    sovietNow
                      ? 'bg-[#252834] text-gray-500 cursor-not-allowed'
                      : activeFarm.useEstateSlaves
                        ? 'bg-rose-500 text-white cursor-pointer'
                        : 'bg-[#2d3242] text-gray-200 cursor-pointer'
                  }`}
                >
                  {sovietNow
                    ? t('ui.estateSlavesSoviet')
                    : activeFarm.useEstateSlaves
                      ? t('ui.estateSlavesOn')
                      : t('ui.estateSlavesOff')}
                </button>
              </div>
            </div>

            <div className={`${card} space-y-2.5`}>
              <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                <Tractor size={15} />
                <span>{t('ui.facilitiesSection')}</span>
              </div>
              {FARM_FACILITIES.map((fac) => {
                const loc = farmFacilityText(fac);
                const cost = farmFacilityCostAt(fac.id, gameYear, gameMonth);
                const check = canBuildFacility(activeFarm, fac.id, coins, gameYear, gameMonth);
                const isTractor = fac.id === 'steamTractors';
                const built = isTractor ? activeFarm.facilities.steamTractors >= MAX_STEAM_TRACTORS : activeFarm.facilities[fac.id];
                return (
                  <div
                    key={fac.id}
                    className="bg-[#181a24] border border-black rounded-xl p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-white">{loc.name}</span>
                        {isTractor && (
                          <span className="text-[10px] font-mono bg-[#252a3a] text-amber-200 px-1.5 py-0.5 rounded">
                            {t('ui.tractorCount', { cur: activeFarm.facilities.steamTractors, max: MAX_STEAM_TRACTORS })}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-gray-400 leading-snug mt-0.5">{loc.desc}</p>
                    </div>
                    {built ? (
                      <span className="shrink-0 bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 px-2.5 py-1 rounded-xl text-[10px] font-black">
                        {t('ui.builtTag')}
                      </span>
                    ) : (
                      <button
                        onClick={() => handleBuildFacility(fac.id)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-xl border-2 border-black text-[11px] font-black cursor-pointer ${
                          check.ok
                            ? 'bg-amber-400 hover:bg-amber-300 text-black shadow-[0_2px_0_#000]'
                            : 'bg-[#2c3040] text-gray-400'
                        }`}
                      >
                        {isTractor ? t('ui.buyTractorBtn', { cost: money(cost) }) : t('ui.buildBtn', { cost: money(cost) })}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className={card}>
              {confirmSellUid === activeFarm.uid ? (
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => setConfirmSellUid(null)}
                    className="flex-1 py-2 rounded-xl bg-[#2c3040] text-gray-200 border-2 border-black text-xs font-black cursor-pointer"
                  >
                    {t('ui.cancel')}
                  </button>
                  <button
                    onClick={() => handleSellFarm(activeFarm.uid)}
                    className="flex-1 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white border-2 border-black shadow-[0_2px_0_#000] text-xs font-black cursor-pointer"
                  >
                    {t('ui.sellConfirm')}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmSellUid(activeFarm.uid)}
                  className="w-full py-2 rounded-xl bg-[#2d1f24] hover:bg-[#3f2830] text-rose-200 border-2 border-rose-500/50 text-xs font-black cursor-pointer"
                >
                  {t('ui.sellFarmBtn', { amount: money(farmSellProceedsAt(activeFarm, gameYear, gameMonth).total) })}
                </button>
              )}
            </div>
          </>
        )}

        {tab === 'buy' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-black text-emerald-300">
                {t('ui.ownedTag', { count: farms.length, max: MAX_FARMS_PER_FAMILY })}
              </span>
              {sovietNow && <span className="text-[10px] text-amber-300 font-bold">{t('ui.sovietNote')}</span>}
            </div>
            {FARM_TIERS.map((tier) => {
              const loc = farmTierText(tier);
              const price = farmLandPriceAt(tier.id, gameYear, gameMonth);
              const upkeep = adjustForCpi(tier.baseMonthlyUpkeep, gameYear, gameMonth);
              const check = canBuyFarm(tier.id, farms, {
                isRegistered,
                age,
                classId,
                coins,
                year: gameYear,
                month: gameMonth,
                inPrison,
                inMilitaryService,
              });
              const tierDef = farmTierById(tier.id)!;
              return (
                <div key={tier.id} className={`${card} space-y-2`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-black text-white">{loc.name}</div>
                      <div className="text-[10px] text-emerald-300 font-bold mt-0.5">
                        {t('ui.buyPlots', { count: tierDef.plotCount })} · {t('ui.buyUpkeep', { amount: money(upkeep) })}
                      </div>
                    </div>
                    <button
                      onClick={() => handleBuyFarm(tier.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-xl border-2 border-black text-xs font-black cursor-pointer ${
                        check.ok
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_2px_0_#000]'
                          : 'bg-[#2c3040] text-gray-400'
                      }`}
                    >
                      {t('ui.buyBtn', { cost: money(price) })}
                    </button>
                  </div>
                  <p className="text-[11px] text-gray-300 leading-relaxed">{loc.desc}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
