import React, { useState } from 'react';
import { ageAt, buildFamilyMembers, childLifespan, getOrigin, succeed, findDescendant, findDescendantPath, heirStartHealth, HEIR_MAX_DEPTH, Gender, FamilyMemberView } from '../lib/family';
import { randomTraits } from '../lib/traits';
import { REP, clampReputation } from '../lib/reputation';
import { unlockAchievement } from '../lib/achievements';
import { randomAppearance } from '../lib/appearance';
import {
  heldCashValue,
  takeCustody,
  takePropertyCustody,
  ORPHANAGE_NAME,
  ADULT_AGE as GUARDIAN_ADULT_AGE,
} from '../lib/guardianship';
import { loadOwnedProperties, mergeInheritedProperties, saveOwnedProperties } from '../lib/housing';
import { VISA_KEYS } from '../lib/visa';
import { CHILD_JOB_KEY, classById } from '../lib/lineage';
import { addLifeLog, readLifeLog, clearLifeLog } from '../lib/lifeLog';
import { LAST_WORK_MONTH_KEY } from '../lib/monthly';
import { LICENSES_KEY } from '../lib/vehicles';
import { PRISON_KEY, CRIMINAL_RECORD_KEY } from '../lib/prison';
import { MILITARY_SERVICE_KEY } from '../lib/historicalEvents';
import { COURT_CASES_KEY, COURT_HISTORY_KEY } from '../lib/court';
import { loadAccounts, saveAccounts as persistBankAccounts, currentRateEvent } from '../lib/bank';
import { settleEstateSuccession } from '../lib/estateTax';
import { loadTaxState, saveTaxState } from '../lib/tax';
import { DEFAULT_SLAVE_STATUS, loadSlaveStatus, saveSlaveStatus } from '../lib/slavery';
import { inferHeirEducation, saveEducation } from '../lib/education';
import { EMPTY_ORG_STATE, saveOrg } from '../lib/org';
import { inheritFarmsOnSuccession, loadFarms, saveFarms } from '../lib/farm';
import { CURRENT_JOB_KEY, JOB_HISTORY_KEY } from '../components/JobModal';
import type { Game } from './useGameState';
import { CURRENCY } from '../data/seasons';
import i18n from '../i18n';
import { relationLabel } from '../lib/kinship';
import { inheritStableOnSuccession, loadStableState, saveStableState } from '../features/horse-racing/horseStable';

// 家族传承：角色去世后由子嗣或兄弟姐妹继承（第 21 题），50 岁后主动传位（第 58 题），子嗣逼宫（第 59 题）。
// 未成年继承时一半家产交由监护人托管（第 25 题）。

