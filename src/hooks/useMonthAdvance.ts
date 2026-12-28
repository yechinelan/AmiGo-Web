import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Game } from './useGameState';
import type { useCloudSave } from '../lib/cloudSave';
import { currentSeason } from '../data/seasons';
import { advanceMonth, OwnedProperty } from '../lib/monthTick';
import { loadStored, saveStored } from '../lib/storage';
import { readSimRecent, recordSimRecent } from '../lib/simEvents';
import {
  hasBlockingHistoricalEvent,
  isHistoricalEventId,
  saveMilitaryService,
  upsertHistoricalRecord,
} from '../lib/historicalEvents';
import { loadAccounts, saveAccounts as persistBankAccounts, formatRate, rateEventText } from '../lib/bank';
import { loadMarket, saveMarket } from '../lib/stockMarket';
import { loadLicenses, loadVehicles, loadCoachman, saveCoachman } from '../lib/vehicles';
import { loadRetainers, saveRetainers } from '../lib/retainers';
import { loadTaxState, saveTaxState } from '../lib/tax';
import { loadSlaveStatus, saveSlaveStatus } from '../lib/slavery';
import { loadEducation, saveEducation } from '../lib/education';
import { loadCompanies, saveCompanies } from '../lib/company';
import { loadFarmMeta, loadFarms, saveFarmMeta, saveFarms } from '../lib/farm';
import { loadOrg, saveOrg } from '../lib/org';
import { loadRoyalRevolution, saveRoyalRevolution } from '../lib/royalRevolution';
import { addCase, appealCase, loadCases, saveCases } from '../lib/court';
import { loadPrison, savePrison, saveCriminalRecord, isInPrison } from '../lib/prison';
import { readChildJob, CHILD_JOB_KEY } from '../lib/lineage';
import { LAST_WORK_MONTH_KEY } from '../lib/monthly';
import { addLifeLog } from '../lib/lifeLog';
import { unlockAchievement } from '../lib/achievements';
import { CURRENT_JOB_KEY, JOB_POSITIONS, readCurrentJobId } from '../components/JobModal';
import { playSfx } from '../lib/audio';
import { loadStableState, saveStableState } from '../features/horse-racing/horseStable';

/** 月度推进结果，供出境游历等联动推进时间的模块读取推进后年月与存活状态 */
export interface MonthAdvanceOutcome {
  advanced: boolean;
  nextYear?: number;
  nextMonth?: number;
  died?: boolean;
}

/**
 * 推进游戏月份：读取存档中的输入，调用纯函数 advanceMonth（lib/monthTick.ts）完成月度结算，
 * 再把结果写回游戏状态、本地存档与云端；并在开发测试工具「一键快进」时逐月自动推进。
 * 结算规则都在 monthTick.ts，这里只负责读写与界面提示。
 */
