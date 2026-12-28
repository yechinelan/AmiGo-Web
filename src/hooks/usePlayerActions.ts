import { useTranslation } from 'react-i18next';
import type { Game } from './useGameState';
import { addHeirloom, getHeirlooms, getOrigin, renounceTitleForRevolution, type RenounceSource } from '../lib/family';
import { clampReputation, CHARITY_UNIT, charityRemaining } from '../lib/reputation';
import { eventDef, resolveOption, optionBlocked, type Resolution } from '../lib/simEvents';
import {
  createMilitaryService,
  historicalEventById,
  historicalOptionBlocked,
  historicalOptionsFor,
  resolveHistoricalOption,
  saveMilitaryService,
  upsertHistoricalRecord,
} from '../lib/historicalEvents';
import { heirloomById, heirloomReputationOf, heirloomSourceForEvent } from '../lib/heirlooms';
import { addCase, appealCase, loadCases, saveCases, suitCase } from '../lib/court';
import { JAIL_REPUTATION, crimeLabel, savePrison, saveCriminalRecord, recordOnRelease, sentenceTo, isInPrison } from '../lib/prison';
import { CHILD_JOB_KEY } from '../lib/lineage';
import { consumeSwornGuard, loadRetainers, saveRetainers } from '../lib/retainers';
import { loadOrg } from '../lib/org';
import {
  FARM_LOCUST_EVENT_ID,
  FARM_REQUISITION_EVENT_ID,
  applyLocustMitigation,
  loadFarms,
  resolveWartimeRequisition,
  saveFarms,
} from '../lib/farm';
import {
  ACHIEVEMENT_REBEL_PRINCE,
  ROYAL_REV_GARRISON_MUTINY_ID,
  applyRoyalRevolutionChoice,
  isRoyalRevolutionEventId,
  loadRoyalRevolution,
  recordRoyalRenunciation,
  royalRevMutinySuccessChance,
  saveRoyalRevolution,
} from '../lib/royalRevolution';
import { unlockAchievement } from '../lib/achievements';
import { addLifeLog } from '../lib/lifeLog';
import { CURRENT_JOB_KEY } from '../components/JobModal';
import { CURRENCY } from '../data/seasons';

/**
 * 当家人的日常操作：声望变化、入狱、慈善捐款、处理推演事件。
 * 这些操作会同时改动多处游戏状态与存档，由多个界面共用。
 */