export const useSuccession = ({ game, currentAge, playerOccupation, setShowSuccession, setFastForwardRemaining, showToast }: {
  game: Game;
  currentAge: number;
  playerOccupation: string;
  setShowSuccession: React.Dispatch<React.SetStateAction<boolean>>;
  setFastForwardRemaining: React.Dispatch<React.SetStateAction<number>>;
  showToast: (msg: string) => void;
}) => {
  const { isRegistered, gender, playerName, coins, health, gameYear, gameMonth, bankDeposit, bankLoan, family, guardianship, playerTraits, appearance, playerLifespan } = game.state;
  const { setGender, setBirthRegisteredYear, setPlayerName, setCoins, setHealth, setBankDeposit, setBankLoan, setFamily, setDisease, setPlayerTraits, setReputation, setGuardianship, setSimEvents, setMilitaryService, setAppearance, setPlayerLifespan, setAntibodies } = game.setters;
  /** 由子嗣或兄弟姐妹继承：资产保留，身份、年龄、家族世系换成继承人（undefined.md 第 21 题） */
  /** 主动传位（第 58 题）：主角年满 RETIRE_MIN_AGE 岁，可把家业传给年满 18 岁的在世子女或孙辈（第 73 题） */
  const RETIRE_MIN_AGE = 50;
  const handleSuccession = (heirId: string, keepRecords: boolean, retire = false, coup = false) => {
    const members = buildFamilyMembers(family, {
      playerName,
      playerGender: gender,
      playerAge: currentAge,
      playerOccupation,
      gameYear,
      gameMonth,
    });
    const { state: nextFamily, heir } = succeed(
      family,
      members,
      heirId,
      { name: playerName, gender: (gender === '女' ? '女' : '男') as Gender, age: currentAge, occupation: playerOccupation, appearance: appearance ?? undefined, traits: playerTraits },
      gameYear,
      gameMonth,
      retire ? { lifespan: playerLifespan ?? currentAge + 20, coup } : undefined,
    );
    const newRegYear = gameYear - (heir.age - 8);
    // 第 53 题：子女、孙辈继承时带着自己的抗体；兄弟姐妹没有记录抗体
    const heirSource = findDescendant(family, heirId);
    // 起始健康按代数叠加；继承人出生在历史大事件期间的这一代少加
    const generations = heir.kind === 'sibling' ? 0 : findDescendantPath(family.children, heirId)?.length ?? 1;
    const startHealth = heirStartHealth(family.startHealth, generations, currentRateEvent(heirSource?.birthYear ?? gameYear - heir.age) !== null);
    setAntibodies(heirSource?.antibodies ?? []);
    setAppearance(heirSource?.appearance ?? randomAppearance(heir.gender));
    // 第 17 题：玩家可选择把前任主角的人生大事写入族谱
    const records = keepRecords
      ? readLifeLog()
          .filter((e) => e.category === '大事')
          .map((e) => ({ year: e.year, month: e.month, title: `${playerName}：${e.title}`, desc: e.desc }))
      : [];
    setFamily({ ...nextFamily, startHealth, events: [...nextFamily.events.slice(0, -1), ...records, ...nextFamily.events.slice(-1)] });
    setSimEvents([]);
    setMilitaryService(null);
    setPlayerName(heir.name);
    setGender(heir.gender);
    setBirthRegisteredYear(newRegYear);
    setHealth(startHealth);
    setDisease(null);
    try {
      localStorage.setItem('amigo_player_name', heir.name);
      localStorage.setItem('amigo_gender', heir.gender);
      localStorage.setItem('amigo_birth_registered_year', String(newRegYear));
      // 继承人的职业生涯从头开始
      localStorage.setItem(CURRENT_JOB_KEY, '');
      localStorage.setItem(JOB_HISTORY_KEY, '[]');
      localStorage.removeItem(CHILD_JOB_KEY);
      localStorage.removeItem('amigo_job_months_worked');
      localStorage.removeItem(LAST_WORK_MONTH_KEY);
      // 执照是个人证件，继承人要重新考；车辆属于家族，保留（第 67.4 题）
      localStorage.removeItem(LICENSES_KEY);
      // 服刑、兵役与前科是个人的，继承人不受影响
      localStorage.removeItem(PRISON_KEY);
      localStorage.removeItem(MILITARY_SERVICE_KEY);
      localStorage.removeItem(CRIMINAL_RECORD_KEY);
      localStorage.removeItem(COURT_CASES_KEY);
      localStorage.removeItem(COURT_HISTORY_KEY);
      localStorage.removeItem(VISA_KEYS.lastHealthYear);
    } catch (err) {
      console.warn('[传承] 重置继承人个人状态失败', err);
    }
    setShowSuccession(false);
    setPlayerTraits(heir.traits && heir.traits.length > 0 ? heir.traits : randomTraits());
    setPlayerLifespan(null);
    setReputation((r) => clampReputation(r * REP.heirShare));
    unlockAchievement('succession');

    // 若前任当家人仍在监护托管期即辞世，先合并前任待返还的托管资金与代管房产再向新继承人分配
    const priorHeldCash = heldCashValue(guardianship);
    const priorHeldProps = guardianship?.phase === 'holding' ? (guardianship.heldProperties ?? []) : [];
    const mergedCoins = coins + priorHeldCash;
    const estateProperties = mergeInheritedProperties(loadOwnedProperties(), priorHeldProps, false);

    // 世代遗产印花税与非继承人成年子女分产（仅计入在世成年子女；奴籍无析产扣减）
    const isSlaveFamily = getOrigin(family).classId === 'slave';
    const otherAdultChildrenCount = isSlaveFamily
      ? 0
      : family.children.filter((c) => {
          const cAge = ageAt(c.birthYear, c.birthMonth, gameYear, gameMonth);
          return c.id !== heirId && cAge >= GUARDIAN_ADULT_AGE && cAge < childLifespan(c);
        }).length;
    const estateSettle = settleEstateSuccession({
      cash: mergedCoins,
      accounts: loadAccounts(bankDeposit, bankLoan),
      otherAdultChildrenCount,
      year: gameYear,
      month: gameMonth,
    });
    const estateCoins = estateSettle.cashLeft;
    const estateAccounts = estateSettle.accounts;
    // 继承人开启新年度税务计税周期，保留未清欠税余额；清理前任的个人逃亡冷却与债务违约计数
    const prevTax = loadTaxState();
    saveTaxState({ ...prevTax, ytdIncome: 0 });
    if (getOrigin(nextFamily).classId === 'slave') {
      const prevSlave = loadSlaveStatus();
      saveSlaveStatus({ ...prevSlave, escapeCooldownMonths: 0, debtDefaultMonths: 0 });
    } else {
      saveSlaveStatus(DEFAULT_SLAVE_STATUS);
    }
    // 学历按新继承人年龄与阶层补算；社团政党为个人归属清空；名下企业与农场属家族资产保留（农场重置季节短工与已继位管事）
    saveEducation(inferHeirEducation(heir.age, classById(getOrigin(nextFamily).classId).id));
    saveOrg(EMPTY_ORG_STATE);
    const currentFarms = loadFarms();
    if (currentFarms.length > 0) {
      saveFarms(inheritFarmsOnSuccession(currentFarms, heirId));
    }

    // 未成年继承：现金与存款的一半交由监护人托管；有个人监护人时继承房产也托管至 18 岁交接，无个人监护人时房产直接归继承人
    let guardianshipLog: { title: string; desc: string; i18nKey: string; params: Record<string, string | number> } | null = null;
    if (heir.age < GUARDIAN_ADULT_AGE) {
      const newMembers: FamilyMemberView[] = buildFamilyMembers(nextFamily, {
        playerName: heir.name,
        playerGender: heir.gender,
        playerAge: heir.age,
        playerOccupation: '',
        gameYear,
        gameMonth,
      });
      const spouseAlive = family.spouse ? newMembers.find((m) => m.name === family.spouse!.name && m.status !== '已故') : undefined;
      const eldest = newMembers
        .filter((m) => !m.isPlayer && m.status !== '已故' && m.age >= GUARDIAN_ADULT_AGE && ['parent', 'grandparent', 'uncle', 'granduncle', 'sibling'].includes(m.kin ?? ''))
        .sort((a, b) => b.age - a.age)[0];
      const guardianName = spouseAlive?.name ?? eldest?.name ?? ORPHANAGE_NAME;
      const custody = takeCustody(estateCoins, estateAccounts);
      const propCustody = takePropertyCustody(estateProperties, guardianName);
      saveOwnedProperties(propCustody.keptProperties);
      setCoins(custody.cashLeft);
      const totals = persistBankAccounts(custody.accounts);
      setBankDeposit(totals.deposit);
      setBankLoan(totals.loan);
      setGuardianship({
        guardianName,
        held: custody.held,
        ...(propCustody.heldProperties.length > 0 ? { heldProperties: propCustody.heldProperties } : {}),
        phase: 'holding',
        supportPerMonth: 0,
        supportMonthsLeft: 0,
      });
      guardianshipLog =
        propCustody.heldProperties.length > 0
          ? {
              title: '监护托管',
              desc: `${guardianName}代为管理一半家产 ${custody.held.toLocaleString()} ${CURRENCY.symbol} 与 ${propCustody.heldProperties.length} 套继承房产，成年后返还。`,
              i18nKey: 'guardianshipStartWithProperties',
              params: {
                guardian: guardianName,
                held: custody.held.toLocaleString(),
                count: propCustody.heldProperties.length,
                symbol: CURRENCY.symbol,
              },
            }
          : {
              title: '监护托管',
              desc: `${guardianName}代为管理一半家产 ${custody.held.toLocaleString()} ${CURRENCY.symbol}，成年后返还。`,
              i18nKey: 'guardianshipStart',
              params: { guardian: guardianName, held: custody.held.toLocaleString(), symbol: CURRENCY.symbol },
            };
    } else {
      setCoins(estateCoins);
      const totals = persistBankAccounts(estateAccounts);
      setBankDeposit(totals.deposit);
      setBankLoan(totals.loan);
      if (priorHeldProps.length > 0) {
        saveOwnedProperties(estateProperties);
      }
      setGuardianship(null);
    }
    // 继承人开始新的人生日志
    clearLifeLog();
    addLifeLog(
      '大事',
      '继承家业',
      coup ? `联合族人逼宫，迫使 ${playerName} 退位，接过了家业。` : retire ? `${playerName} 退居幕后，作为${heir.relation}接过了家业。` : `${playerName} 辞世后，作为${heir.relation}继承了家业。`,
      { year: gameYear, month: gameMonth, age: heir.age },
      { key: coup ? 'inheritCoup' : retire ? 'inheritRetire' : 'inheritDeath', params: { player: playerName, relation: heir.relation } },
    );
    if (estateSettle.totalDeducted > 0) {
      addLifeLog(
        '财富',
        '遗产印花税与析产',
        `缴纳遗产印花税 ${estateSettle.stampDuty.toLocaleString()} ${CURRENCY.symbol}，其余成年子女分产 ${estateSettle.siblingSplit.toLocaleString()} ${CURRENCY.symbol}。`,
        { year: gameYear, month: gameMonth, age: heir.age },
        {
          key: 'estateSettled',
          params: {
            duty: estateSettle.stampDuty.toLocaleString(),
            split: estateSettle.siblingSplit.toLocaleString(),
            symbol: CURRENCY.symbol,
          },
        },
      );
    }
    if (guardianshipLog) {
      addLifeLog(
        '财富',
        guardianshipLog.title,
        guardianshipLog.desc,
        { year: gameYear, month: gameMonth, age: heir.age },
        { key: guardianshipLog.i18nKey, params: guardianshipLog.params },
      );
    }
    // 家族马厩中的在世赛马随家业一并传承给继承人，上代剩余正式赛次数清空
    const inheritedStable = inheritStableOnSuccession(loadStableState());
    saveStableState(inheritedStable.state);
    if (inheritedStable.inheritedNames.length > 0) {
      const namesText = inheritedStable.inheritedNames.join(i18n.t('listSeparator', { ns: 'common' }));
      addLifeLog(
        '财富',
        '继承家族马厩',
        `接手家族在世赛马共 ${inheritedStable.inheritedNames.length} 匹（${namesText}），继续续写马厩传奇。`,
        { year: gameYear, month: gameMonth, age: heir.age },
        {
          key: 'stableInherited',
          params: { count: inheritedStable.inheritedNames.length, names: namesText },
        },
      );
    }
    showToast(i18n.t(coup ? 'game:succession.coup' : retire ? 'game:succession.retire' : 'game:succession.inherit', { relation: relationLabel(heir.relation), heir: heir.name, player: playerName, age: heir.age, health: startHealth }));
  };
  const [pendingCoup, setPendingCoup] = useState<string | null>(null);
  React.useEffect(() => {
    if (!pendingCoup) return;
    const id = pendingCoup;
    setPendingCoup(null);
    if (isRegistered && health > 0 && family.children.some((c) => c.id === id)) {
      setFastForwardRemaining(0);
      handleSuccession(id, true, true, true);
    }
  }, [pendingCoup]);
  const handleRetire = (heirId: string): string | null => {
    if (!isRegistered || health <= 0) return i18n.t('game:succession.deceased');
    if (currentAge < RETIRE_MIN_AGE) return i18n.t('game:succession.retireMinAge', { age: RETIRE_MIN_AGE });
    // 第 73 题：可以跳过子辈，直接传给孙辈
    const path = findDescendantPath(family.children, heirId);
    if (!path || path.length > HEIR_MAX_DEPTH) return i18n.t('game:succession.onlyDescendants');
    const heir = path[path.length - 1];
    if (ageAt(heir.birthYear, heir.birthMonth, gameYear, gameMonth) < 18) return i18n.t(path.length === 1 ? 'game:succession.childTooYoung' : 'game:succession.grandchildTooYoung');
    handleSuccession(heirId, true, true);
    return null;
  };

  return { handleSuccession, setPendingCoup, handleRetire };
};