export const useMonthAdvance = ({
  game,
  currentAge,
  playerOccupation,
  changeReputation,
  setPendingCoup,
  setShowSuccession,
  showToast,
  cloud,
  fastForwardRemaining,
  setFastForwardRemaining,
  smartFastForward,
}: {
  game: Game;
  currentAge: number;
  playerOccupation: string;
  changeReputation: (delta: number) => void;
  /** 本月有子嗣逼宫时交给传承流程处理 */
  setPendingCoup: (heirId: string) => void;
  setShowSuccession: (show: boolean) => void;
  showToast: (msg: string) => void;
  cloud: ReturnType<typeof useCloudSave>;
  /** 一键快进剩余的月数（0 = 未在快进） */
  fastForwardRemaining: number;
  setFastForwardRemaining: React.Dispatch<React.SetStateAction<number>>;
  /** 智能快进由简洁模式的 hook 逐月推进，这里不处理 */
  smartFastForward: boolean;
}) => {
  const { t } = useTranslation('app');
  const { isRegistered, gender, birthRegisteredYear, playerName, coins, health, gameYear, gameMonth, bankDeposit, bankLoan, family, disease, playerTraits, reputation, guardianship, simEvents, historicalRecords, militaryService, auction, appearance, playerLifespan, antibodies, godMode } = game.state;
  const { setCoins, setHealth, setGameYear, setGameMonth, setBankDeposit, setBankLoan, setFamily, setDisease, setGuardianship, setSimEvents, setSimQuiet, setHistoricalRecords, setMilitaryService, setAuction, setAntibodies } = game.setters;

  const handleNextMonth = (): MonthAdvanceOutcome => {
    // 角色已故：不能继续推进时间（undefined.md 第 1 题）
    if (isRegistered && health <= 0) {
      showToast(t('toast.deceasedCannotAdvance'));
      return { advanced: false };
    }

    // 存在强制历史大事件（如一战征兵）未处理且当前不在狱中时，禁止继续推进月份（狱中放行以避免与服刑禁止推演死锁）
    if (isRegistered && !isInPrison() && hasBlockingHistoricalEvent(simEvents)) {
      setFastForwardRemaining(0);
      showToast(t('toast.mandatoryEventPending'));
      return { advanced: false };
    }

    let nextM = gameMonth + 1;
    let nextY = gameYear;
    if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    // 本赛季推演截止年月（默认截止到 endGameYear 的 12 月；S1 精确截止在 1920.01）
    const season = currentSeason();
    const seasonEndYear = season.endGameYear;
    const seasonEndMonth = season.endGameMonth ?? 12;
    if (
      seasonEndYear !== undefined &&
      (nextY > seasonEndYear || (nextY === seasonEndYear && nextM > seasonEndMonth))
    ) {
      const endLabel = seasonEndMonth < 12 ? `${seasonEndYear}.${seasonEndMonth < 10 ? `0${seasonEndMonth}` : seasonEndMonth}` : String(seasonEndYear);
      showToast(t('toast.seasonEnded', { year: endLabel, event: season.endEvent ?? t('toast.seasonEndedDefault') }));
      setFastForwardRemaining(0);
      return { advanced: false };
    }
    setGameMonth(nextM);
    setGameYear(nextY);
    try {
      localStorage.setItem('amigo_game_year', nextY.toString());
      localStorage.setItem('amigo_game_month', nextM.toString());
    } catch (err) {
      console.warn('[月份推进] 保存游戏年月失败', err);
    }

    // 结算本身是纯函数（lib/monthTick.ts）；这里读取存档中的输入，再把结果写回状态与存档
    const savedProps = loadStored<unknown>('amigo_owned_properties', null);
    const currentJobId = readCurrentJobId();
    const jobMonthsWorked = (() => {
      try {
        const raw = Number(localStorage.getItem('amigo_job_months_worked') || 0);
        return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0;
      } catch (err) {
        console.warn('[月份推进] 读取工龄月数失败', err);
        return 0;
      }
    })();
    const r = advanceMonth({
      year: gameYear,
      month: gameMonth,
      nextYear: nextY,
      nextMonth: nextM,
      isRegistered,
      birthRegisteredYear,
      currentAge,
      playerName,
      gender,
      playerOccupation,
      playerTraits,
      appearance,
      godMode,
      playerLifespan,
      coins,
      health,
      reputation,
      family,
      disease,
      antibodies,
      guardianship,
      hasAuction: !!auction,
      pendingSimEventIds: simEvents.map((e) => e.defId),
      simRecent: readSimRecent(),
      bankAccounts: loadAccounts(bankDeposit, bankLoan),
      market: loadMarket(),
      properties: Array.isArray(savedProps) ? (savedProps as OwnedProperty[]) : null,
      rental: loadStored<{ monthlyRent?: number; comfortBonus?: number } | null>('amigo_current_rental', null),
      vehicles: loadVehicles(),
      licenses: loadLicenses(),
      coachman: loadCoachman(),
      prison: loadPrison(),
      historicalRecords,
      militaryService,
      job: (currentJobId ? JOB_POSITIONS.find((j) => j.id === currentJobId) : null) ?? null,
      jobMonthsWorked,
      childJob: readChildJob(),
      horseStable: loadStableState(),
      retainers: loadRetainers(),
      taxState: loadTaxState(),
      slaveStatus: loadSlaveStatus(),
      education: loadEducation(),
      companies: loadCompanies(),
      farms: loadFarms(),
      farmMeta: loadFarmMeta(),
      orgState: loadOrg(),
      royalRevState: loadRoyalRevolution(),
    });

    if (r.horseStable) {
      saveStableState(r.horseStable);
    }
    if (r.retainers) {
      saveRetainers(r.retainers);
    }
    if (r.taxState) {
      saveTaxState(r.taxState);
    }
    if (r.slaveStatus) {
      saveSlaveStatus(r.slaveStatus);
    }
    if (r.education) {
      saveEducation(r.education);
    }
    if (r.companies) {
      saveCompanies(r.companies);
    }
    if (r.farms) {
      saveFarms(r.farms);
    }
    if (r.farmMeta) {
      saveFarmMeta(r.farmMeta);
    }
    if (r.orgState) {
      saveOrg(r.orgState);
    }
    if (r.royalRevState) {
      saveRoyalRevolution(r.royalRevState);
    }
    if (r.orgArrested) {
      saveCases(addCase(loadCases(), appealCase(r.orgArrested.crime, nextY, nextM)));
      try {
        localStorage.removeItem(CHILD_JOB_KEY);
      } catch (err) {
        console.warn('[月份推进] 秘密结社被捕清理童工存档失败', err);
      }
    }

    r.logs.forEach((entry) => addLifeLog(...entry));
    if (r.properties) {
      try {
        localStorage.setItem('amigo_owned_properties', JSON.stringify(r.properties));
      } catch (err) {
        console.warn('[月份推进] 保存房产列表失败', err);
      }
    }
    if (r.coachman !== undefined) {
      saveCoachman(r.coachman);
    }
    if (r.prison !== undefined) {
      savePrison(r.prison);
    }
    if (r.criminalRecord) {
      saveCriminalRecord(r.criminalRecord);
    }
    if (r.militaryService !== undefined) {
      saveMilitaryService(r.militaryService);
      setMilitaryService(r.militaryService);
    }
    const historicalRecord = r.historicalRecord;
    if (historicalRecord) {
      setHistoricalRecords((prev) => upsertHistoricalRecord(prev, historicalRecord));
    }
    if (r.childJobEnded) {
      try {
        localStorage.removeItem(CHILD_JOB_KEY);
      } catch (err) {
        console.warn('[月份推进] 清理童工存档失败', err);
      }
    }
    if (r.jobCleared) {
      try {
        localStorage.setItem(CURRENT_JOB_KEY, '');
      } catch (err) {
        console.warn('[月份推进] 清理奴籍受限岗位失败', err);
      }
    }
    if (r.salary > 0) {
      try {
        const earned = Number(localStorage.getItem('amigo_job_earned_coins') || 0) + r.salary;
        const months = Number(localStorage.getItem('amigo_job_months_worked') || 0) + 1;
        localStorage.setItem('amigo_job_earned_coins', String(earned));
        localStorage.setItem('amigo_job_months_worked', String(months));
      } catch (err) {
        console.warn('[月份推进] 更新累计工龄与薪资统计失败', err);
      }
      saveStored(LAST_WORK_MONTH_KEY, nextY * 12 + nextM);
    }
    const bankTotals = persistBankAccounts(r.bankAccounts);
    setBankDeposit(bankTotals.deposit);
    setBankLoan(bankTotals.loan);
    setCoins((prev) => Math.max(0, prev + r.netChange));
    saveMarket(r.market);
    if (isRegistered) setDisease(r.disease);
    const newAntibody = r.newAntibody;
    if (newAntibody) setAntibodies((prev) => (prev.includes(newAntibody) ? prev : [...prev, newAntibody]));
    setHealth(r.health);
    if (r.pendingCoup) setPendingCoup(r.pendingCoup);
    if (r.guardianship !== undefined) setGuardianship(r.guardianship);
    if (r.family !== family) setFamily(r.family);
    if (r.familyCash !== 0) setCoins((prev) => Math.max(0, prev + r.familyCash));
    if (r.repDelta !== 0) changeReputation(r.repDelta);
    r.achievements.forEach((id) => unlockAchievement(id));
    const simEvent = r.simEvent;
    if (simEvent) {
      if (!isHistoricalEventId(simEvent.defId)) {
        recordSimRecent(simEvent.defId, nextY, nextM);
      }
      setSimEvents((prev) => [...prev, simEvent]);
      setSimQuiet(null);
    } else if (r.simQuiet) {
      setSimQuiet(r.simQuiet);
    }
    if (r.auction.action === 'open') setAuction(r.auction.next);
    else if (r.auction.action === 'close') setAuction(null);

    const mStr = nextM < 10 ? `0${nextM}` : `${nextM}`;
    const { notes, enteredEvent, ageNextMonth } = r;
    if (r.died) {
      setShowSuccession(true);
      showToast(t('toast.died', { date: `${nextY}.${mStr}`, name: playerName, age: ageNextMonth }));
    } else if (enteredEvent) {
      showToast(t('toast.crisis', { title: rateEventText(enteredEvent).title, rate: formatRate(enteredEvent.loanRateDelta), notes: notes.join('｜') }));
    } else {
      showToast(t('toast.newMonth', { date: `${nextY}.${mStr}`, notes: notes.join('｜') }));
    }
    playSfx('month');
    // 等本月结算写入本地存档后再同步到云端
    setTimeout(() => void cloud.saveNow(), 1500);
    return { advanced: true, nextYear: nextY, nextMonth: nextM, died: r.died };
  };

  // 开发测试工具：一键快进。每次只推进一个月，等界面用新状态重新渲染后再推进下一个月，
  // 保证每个月都按最新的现金、健康、家族等状态完整结算；角色去世时自动停止。
  React.useEffect(() => {
    if (fastForwardRemaining <= 0 || smartFastForward) return;
    if (isRegistered && health <= 0) {
      setFastForwardRemaining(0);
      return;
    }
    const timer = setTimeout(() => {
      handleNextMonth();
      setFastForwardRemaining((n) => Math.max(0, n - 1));
    }, 0);
    return () => clearTimeout(timer);
  }, [fastForwardRemaining, gameYear, gameMonth, health, smartFastForward]);

  return { handleNextMonth };
};
