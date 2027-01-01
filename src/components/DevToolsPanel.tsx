import React, { useState } from 'react';
import {
  Wrench,
  X,
  FastForward,
  Baby,
  Cake,
  Square,
  Trophy,
  Gift,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import { CurrencyIcon } from './CurrencyIcon';
import { GIFTS, GIFT_QUALITY_STYLE } from '../lib/gifts';
import { formatDuration } from '../lib/season';
import { propertyUpkeep, REPOSSESS_AFTER_MONTHS, UpkeepProperty } from '../lib/homeUpkeep';
import { CLOTHING_COUPON_CODE, saveCouponLeft } from '../lib/clothingCoupon';
import { saveLicenses, saveVehicles, saveCoachman } from '../lib/vehicles';
import { saveLeisureRecord } from '../lib/leisure';
import { savePrison, saveCriminalRecord, sentenceTo } from '../lib/prison';
import { HISTORICAL_EVENTS } from '../lib/historicalEvents';
import { addCase, appealCase, loadCases, saveCases, suitCase, NOBLE_CLASH_CRIME } from '../lib/court';
import { loadRetainers } from '../lib/retainers';
import { loadTaxState } from '../lib/tax';
import { loadSlaveStatus } from '../lib/slavery';
import { loadEducation, type MajorId } from '../lib/education';
import { loadCompanies } from '../lib/company';
import { loadFarms } from '../lib/farm';
import { goldMarketValue, loadGoldHoldings } from '../lib/gold';
import { loadOrg } from '../lib/org';
import type { ClassId } from '../lib/lineage';
import { CURRENCY } from '../data/seasons';

// 开发测试工具：仅在 `npm run dev` 下由 App 渲染（import.meta.env.DEV），生产构建中不存在。
// 悬浮在所有界面之上：调整现金、一键快进月份、经济/奴籍/税单/私装调试、场景注入、年龄/家人/礼物/成就测试。

interface DevToolsPanelProps {
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  isRegistered: boolean;
  age: number;
  gameYear: number;
  gameMonth: number;
  classId: ClassId;
  classLabelText: string;
  cpiIndexValue: number;
  onNotify?: (msg: string) => void;
  onSetSlaveOrigin: () => void;
  onSetDebtSlave: () => void;
  onFreeFromSlavery: () => void;
  onSetDebtDefaultNear: () => void;
  onAddTaxArrears: (amount: number) => void;
  onClearTaxArrears: () => void;
  onJumpToYearEnd: () => void;
  onAdjustRetainers: (patch: {
    domesticSlaves?: number;
    hiredServants?: number;
    estateSlaves?: number;
    privateTroops?: number;
    swornGuards?: number;
  }) => void;
  onClearRetainers: () => void;
  onGrantDegree: (major: MajorId) => void;
  onAddKnowledge: (delta: number) => void;
  onGrantTradingHouse: () => void;
  onGrantManorFarm: () => void;
  onTriggerFarmEvent: (kind: 'locust' | 'requisition') => void;
  onJumpToSpringSowing: () => void;
  onClearFarms: () => void;
  onGrantGold: (grams: number) => void;
  onClearGold: () => void;
  onClearStage2State: () => void;
  onSetClassForTesting: (classId: ClassId) => void;
  /** 正在快进时剩余的月数（0 = 未在快进） */
  fastForwardRemaining: number;
  onFastForward: (months: number) => void;
  onStopFastForward: () => void;
  onSetAge: (age: number) => void;
  onAddChild: (twins: boolean) => void;
  onAddAdultChild: () => void;
  onKinLayoff: () => void;
  achievementProgress: [number, number];
  onUnlockAllAchievements: () => void;
  onOpenAuctionNow: () => void;
  onFillAuctionHeirlooms: () => void;
  onGrantScriptureHeirlooms: () => void;
  onJumpBeforeHistoricalEvent: (eventId: string) => void;
  onResetHistoricalState: () => void;
  onSetupRoyalPrinceWithTroops: () => void;
  onTriggerRoyalRevAct: (act: 1 | 3 | 4) => void;
  onResetRoyalRevState: () => void;
  simpleMode: boolean;
  onToggleSimpleMode: () => void;
  onRandomAppearance: () => void;
  onToggleBeauty: () => void;
  antibodyText: string;
  onGrantAllAntibodies: () => void;
  onClearAntibodies: () => void;
  smartFastForward: boolean;
  onToggleSmartFastForward: () => void;
  onClearAchievements: () => void;
  onSetLimitedPity: () => void;
  giftTotal: number;
  giftsGiven: number;
  onAddGifts: (ids: string[]) => void;
  onClearGifts: () => void;
  onAddGiftsGiven: (count: number) => void;
  allowancePreview: string;
  onSetParentAffinity: (value: number) => void;
  onTestSeasonSubmit?: (score: number, completedMs: number | null) => Promise<{ score: number; completedMs: number | null }>;
}

const QUICK_ADD = [10_000, 100_000, 1_000_000];
const QUICK_SET = [0, 9_999_999];
const QUICK_MONTHS: Array<[number, string]> = [[1, '+1 月'], [12, '+1 年'], [60, '+5 年'], [120, '+10 年']];
const QUICK_CLASSES: Array<[ClassId, string]> = [
  ['commoner', '平民'],
  ['middle', '中产'],
  ['merchant', '富商'],
  ['noble', '贵族'],
  ['royal', '皇族'],
];
const MIN_AGE = 8;
const MAX_AGE = 120;
const MAX_FAST_FORWARD_MONTHS = 1200;
const FAKE_SEASON_SCORE = 9_999_999;
const FAKE_COMPLETION_MS = 1000;

const clampCoins = (value: number) => Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));