export const usePlayerActions = ({
  game,
  currentAge,
  showToast,
  setShowSuccession,
}: {
  game: Game;
  currentAge: number;
  showToast: (msg: string) => void;
  /** 处理推演事件后健康归零时打开传承界面 */
  setShowSuccession: (show: boolean) => void;
}) => {
  const { t } = useTranslation('app');
  const { isRegistered, gender, playerName, coins, health, gameYear, gameMonth, charity, simEvents, militaryService, godMode, family } = game.state;
  const { setCoins, setHealth, setFamily, setReputation, setCharity, setSimEvents, setSimScore, setHistoricalRecords, setMilitaryService, setSecretSocietyInvited } = game.setters;

  // 特质（第 27 题）、声望（第 22 题）
  const changeReputation = (delta: number) => setReputation((r) => clampReputation(r + delta));

  /** 入狱（第 67.7 题）：丢掉工作与童工，声望下降；返回提示文字 */
  const jailPlayer = (crime: string, months: number): string => {
    savePrison(sentenceTo(crime, months, gameYear, gameMonth));
    try {
      localStorage.setItem(CURRENT_JOB_KEY, '');
      localStorage.removeItem(CHILD_JOB_KEY);
    } catch (err) {
      console.warn('[角色] 入狱清理职业存档失败', err);
    }
    changeReputation(JAIL_REPUTATION);
    // 服刑期间可以到法院上诉（第 67.6 题）
    saveCases(addCase(loadCases(), appealCase(crime, gameYear, gameMonth)));
    addLifeLog(
      '大事',
      `因${crime}入狱`,
      `被判入狱 ${months} 个月，丢掉了工作，声望 ${JAIL_REPUTATION}。可以到法院上诉。`,
      undefined,
      { key: 'jailed', params: { crime, months, rep: JAIL_REPUTATION } },
    );
    return t('jailed', { crime: crimeLabel(crime), months });
  };

  /** 慈善捐款：每 10,000 ₽ 声望 +1，每个游戏月最多 +5 */
  const handleDonate = (amount: number): string => {
    if (!isRegistered) return t('donate.notRegistered');
    if (coins < amount) return t('donate.noMoney', { amount: amount.toLocaleString(), symbol: CURRENCY.symbol });
    const monthKey = `${gameYear}-${gameMonth}`;
    const gain = Math.min(Math.floor(amount / CHARITY_UNIT), charityRemaining(charity, monthKey));
    setCoins((c) => c - amount);
    changeReputation(gain);
    setCharity({ month: monthKey, gained: (charity?.month === monthKey ? charity.gained : 0) + gain });
    if (amount >= 100000) {
      addLifeLog('大事', '慷慨解囊', `向慈善会捐款 ${amount.toLocaleString()} ${CURRENCY.symbol}。`, undefined, {
        key: 'charityDonated',
        params: { amount: amount.toLocaleString(), symbol: CURRENCY.symbol },
      });
    }
    return gain > 0 ? t('donate.thanks', { gain }) : t('donate.capped');
  };

  /** 处理推演事件与历史大事件的选项：结算现金、健康、声望以及入狱、前科、服役、结社与传家宝 */
  const handleSimResolve = (uid: string, optionIndex: number): Resolution | null => {
    const inst = simEvents.find((e) => e.uid === uid);
    if (!inst) {
      return null;
    }
    if (isInPrison()) {
      showToast(t('toast.inPrison'));
      return null;
    }

    const histDef = historicalEventById(inst.defId);
    if (histDef) {
      const currentRetainers = loadRetainers();
      const ctx = {
        age: currentAge,
        gender,
        classId: getOrigin(family).classId,
        coins,
        inPrison: false,
        inMilitaryService: Boolean(militaryService),
        privateTroops: currentRetainers.privateTroops,
        orgId: loadOrg().orgId,
      };
      const options = historicalOptionsFor(histDef, ctx);
      const option = options[optionIndex];
      if (!option || historicalOptionBlocked(option, coins)) {
        return null;
      }
      const res = resolveHistoricalOption(histDef, option.id, ctx);
      if (!res) {
        return null;
      }
      // 遭遇被捕入狱或重伤濒危时，若有死士自动消耗 1 名死士舍身护主挡灾
      let retainersAfterEvent = currentRetainers;
      let finalHealthDelta = res.health;
      let finalJail = res.jail;
      const severeThreat = Boolean(res.jail) || res.health <= -12 || (!godMode && health + res.health <= 0);
      if (severeThreat) {
        const afterGuard = consumeSwornGuard(retainersAfterEvent);
        if (afterGuard) {
          retainersAfterEvent = afterGuard;
          saveRetainers(retainersAfterEvent);
          finalHealthDelta = Math.max(0, res.health);
          finalJail = undefined;
          addLifeLog('大事', '死士舍身护主', `在「${histDef.title}」险境中，忠心死士拼死殿后替你脱险，免于重伤与牢狱之灾。`, undefined, {
            key: 'guardSavedPlayer',
          });
          showToast(t('toast.guardSaved'));
        }
      }
      // 贵族或皇族弃爵带兵投义：降为平民、记录「昔日弃爵投义」档案并移交全部在编私兵
      if (res.renounceTitle) {
        if (retainersAfterEvent.privateTroops > 0) {
          retainersAfterEvent = { ...retainersAfterEvent, privateTroops: 0 };
          saveRetainers(retainersAfterEvent);
        }
        const troopsCommitted = res.renounceTitle.troopsCommitted;
        const fromClassId = res.renounceTitle.fromClassId;
        setFamily((prev) =>
          renounceTitleForRevolution(prev, gameYear, gameMonth, troopsCommitted, histDef.id as RenounceSource).state,
        );
        saveRoyalRevolution(recordRoyalRenunciation(loadRoyalRevolution(), fromClassId, troopsCommitted));
        unlockAchievement(ACHIEVEMENT_REBEL_PRINCE);
        addLifeLog(
          '大事',
          '弃爵带兵投义',
          `放弃旧爵位转为平民，率 ${troopsCommitted} 名私兵投身革命阵营，声望 +${res.reputation}。`,
          undefined,
          {
            key: 'titleRenounced',
            params: { fromClassId, troops: troopsCommitted, rep: res.reputation },
          },
        );
      }
      const newHealth = godMode ? 100 : Math.max(0, Math.min(100, health + finalHealthDelta));
      setCoins((prev) => Math.max(0, prev + res.coins));
      setHealth(newHealth);
      if (res.reputation !== 0) {
        changeReputation(res.reputation);
      }
      setSimScore((n) => n + res.score);
      setSimEvents((prev) => prev.filter((e) => e.uid !== uid));
      setHistoricalRecords((prev) =>
        upsertHistoricalRecord(prev, {
          eventId: histDef.id,
          year: inst.year,
          month: inst.month,
          mode: 'resolved',
          optionId: res.optionId,
          outcomeVariant: res.outcomeVariant,
          ...(res.extraAmount !== undefined ? { extraAmount: res.extraAmount } : {}),
          summary: res.text,
          playerName,
          age: currentAge,
        }),
      );
      addLifeLog('大事', histDef.headline, `${option.label}：${res.text}`, undefined, {
        historicalEvent: {
          id: histDef.id,
          optionId: res.optionId,
          outcomeVariant: res.outcomeVariant,
          ...(res.extraAmount !== undefined ? { extraAmount: res.extraAmount } : {}),
          symbol: CURRENCY.symbol,
        },
      });
      if (finalJail) {
        showToast(jailPlayer(finalJail.crime, finalJail.months));
      }
      if (res.criminalRecord) {
        saveCriminalRecord(recordOnRelease(res.criminalRecord.crime, gameYear, gameMonth));
      }
      if (res.grantSecretSociety) {
        setSecretSocietyInvited(true);
      }
      if (res.startMilitaryService) {
        try {
          localStorage.setItem(CURRENT_JOB_KEY, '');
          localStorage.removeItem(CHILD_JOB_KEY);
        } catch (err) {
          console.warn('[兵役] 应征入伍清理职业存档失败', err);
        }
        const nextSvc = createMilitaryService(histDef.id, gameYear, gameMonth, res.startMilitaryService);
        saveMilitaryService(nextSvc);
        setMilitaryService(nextSvc);
      }
      if (res.heirloom) {
        const h = heirloomById(res.heirloom);
        const alreadyOwned = getHeirlooms(family).some((item) => item.id === res.heirloom);
        if (!alreadyOwned) {
          setFamily((prev) =>
            addHeirloom(prev, {
              id: res.heirloom!,
              source: heirloomSourceForEvent(histDef.id, histDef.title),
              year: gameYear,
              month: gameMonth,
              keeper: '当家人',
              repGranted: true,
            }),
          );
          const repGain = heirloomReputationOf(res.heirloom);
          if (repGain > 0) {
            changeReputation(repGain);
          }
          if (h) {
            addLifeLog('大事', `获得传家宝：${h.name}`, h.desc, undefined, {
              key: 'heirloomGained',
              params: { heirloomId: h.id, name: h.name, desc: h.desc },
            });
          }
        }
      }
      if (isRegistered && newHealth <= 0) {
        addLifeLog('大事', '辞世', `${playerName} 离开了人世，享年 ${currentAge} 岁。`, undefined, {
          key: 'died',
          params: { name: playerName, age: currentAge },
        });
        setShowSuccession(true);
      }
      return {
        coins: res.coins,
        health: finalHealthDelta,
        score: res.score,
        text: res.text,
        succeeded: res.succeeded,
        reputation: res.reputation,
        heirloom: res.heirloom,
        jail: finalJail,
        criminalRecord: res.criminalRecord,
        grantSecretSociety: res.grantSecretSociety,
        startMilitaryService: res.startMilitaryService,
        optionId: res.optionId,
        outcomeVariant: res.outcomeVariant,
        extraAmount: res.extraAmount,
        ...(res.renounceTitle ? { renouncedTitle: res.renounceTitle } : {}),
      };
    }

    const def = eventDef(inst);
    const option = def?.options[optionIndex];
    if (!def || !option || optionBlocked(option, coins, inst.year, inst.month)) {
      return null;
    }
    const effectiveOption =
      def.id === ROYAL_REV_GARRISON_MUTINY_ID && optionIndex === 1
        ? { ...option, chance: royalRevMutinySuccessChance(family.renouncedTitle, loadOrg().orgId) }
        : option;
    const result = resolveOption(effectiveOption, Math.random, inst.year, inst.month);
    let extraFarmCoins = 0;
    let extraFarmRep = 0;
    let extraRoyalGrantSecret = false;
    let extraRoyalHeirloom: string | undefined;
    if (def.id === FARM_LOCUST_EVENT_ID && optionIndex === 0) {
      saveFarms(applyLocustMitigation(loadFarms()));
    } else if (def.id === FARM_REQUISITION_EVENT_ID) {
      const reqMode = optionIndex === 0 ? 'comply' : result.succeeded ? 'smuggle_success' : 'smuggle_caught';
      const settled = resolveWartimeRequisition(loadFarms(), reqMode, inst.year, inst.month);
      saveFarms(settled.farms);
      extraFarmCoins = settled.cashDelta;
      if (optionIndex === 0) {
        extraFarmRep = 1;
      }
    } else if (isRoyalRevolutionEventId(def.id)) {
      const revEffect = applyRoyalRevolutionChoice({
        defId: def.id,
        optionIndex,
        succeeded: result.succeeded,
        state: loadRoyalRevolution(),
        year: gameYear,
        month: gameMonth,
      });
      saveRoyalRevolution(revEffect.state);
      extraFarmRep += revEffect.repDelta;
      extraRoyalGrantSecret = revEffect.grantSecretSociety;
      extraRoyalHeirloom = revEffect.grantHeirloomId;
      if (revEffect.conservativeAffinityDelta !== 0) {
        const delta = revEffect.conservativeAffinityDelta;
        setFamily((prev) => {
          const nextAff = { ...prev.affinity };
          for (const m of prev.origin?.members ?? []) {
            if (m.kin === 'parent' || m.kin === 'grandparent' || m.kin === 'uncle' || m.kin === 'granduncle') {
              nextAff[m.id] = Math.max(0, (nextAff[m.id] ?? m.defaultAffinity) + delta);
            }
          }
          return { ...prev, affinity: nextAff };
        });
      }
    }
    let finalSimHealth = result.health;
    let finalSimJail = result.jail;
    const simSevere = Boolean(result.jail) || result.health <= -12 || (!godMode && health + result.health <= 0);
    if (simSevere) {
      const afterGuard = consumeSwornGuard(loadRetainers());
      if (afterGuard) {
        saveRetainers(afterGuard);
        finalSimHealth = Math.max(0, result.health);
        finalSimJail = undefined;
        addLifeLog('大事', '死士舍身护主', `遭遇「${def.title}」险境，忠心死士挺身挡灾，免于重伤与入狱。`, undefined, {
          key: 'guardSavedPlayer',
        });
        showToast(t('toast.guardSaved'));
      }
    }
    const newHealth = godMode ? 100 : Math.max(0, Math.min(100, health + finalSimHealth));
    const totalSimCoins = result.coins + extraFarmCoins;
    setCoins((prev) => Math.max(0, prev + totalSimCoins));
    setHealth(newHealth);
    if (extraFarmRep !== 0) {
      changeReputation(extraFarmRep);
    }
    if (extraRoyalGrantSecret) {
      setSecretSocietyInvited(true);
    }
    setSimScore((n) => n + result.score);
    setSimEvents((prev) => prev.filter((e) => e.uid !== uid));
    addLifeLog('大事', def.headline, `${option.label}：${result.text}`, undefined, {
      simEvent: {
        id: def.id,
        optionIndex,
        succeeded: result.succeeded,
        jailed: Boolean(finalSimJail),
        year: inst.year,
        month: inst.month,
        symbol: CURRENCY.symbol,
      },
    });
    if (finalSimJail) {
      showToast(jailPlayer(finalSimJail.crime, finalSimJail.months));
    }
    if (result.lawsuit) {
      saveCases(addCase(loadCases(), suitCase(result.lawsuit, gameYear, gameMonth, inst.uid)));
    }
    const grantedHeirloom = result.heirloom ?? extraRoyalHeirloom;
    if (grantedHeirloom) {
      const h = heirloomById(grantedHeirloom);
      const alreadyOwned = getHeirlooms(family).some((item) => item.id === grantedHeirloom);
      if (!alreadyOwned) {
        setFamily((prev) =>
          addHeirloom(prev, {
            id: grantedHeirloom,
            source: heirloomSourceForEvent(def.id, def.title),
            year: gameYear,
            month: gameMonth,
            keeper: '当家人',
            repGranted: true,
          }),
        );
        const repGain = heirloomReputationOf(grantedHeirloom);
        if (repGain > 0) {
          changeReputation(repGain);
        }
        if (h) {
          addLifeLog('大事', `获得传家宝：${h.name}`, h.desc, undefined, {
            key: 'heirloomGained',
            params: { heirloomId: h.id, name: h.name, desc: h.desc },
          });
        }
      }
    }
    if (isRegistered && newHealth <= 0) {
      addLifeLog('大事', '辞世', `${playerName} 离开了人世，享年 ${currentAge} 岁。`, undefined, { key: 'died', params: { name: playerName, age: currentAge } });
      setShowSuccession(true);
    }
    return {
      ...result,
      coins: totalSimCoins,
      health: finalSimHealth,
      jail: finalSimJail,
      ...(extraFarmRep !== 0 ? { reputation: extraFarmRep } : {}),
      ...(extraRoyalGrantSecret ? { grantSecretSociety: true } : {}),
      ...(grantedHeirloom ? { heirloom: grantedHeirloom } : {}),
    };
  };

  return { changeReputation, jailPlayer, handleDonate, handleSimResolve };
};