type Tab = 'money' | 'time' | 'economy' | 'scene' | 'age' | 'child' | 'gift' | 'achievement';

export const DevToolsPanel: React.FC<DevToolsPanelProps> = ({
  coins,
  setCoins,
  isRegistered,
  age,
  gameYear,
  gameMonth,
  classId,
  classLabelText,
  cpiIndexValue,
  onNotify,
  onSetSlaveOrigin,
  onSetDebtSlave,
  onFreeFromSlavery,
  onSetDebtDefaultNear,
  onAddTaxArrears,
  onClearTaxArrears,
  onJumpToYearEnd,
  onAdjustRetainers,
  onClearRetainers,
  onGrantDegree,
  onAddKnowledge,
  onGrantTradingHouse,
  onGrantManorFarm,
  onTriggerFarmEvent,
  onJumpToSpringSowing,
  onClearFarms,
  onGrantGold,
  onClearGold,
  onClearStage2State,
  onSetClassForTesting,
  fastForwardRemaining,
  onFastForward,
  onStopFastForward,
  onSetAge,
  onAddChild,
  onAddAdultChild,
  onKinLayoff,
  achievementProgress,
  onUnlockAllAchievements,
  onOpenAuctionNow,
  onFillAuctionHeirlooms,
  onGrantScriptureHeirlooms,
  onJumpBeforeHistoricalEvent,
  onResetHistoricalState,
  onSetupRoyalPrinceWithTroops,
  onTriggerRoyalRevAct,
  onResetRoyalRevState,
  simpleMode,
  onToggleSimpleMode,
  smartFastForward,
  onToggleSmartFastForward,
  antibodyText,
  onGrantAllAntibodies,
  onRandomAppearance,
  onToggleBeauty,
  onClearAntibodies,
  onClearAchievements,
  onSetLimitedPity,
  giftTotal,
  giftsGiven,
  onAddGifts,
  onClearGifts,
  onAddGiftsGiven,
  allowancePreview,
  onSetParentAffinity,
  onTestSeasonSubmit,
}) => {
  const [open, setOpen] = useState(false);
  const [seasonTestResult, setSeasonTestResult] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('money');
  const [amountInput, setAmountInput] = useState('');
  const [monthsInput, setMonthsInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, setRefreshTick] = useState(0);

  const bumpRefresh = () => setRefreshTick((n) => n + 1);

  const parseNumber = (text: string, min: number, max: number, label: string): number | null => {
    const value = Number(text.replace(/[,\s_]/g, ''));
    if (!text.trim() || !Number.isFinite(value) || value < min || value > max) {
      setError(`${label}需在 ${min.toLocaleString()}–${max.toLocaleString()} 之间`);
      return null;
    }
    setError(null);
    return Math.floor(value);
  };

  const addCoins = (amount: number) => setCoins((prev) => clampCoins(prev + amount));
  const setExact = (amount: number) => setCoins(clampCoins(amount));

  const btn =
    'bg-[#2d2f3d] hover:bg-[#3a3d4f] text-white text-[11px] font-black py-1.5 px-2 rounded-lg border border-black shadow-[0_1px_0_#000] active:translate-y-px cursor-pointer font-mono disabled:opacity-40 disabled:cursor-not-allowed leading-tight';
  const accentBtn =
    'bg-fuchsia-700/90 hover:bg-fuchsia-600 text-white text-[11px] font-black py-1.5 px-2 rounded-lg border border-black shadow-[0_1px_0_#000] active:translate-y-px cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed leading-tight';
  const input =
    'w-full bg-[#21232e] text-white text-xs font-mono px-2.5 py-1.5 rounded-lg border border-black focus:outline-none focus:border-fuchsia-500';
  const label = 'text-[10px] text-gray-400 font-bold mb-1';
  const section = 'bg-[#21232e]/80 border border-black/80 rounded-xl p-2 space-y-1.5';
  const needRegistered = !isRegistered && (
    <div className="text-[10px] text-amber-300 font-bold bg-amber-950/60 border border-amber-500/40 rounded-lg px-2 py-1">
      请先完成出生登记
    </div>
  );
  const busy = fastForwardRemaining > 0;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        title="开发测试工具（仅开发模式）"
        className="absolute right-3 bottom-[84px] z-[90] w-10 h-10 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 border-2 border-black shadow-[0_3px_0_#000] flex items-center justify-center text-white opacity-90 hover:opacity-100 active:scale-95 cursor-pointer"
      >
        {busy ? <FastForward size={17} className="animate-pulse" /> : <Wrench size={17} strokeWidth={2.5} />}
      </button>
    );
  }

  const retainers = loadRetainers();
  const taxState = loadTaxState();
  const slaveStatus = loadSlaveStatus();
  const eduState = loadEducation();
  const ownedCompaniesCount = loadCompanies().length;
  const ownedFarmsCount = loadFarms().length;
  const goldHoldings = loadGoldHoldings();
  const goldValueNow = goldMarketValue(goldHoldings, gameYear, gameMonth);
  const orgIdNow = loadOrg().orgId;

  return (
    <div className="absolute left-2 right-2 sm:left-auto sm:right-3 bottom-[76px] z-[90] sm:w-[356px] max-h-[calc(100%-92px)] bg-[#1b1c25] border-2 border-fuchsia-500 rounded-2xl shadow-[0_8px_28px_rgba(0,0,0,0.9)] text-white flex flex-col overflow-hidden">
      {/* 固定顶栏：关闭按钮永不随内容滚出可视区 */}
      <div className="flex items-center justify-between px-3 py-2 bg-[#161720] border-b border-black flex-shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Wrench size={14} className="text-fuchsia-400 shrink-0" />
          <span className="text-xs font-black truncate">开发测试工具</span>
          <span className="text-[9px] bg-fuchsia-900/80 text-fuchsia-200 border border-fuchsia-500/60 px-1 rounded font-bold shrink-0">DEV</span>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="p-1 rounded-lg bg-[#272936] hover:bg-[#35384a] text-gray-300 hover:text-white border border-black cursor-pointer shrink-0"
          title="收起"
        >
          <X size={14} />
        </button>
      </div>

      {/* 固定状态条：日期、年龄、阶层、CPI 与现金 */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 bg-[#21232e] border-b border-black px-3 py-1.5 text-[10px] font-bold flex-shrink-0">
        <div className="flex items-center gap-1.5 text-gray-300 min-w-0">
          <span className="font-mono">{gameYear}.{gameMonth < 10 ? `0${gameMonth}` : gameMonth}</span>
          <span>·</span>
          <span>{isRegistered ? `${age}岁` : '未登记'}</span>
          {isRegistered && (
            <span className={`px-1 rounded border text-[9px] font-black ${classId === 'slave' ? 'bg-rose-950 text-rose-200 border-rose-500/60' : 'bg-[#2c2f40] text-sky-200 border-black'}`}>
              {classLabelText}
            </span>
          )}
          <span className="text-amber-300/90 font-mono">CPI {cpiIndexValue}</span>
        </div>
        <span className="flex items-center gap-1 text-yellow-300 font-black font-mono shrink-0">
          <CurrencyIcon size={11} />
          {coins.toLocaleString()}
        </span>
      </div>

      {/* 固定 4×2 标签导航 */}
      <div className="grid grid-cols-4 gap-1 px-2.5 pt-2 pb-1.5 bg-[#1b1c25] border-b border-black/70 flex-shrink-0">
        {([
          ['money', '金钱', CurrencyIcon],
          ['time', '快进', FastForward],
          ['economy', '经济', Shield],
          ['scene', '场景', SlidersHorizontal],
          ['age', '年龄', Cake],
          ['child', '家人', Baby],
          ['gift', '礼物', Gift],
          ['achievement', '成就', Trophy],
        ] as const).map(([id, text, Icon]) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
              setError(null);
            }}
            className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg border text-[10px] font-black cursor-pointer transition-colors ${
              tab === id ? 'bg-fuchsia-600 border-black text-white shadow-[0_1px_0_#000]' : 'bg-[#232533] border-black/50 text-gray-400 hover:text-white'
            }`}
          >
            <Icon size={11} className="shrink-0" />
            <span className="truncate">{text}</span>
          </button>
        ))}
      </div>

      {/* 内部独立滚动内容区 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2.5 custom-scrollbar">
        {tab === 'money' && (
          <div className={section}>
            <div className={label}>快速增加</div>
            <div className="grid grid-cols-3 gap-1.5">
              {QUICK_ADD.map((amount) => (
                <button key={amount} onClick={() => addCoins(amount)} className={btn}>
                  +{amount >= 1_000_000 ? `${amount / 1_000_000}M` : `${amount / 1_000}K`}
                </button>
              ))}
            </div>
            <div className={`${label} pt-1`}>快速设置</div>
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_SET.map((amount) => (
                <button key={amount} onClick={() => setExact(amount)} className={btn}>
                  = {amount.toLocaleString()}
                </button>
              ))}
            </div>
            <div className={`${label} pt-1`}>自定义金额</div>
            <input value={amountInput} onChange={(e) => setAmountInput(e.target.value)} inputMode="numeric" placeholder="例如 250000" className={input} />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  const v = parseNumber(amountInput, 0, Number.MAX_SAFE_INTEGER, '金额');
                  if (v !== null) {
                    addCoins(v);
                  }
                }}
                className={btn}
              >
                增加
              </button>
              <button
                onClick={() => {
                  const v = parseNumber(amountInput, 0, Number.MAX_SAFE_INTEGER, '金额');
                  if (v !== null) {
                    setExact(v);
                  }
                }}
                className={btn}
              >
                设为
              </button>
            </div>
          </div>
        )}

        {tab === 'time' && (
          <>
            <div className={section}>
              <div className={label}>一键快进（逐月完整结算）</div>
              {busy ? (
                <div className="space-y-1.5">
                  <div className="text-xs font-black text-fuchsia-300 text-center">快进中… 剩余 {fastForwardRemaining} 个月</div>
                  <button onClick={onStopFastForward} className={`${btn} w-full flex items-center justify-center gap-1`}>
                    <Square size={11} /> 停止
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {QUICK_MONTHS.map(([months, text]) => (
                      <button key={months} onClick={() => onFastForward(months)} className={btn}>
                        {text}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input value={monthsInput} onChange={(e) => setMonthsInput(e.target.value)} inputMode="numeric" placeholder="自定义月数（如 36）" className={`${input} flex-1`} />
                    <button
                      onClick={() => {
                        const v = parseNumber(monthsInput, 1, MAX_FAST_FORWARD_MONTHS, '月数');
                        if (v !== null) {
                          onFastForward(v);
                        }
                      }}
                      className={`${btn} shrink-0 px-3`}
                    >
                      快进
                    </button>
                  </div>
                  <label className="flex items-start gap-1.5 text-[10px] font-bold text-gray-300 cursor-pointer select-none leading-snug">
                    <input type="checkbox" checked={smartFastForward} onChange={onToggleSmartFastForward} className="accent-fuchsia-500 mt-0.5 shrink-0" />
                    <span>智能安排：自动看病、稳妥处理推演、送礼、求职、结婚、买房</span>
                  </label>
                </>
              )}
              <button onClick={onToggleSimpleMode} className={`${btn} w-full`}>
                {simpleMode ? '切回完整模式' : '切到简洁模式'}
              </button>
            </div>

            <div className={section}>
              <div className={label}>历史大事件跳转（跳至前 1 月，保持当前年龄）</div>
              <div className="grid grid-cols-4 gap-1">
                {HISTORICAL_EVENTS.map((ev) => (
                  <button
                    key={ev.id}
                    disabled={!isRegistered}
                    onClick={() => onJumpBeforeHistoricalEvent(ev.id)}
                    title={`${ev.year}.${ev.month} ${ev.title}`}
                    className={btn}
                  >
                    {ev.year}
                  </button>
                ))}
              </div>
              <button
                disabled={!isRegistered}
                onClick={() => onJumpBeforeHistoricalEvent('empire_fall_1920')}
                className={`${accentBtn} w-full`}
              >
                跳至 1920.01（下月触发废奴/缴械/俄行清算）
              </button>
              <button disabled={!isRegistered} onClick={onResetHistoricalState} className={`${btn} w-full`}>
                清空历史大事件档案与服役
              </button>
            </div>

            <div className={section}>
              <div className={label}>皇子与贵族五幕革命剧本调试</div>
              <button
                disabled={!isRegistered}
                onClick={() => {
                  onSetupRoyalPrinceWithTroops();
                  bumpRefresh();
                }}
                className={`${btn} w-full`}
              >
                一键设为皇族 + 15 名私兵
              </button>
              <div className="grid grid-cols-3 gap-1">
                <button disabled={!isRegistered} onClick={() => onTriggerRoyalRevAct(1)} className={btn}>
                  第1幕·密谈
                </button>
                <button disabled={!isRegistered} onClick={() => onTriggerRoyalRevAct(3)} className={btn}>
                  第3幕·除籍
                </button>
                <button disabled={!isRegistered} onClick={() => onTriggerRoyalRevAct(4)} className={btn}>
                  第4幕·策反
                </button>
              </div>
              <button
                disabled={!isRegistered}
                onClick={() => {
                  onResetRoyalRevState();
                  bumpRefresh();
                }}
                className={`${btn} w-full`}
              >
                重置革命剧本与弃爵档案
              </button>
            </div>
          </>
        )}

        {tab === 'economy' && (
          <>
            {needRegistered}
            <div className={section}>
              <div className="flex items-center justify-between text-[10px] font-bold text-gray-300">
                <span>奴籍：{classId === 'slave' ? (slaveStatus.reason === 'debt' ? '债奴' : '奴隶出身') : '自由身'}</span>
                <span className="font-mono text-amber-300">违约 {slaveStatus.debtDefaultMonths}/12 月</span>
              </div>
              <div className="flex items-center justify-between text-[10px] font-bold text-gray-300">
                <span>本年应税：{taxState.ytdIncome.toLocaleString()} {CURRENCY.symbol}</span>
                <span className="font-mono text-rose-300">欠税 {taxState.arrears.toLocaleString()} {CURRENCY.symbol}</span>
              </div>
              <div className="text-[10px] text-gray-400 font-mono">
                家奴 {retainers.domesticSlaves} · 仆从 {retainers.hiredServants} · 奴工 {retainers.estateSlaves} · 私兵 {retainers.privateTroops} · 死士 {retainers.swornGuards}
              </div>
            </div>

            <div className={section}>
              <div className={label}>阶层与奴籍调试</div>
              <div className="grid grid-cols-5 gap-1">
                {QUICK_CLASSES.map(([cid, text]) => (
                  <button
                    key={cid}
                    disabled={!isRegistered}
                    onClick={() => {
                      onSetClassForTesting(cid);
                      bumpRefresh();
                    }}
                    className={btn}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onSetSlaveOrigin();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  设为奴隶出身
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onSetDebtSlave();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  判为债奴
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onFreeFromSlavery();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  脱籍转平民
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onSetDebtDefaultNear();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  资不抵债 11 月
                </button>
              </div>
            </div>

            <div className={section}>
              <div className={label}>税单与欠税测试</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAddTaxArrears(5_000);
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  欠税 +5,000
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onClearTaxArrears();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  清空欠税
                </button>
              </div>
              <button disabled={!isRegistered} onClick={onJumpToYearEnd} className={`${btn} w-full`}>
                跳至本年 12 月（下月结算年度税单）
              </button>
            </div>

            <div className={section}>
              <div className={label}>奴仆、私兵与死士编制</div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAdjustRetainers({ domesticSlaves: 1 });
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  家奴 +1
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAdjustRetainers({ hiredServants: 1 });
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  仆从 +1
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAdjustRetainers({ estateSlaves: 1 });
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  奴工 +1
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAdjustRetainers({ privateTroops: 5 });
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  私兵 +5
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAdjustRetainers({ swornGuards: 1 });
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  死士 +1
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onClearRetainers();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  清空私装
                </button>
              </div>
            </div>

            <div className={section}>
              <div className="flex items-center justify-between text-[10px] font-bold text-gray-300">
                <span>教育 · 企业 · 社团</span>
                <span className="font-mono text-sky-300">
                  学识 {eduState.knowledge} · 企业 {ownedCompaniesCount} · {orgIdNow ?? '无社团'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onGrantDegree('finance');
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  高等金融毕业
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onGrantDegree('medicine');
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  高等医学毕业
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onAddKnowledge(20);
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  学识 +20
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onGrantTradingHouse();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  赠送商行 +1
                </button>
              </div>
              <button
                disabled={!isRegistered}
                onClick={() => {
                  onClearStage2State();
                  bumpRefresh();
                }}
                className={`${btn} w-full`}
              >
                清空学历、企业与社团
              </button>
            </div>

            <div className={section}>
              <div className="flex items-center justify-between text-[10px] font-bold text-gray-300">
                <span>帝国农场调试</span>
                <span className="font-mono text-emerald-300">农场 {ownedFarmsCount} / 2</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onGrantManorFarm();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  赠满配田庄
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={onJumpToSpringSowing}
                  className={btn}
                >
                  跳至 4 月春播
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => onTriggerFarmEvent('locust')}
                  className={btn}
                >
                  注入蝗灾卡
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => onTriggerFarmEvent('requisition')}
                  className={btn}
                >
                  注入统购卡
                </button>
              </div>
              <button
                disabled={!isRegistered}
                onClick={() => {
                  onClearFarms();
                  bumpRefresh();
                }}
                className={`${btn} w-full`}
              >
                清空全部农场与土改档案
              </button>
            </div>

            <div className={section}>
              <div className="flex items-center justify-between text-[10px] font-bold text-gray-300">
                <span>实物黄金调试</span>
                <span className="font-mono text-amber-300">
                  {goldHoldings.grams.toLocaleString()}g（≈ {goldValueNow.toLocaleString()} {CURRENCY.symbol}）
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onGrantGold(100);
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  金条 +100g
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onGrantGold(1000);
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  金砖 +1kg
                </button>
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    onClearGold();
                    bumpRefresh();
                  }}
                  className={btn}
                >
                  清空黄金
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'scene' && (
          <>
            {needRegistered}
            <div className={section}>
              <div className={label}>拍卖会与传家宝</div>
              <button disabled={!isRegistered} onClick={onOpenAuctionNow} className={`${btn} w-full`}>
                立即开办本月拍卖会
              </button>
              <button disabled={!isRegistered} onClick={onFillAuctionHeirlooms} className={`${btn} w-full`}>
                集齐可拍卖传家宝
              </button>
              <button disabled={!isRegistered} onClick={onGrantScriptureHeirlooms} className={`${btn} w-full`}>
                获得 4 部典籍传家宝
              </button>
            </div>

            <div className={section}>
              <div className={label}>房产、车马与文娱</div>
              <button
                onClick={() => {
                  try {
                    const list = JSON.parse(localStorage.getItem('amigo_owned_properties') || '[]') as UpkeepProperty[];
                    if (!Array.isArray(list) || list.length === 0) {
                      setError('名下没有房产');
                      return;
                    }
                    const next = list.map((h) => ({
                      ...h,
                      upkeepArrears: Math.max(h.upkeepArrears || 0, propertyUpkeep(h, gameYear) * REPOSSESS_AFTER_MONTHS),
                      upkeepArrearsMonths: REPOSSESS_AFTER_MONTHS,
                    }));
                    localStorage.setItem('amigo_owned_properties', JSON.stringify(next));
                    setError(null);
                    onNotify?.(`🛠️ 名下房产已设为欠费 ${REPOSSESS_AFTER_MONTHS} 个月`);
                  } catch {
                    setError('房产存档读取失败');
                  }
                }}
                className={`${btn} w-full`}
              >
                名下房产设为欠费 {REPOSSESS_AFTER_MONTHS} 个月
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => {
                    saveLicenses(['carriage', 'car']);
                    setError(null);
                    onNotify?.('🛠️ 已发放马车与汽车执照');
                  }}
                  className={btn}
                >
                  发放全部执照
                </button>
                <button
                  onClick={() => {
                    saveLicenses([]);
                    saveVehicles([]);
                    saveCoachman(null);
                    setError(null);
                    onNotify?.('🛠️ 已清空执照、车马与车夫');
                  }}
                  className={btn}
                >
                  清空车马与执照
                </button>
              </div>
              <button
                onClick={() => {
                  saveLeisureRecord({});
                  setError(null);
                  onNotify?.('🛠️ 已清空本月文娱参与记录');
                }}
                className={`${btn} w-full`}
              >
                清空本月文娱记录
              </button>
            </div>

            <div className={section}>
              <div className={label}>监狱与法院测试</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={!isRegistered}
                  onClick={() => {
                    savePrison(sentenceTo(NOBLE_CLASH_CRIME, 3, gameYear, gameMonth));
                    saveCases(addCase(loadCases(), appealCase(NOBLE_CLASH_CRIME, gameYear, gameMonth)));
                    setError(null);
                    onNotify?.('🛠️ 已因冲撞贵族入狱 3 个月并生成上诉案');
                  }}
                  className={btn}
                >
                  冲撞贵族入狱 3 月
                </button>
                <button
                  onClick={() => {
                    savePrison(null);
                    saveCriminalRecord(null);
                    saveCases([]);
                    setError(null);
                    onNotify?.('🛠️ 已清空服刑、前科与案件');
                  }}
                  className={btn}
                >
                  清空狱政与案件
                </button>
              </div>
              <button
                disabled={!isRegistered}
                onClick={() => {
                  saveCases(addCase(loadCases(), suitCase({ title: '起诉贵族伤人', defendant: '测试贵族', claim: 2000, noble: true }, gameYear, gameMonth, '_dev')));
                  setError(null);
                  onNotify?.('🛠️ 已新增一桩起诉贵族案');
                }}
                className={`${btn} w-full`}
              >
                新增起诉贵族案（测试法院）
              </button>
            </div>
          </>
        )}

        {tab === 'age' && (
          <div className={section}>
            {needRegistered}
            <div className={label}>设置年龄（{MIN_AGE}–{MAX_AGE} 岁）</div>
            <div className="grid grid-cols-4 gap-1.5">
              {[12, 16, 18, 30, 50, 65].map((a) => (
                <button key={a} disabled={!isRegistered} onClick={() => onSetAge(a)} className={btn}>
                  {a} 岁
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input value={ageInput} onChange={(e) => setAgeInput(e.target.value)} inputMode="numeric" placeholder="例如 30" className={`${input} flex-1`} />
              <button
                disabled={!isRegistered}
                onClick={() => {
                  const v = parseNumber(ageInput, MIN_AGE, MAX_AGE, '年龄');
                  if (v !== null) {
                    onSetAge(v);
                  }
                }}
                className={`${btn} shrink-0 px-3`}
              >
                设置
              </button>
            </div>
          </div>
        )}

        {tab === 'child' && (
          <>
            {needRegistered}
            <div className={section}>
              <div className={label}>子嗣与家人状态</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button disabled={!isRegistered} onClick={() => onAddChild(false)} className={btn}>
                  +1 个孩子
                </button>
                <button disabled={!isRegistered} onClick={() => onAddChild(true)} className={btn}>
                  +双胞胎
                </button>
              </div>
              <button disabled={!isRegistered} onClick={onAddAdultChild} className={`${btn} w-full`}>
                +30 岁单身子女（测试强制相亲）
              </button>
              <button disabled={!isRegistered} onClick={onKinLayoff} className={`${btn} w-full`}>
                所有在职家人失业
              </button>
            </div>

            <div className={section}>
              <div className={label}>父母零花预览：{allowancePreview}</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button disabled={!isRegistered} onClick={() => onSetParentAffinity(20)} className={btn}>
                  父母好感 20%
                </button>
                <button disabled={!isRegistered} onClick={() => onSetParentAffinity(100)} className={btn}>
                  父母好感 100%
                </button>
              </div>
            </div>

            <div className={section}>
              <div className={label}>外貌与抗体（{antibodyText}）</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button disabled={!isRegistered} onClick={onRandomAppearance} className={btn}>
                  随机外貌
                </button>
                <button disabled={!isRegistered} onClick={onToggleBeauty} className={btn}>
                  切换倾国倾城
                </button>
                <button disabled={!isRegistered} onClick={onGrantAllAntibodies} className={btn}>
                  获得全部抗体
                </button>
                <button disabled={!isRegistered} onClick={onClearAntibodies} className={btn}>
                  清空抗体
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'gift' && (
          <div className={section}>
            <div className={label}>背包 {giftTotal} 件 · 点击添加 1 件</div>
            <div className="grid grid-cols-3 gap-1">
              {GIFTS.map((g) => (
                <button key={g.id} onClick={() => onAddGifts([g.id])} title={`${g.name}（${g.quality}）`} className={`${btn} truncate px-1`}>
                  <span className={`px-0.5 rounded mr-0.5 ${GIFT_QUALITY_STYLE[g.quality]}`}>{g.quality[0]}</span>
                  {g.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button onClick={() => onAddGifts(GIFTS.flatMap((g) => Array(5).fill(g.id)))} className={btn}>
                每种各 +5
              </button>
              <button disabled={giftTotal === 0} onClick={onClearGifts} className={btn}>
                清空背包
              </button>
            </div>
            <div className={`${label} pt-1`}>累计赠礼 {giftsGiven} 次</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button onClick={() => onAddGiftsGiven(9)} className={btn}>
                赠礼次数 +9
              </button>
              <button onClick={() => onAddGiftsGiven(90)} className={btn}>
                赠礼次数 +90
              </button>
            </div>
          </div>
        )}

        {tab === 'achievement' && (
          <>
            <div className={section}>
              <div className={label}>
                成就进度：{achievementProgress[0]} / {achievementProgress[1]} 项
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={onUnlockAllAchievements} className={btn}>
                  一键解锁全部
                </button>
                <button onClick={onClearAchievements} className={btn}>
                  清空全部成就
                </button>
              </div>
              <button onClick={onSetLimitedPity} className={`${btn} w-full`}>
                限定保底差一抽（测试「大非酋」）
              </button>
              <button
                onClick={() => {
                  try {
                    const codes = JSON.parse(localStorage.getItem('amigo_redeemed_codes') || '[]');
                    localStorage.setItem('amigo_redeemed_codes', JSON.stringify(Array.isArray(codes) ? codes.filter((c) => c !== CLOTHING_COUPON_CODE) : []));
                    saveCouponLeft(0);
                    setError(null);
                    onNotify?.('🛠️ 已重置 Aminoac2026 兑换状态');
                  } catch {
                    setError('兑换记录读取失败');
                  }
                }}
                className={`${btn} w-full`}
              >
                重置 Aminoac2026（可再次兑换 7 折券）
              </button>
            </div>

            <div className={section}>
              <div className={label}>赛季排行防作弊</div>
              <button
                disabled={!onTestSeasonSubmit}
                onClick={() => {
                  if (!onTestSeasonSubmit) {
                    return;
                  }
                  setSeasonTestResult('上报中…');
                  onTestSeasonSubmit(FAKE_SEASON_SCORE, FAKE_COMPLETION_MS)
                    .then((r) =>
                      setSeasonTestResult(
                        `上报积分 ${FAKE_SEASON_SCORE.toLocaleString()}、用时 1 秒 → 服务器记录积分 ${r.score.toLocaleString()}，速通用时 ${r.completedMs === null ? '未计入' : formatDuration(r.completedMs)}`,
                      ),
                    )
                    .catch((err) => setSeasonTestResult(`上报失败：${err instanceof Error ? err.message : String(err)}`));
                }}
                className={`${btn} w-full`}
              >
                上报伪造成绩（{FAKE_SEASON_SCORE.toLocaleString()} 分、1 秒速通）
              </button>
              <div className="text-[9px] text-gray-400 font-bold leading-snug">
                {onTestSeasonSubmit ? seasonTestResult ?? '服务器会将积分截断至每小时 3000 分以内并过滤异常速通。' : '需要登录已验证的邮箱账号。'}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 固定底栏错误提示 */}
      {error && (
        <div className="px-3 py-1.5 bg-rose-950/90 border-t border-rose-500/60 text-[10px] text-rose-200 font-bold flex-shrink-0">
          {error}
        </div>
      )}
    </div>
  );
};
