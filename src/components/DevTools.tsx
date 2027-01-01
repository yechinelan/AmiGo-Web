import React from 'react';
import { useGameApp } from '../contexts/GameAppContext';
import { DevToolsPanel } from './DevToolsPanel';
import { addChildForTesting, addHeirloom, buildFamilyMembers, getConsignedHeirloomIds, getHeirlooms } from '../lib/family';
import {
  activeAchievementsForSeason,
  clearAchievementsForTesting,
  readAchievements,
  readGiftsGiven,
  recordGiftsGiven,
  unlockAchievement,
  unlockAllForTesting,
} from '../lib/achievements';
import { BEAUTY_TRAIT, applyBeauty, randomAppearance } from '../lib/appearance';
import { DISEASES, antibodyNames } from '../lib/disease';
import { addGifts, giftCount } from '../lib/gifts';
import { HEIRLOOMS, generateAuction, heirloomReputationOf, heirloomSourceForEvent, isInvited } from '../lib/heirlooms';
import { clampReputation } from '../lib/reputation';
import { layoffAllForTesting } from '../lib/kinJobs';
import { familyAllowance } from '../lib/allowance';
import { submitSeasonScore } from '../lib/authClient';
import { saveStored } from '../lib/storage';
import { GACHA_PITY_KEY, PITY_LIMITED } from '../lib/gacha';
import { HISTORICAL_EVENTS, isHistoricalEventId, saveMilitaryService } from '../lib/historicalEvents';
import { CURRENCY, currentSeason } from '../data/seasons';
import { classById, classLabel, type ClassId } from '../lib/lineage';
import {
  DEFAULT_SLAVE_STATUS,
  loadSlaveStatus,
  saveSlaveStatus,
  type SlaveStatus,
} from '../lib/slavery';
import {
  EMPTY_RETAINERS,
  loadRetainers,
  saveRetainers,
  type RetainerState,
} from '../lib/retainers';
import { loadTaxState, saveTaxState, type TaxState } from '../lib/tax';
import { cpiIndex } from '../lib/cpi';
import { EMPTY_EDUCATION_STATE, loadEducation, saveEducation, type MajorId } from '../lib/education';
import { foundCompany, loadCompanies, saveCompanies } from '../lib/company';
import {
  EMPTY_FARM_META,
  FARM_LOCUST_EVENT_ID,
  FARM_REQUISITION_EVENT_ID,
  buildFacility,
  buyFarm,
  loadFarms,
  saveFarmMeta,
  saveFarms,
} from '../lib/farm';
import { EMPTY_GOLD_HOLDINGS, grantGoldForTesting, loadGoldHoldings, saveGoldHoldings } from '../lib/gold';
import { EMPTY_ORG_STATE, saveOrg } from '../lib/org';
import {
  EMPTY_ROYAL_REV_STATE,
  ROYAL_REV_AWAKENING_ID,
  ROYAL_REV_CLAN_PURGE_ID,
  ROYAL_REV_GARRISON_MUTINY_ID,
  saveRoyalRevolution,
} from '../lib/royalRevolution';

const SCRIPTURE_HEIRLOOM_GRANTS: ReadonlyArray<{ id: string; eventId: string }> = [
  { id: 'zhanguo_shuyi', eventId: 'zhanguo_shuyi_find' },
  { id: 'zhanguo_old_aminoac', eventId: 'zhanguo_aminoac_find' },
  { id: 'dongtu_architecture', eventId: 'dongtu_manual_find' },
  { id: 'yuantian_scripture', eventId: 'yuantian_scripture_find' },
];

/**
 * 开发测试工具的接线：把 DevToolsPanel 的各项测试操作接到游戏状态上。
 * 只在 npm run dev 下由 App 渲染，生产构建中整段移除；提示文字只给开发者看，不做多语言。
 */
export const DevTools: React.FC = () => {
  const { game, derived, overlays, cloud, seasonMine, simpleMode, setSimpleMode, showToast, actions, dev } = useGameApp();
  const { isRegistered, gender, playerName, coins, gameYear, gameMonth, family, playerTraits, reputation, giftInventory, antibodies } =
    game.state;
  const { setCoins, setBirthRegisteredYear, setGameYear, setGameMonth, setFamily, setPlayerTraits, setAppearance, setAntibodies, setAuction, setGiftInventory, setReputation, setSimEvents, setHistoricalRecords, setMilitaryService, setSecretSocietyInvited } =
    game.setters;
  const { currentAge, playerOccupation, familyClass } = derived;
  const membersParams = { playerName, playerGender: gender, playerAge: currentAge, playerOccupation, gameYear, gameMonth };

  const setFamilyClassForTesting = (targetClassId: ClassId, slaveStatus: SlaveStatus, toastMsg: string) => {
    const cls = classById(targetClassId);
    setFamily((prev) => ({
      ...prev,
      origin: prev.origin
        ? { ...prev.origin, classId: cls.id, classLabel: cls.label }
        : {
            classId: cls.id,
            classLabel: cls.label,
            surname: '测试',
            isValentine: false,
            members: [],
          },
    }));
    saveSlaveStatus(slaveStatus);
    showToast(toastMsg);
  };

  const mutateRetainers = (updater: (prev: RetainerState) => RetainerState, toastMsg: string) => {
    const next = updater(loadRetainers());
    saveRetainers(next);
    showToast(toastMsg);
  };

  const mutateTax = (updater: (prev: TaxState) => TaxState, toastMsg: string) => {
    const next = updater(loadTaxState());
    saveTaxState(next);
    showToast(toastMsg);
  };

  const jumpToMonth = (targetYear: number, targetMonth: number, reason: string) => {
    const preservedAge = Math.max(8, currentAge);
    const nextRegYear = targetYear - (preservedAge - 8);
    setGameYear(targetYear);
    setGameMonth(targetMonth);
    setBirthRegisteredYear(nextRegYear);
    try {
      localStorage.setItem('amigo_game_year', String(targetYear));
      localStorage.setItem('amigo_game_month', String(targetMonth));
      localStorage.setItem('amigo_birth_registered_year', String(nextRegYear));
    } catch (err) {
      console.warn('[开发工具] 写入测试年月失败', err);
    }
    showToast(`🛠️ 已跳至 ${targetYear}.${targetMonth < 10 ? `0${targetMonth}` : targetMonth}（保持 ${preservedAge} 岁），${reason}`);
  };

  return (
    <DevToolsPanel
      coins={coins}
      setCoins={setCoins}
      isRegistered={isRegistered}
      age={currentAge}
      gameYear={gameYear}
      gameMonth={gameMonth}
      classId={familyClass.id}
      classLabelText={classLabel(familyClass.id)}
      cpiIndexValue={cpiIndex(gameYear, gameMonth)}
      onNotify={showToast}
      onSetSlaveOrigin={() =>
        setFamilyClassForTesting(
          'slave',
          { ...DEFAULT_SLAVE_STATUS, reason: 'birth', redemptionPrice: 15_000 },
          '🛠️ 已切换为奴隶出身（赎身基准价 15,000 ₽）',
        )
      }
      onSetDebtSlave={() =>
        setFamilyClassForTesting(
          'slave',
          { ...DEFAULT_SLAVE_STATUS, reason: 'debt', redemptionPrice: 25_000 },
          '🛠️ 已判为债奴（赎身基准价 25,000 ₽）',
        )
      }
      onFreeFromSlavery={() =>
        setFamilyClassForTesting('commoner', DEFAULT_SLAVE_STATUS, '🛠️ 已脱籍转为自由平民')
      }
      onSetDebtDefaultNear={() => {
        const cur = loadSlaveStatus();
        saveSlaveStatus({ ...cur, debtDefaultMonths: 11 });
        showToast('🛠️ 已设连续资不抵债 11 个月（无房无存款且欠税≥2,000 时下月抵债为奴）');
      }}
      onAddTaxArrears={(amount) =>
        mutateTax(
          (prev) => ({ ...prev, arrears: Math.max(0, prev.arrears + amount) }),
          `🛠️ 已注入欠税 +${amount.toLocaleString()} ${CURRENCY.symbol}`,
        )
      }
      onClearTaxArrears={() =>
        mutateTax((prev) => ({ ...prev, arrears: 0 }), '🛠️ 已清空全部欠税')
      }
      onJumpToYearEnd={() => jumpToMonth(gameYear, 12, '下月推进将结算 1 月年度帝国税单')}
      onAdjustRetainers={(patch) =>
        mutateRetainers(
          (prev) => ({
            ...prev,
            domesticSlaves: Math.max(0, prev.domesticSlaves + (patch.domesticSlaves ?? 0)),
            hiredServants: Math.max(0, prev.hiredServants + (patch.hiredServants ?? 0)),
            estateSlaves: Math.max(0, prev.estateSlaves + (patch.estateSlaves ?? 0)),
            privateTroops: Math.max(0, prev.privateTroops + (patch.privateTroops ?? 0)),
            swornGuards: Math.max(0, prev.swornGuards + (patch.swornGuards ?? 0)),
          }),
          '🛠️ 已更新私装与奴仆编制（重新打开管理页可见最新人数）',
        )
      }
      onClearRetainers={() => mutateRetainers(() => EMPTY_RETAINERS, '🛠️ 已清空全部奴仆、私兵与死士')}
      onGrantDegree={(major: MajorId) => {
        const prev = loadEducation();
        const schoolId = major === 'finance' ? 'moscow_commercial_inst' : 'moscow_imperial_univ';
        saveEducation({
          ...prev,
          level: 'higher',
          knowledge: Math.max(50, prev.knowledge),
          almaMaterId: schoolId,
          major,
          completedMajors: prev.completedMajors.includes(major) ? prev.completedMajors : [...prev.completedMajors, major],
          enrollment: null,
        });
        showToast(`🛠️ 已设为高等学府（${major === 'finance' ? '金融学' : '医学'}）毕业，学识 ≥ 50`);
      }}
      onAddKnowledge={(delta: number) => {
        const prev = loadEducation();
        const nextK = Math.min(100, prev.knowledge + delta);
        saveEducation({ ...prev, knowledge: nextK });
        showToast(`🛠️ 当前学识已调整至 ${nextK}`);
      }}
      onGrantTradingHouse={() => {
        const res = foundCompany(loadCompanies(), 'trading_house', gameYear, gameMonth, derived.familyOrigin.surname);
        saveCompanies(res.companies);
        showToast(`🛠️ 已赠予 1 家「${res.created.name}」`);
      }}
      onGrantManorFarm={() => {
        const cur = loadFarms();
        if (cur.length >= 2) {
          showToast('🛠️ 农场已达上限（2 处），请先清空农场再测试');
          return;
        }
        let next = buyFarm(cur, 'manor_farm', gameYear, gameMonth, derived.familyOrigin.surname).farms;
        const newest = next[next.length - 1];
        next = buildFacility(next, newest.uid, 'irrigation', gameYear, gameMonth).farms;
        next = buildFacility(next, newest.uid, 'granary', gameYear, gameMonth).farms;
        next = buildFacility(next, newest.uid, 'wineryDryer', gameYear, gameMonth).farms;
        saveFarms(next);
        showToast(`🛠️ 已赠予「${newest.name}」（配灌溉渠、粮仓与酒窖）`);
      }}
      onTriggerFarmEvent={(eventId) => {
        const defId = eventId === 'locust' ? FARM_LOCUST_EVENT_ID : FARM_REQUISITION_EVENT_ID;
        setSimEvents((prev) => [
          ...prev.filter((e) => e.defId !== defId),
          { uid: `dev_${defId}_${gameYear}_${gameMonth}`, defId, year: gameYear, month: gameMonth },
        ]);
        showToast(eventId === 'locust' ? '🛠️ 已注入「蝗群过境」推演卡' : '🛠️ 已注入「战时军粮统购」推演卡');
      }}
      onJumpToSpringSowing={() => jumpToMonth(gameYear, 4, '进入 4 月春播旺季（可播春小麦、棉花、苜蓿与甜菜）')}
      onClearFarms={() => {
        saveFarms([]);
        saveFarmMeta(EMPTY_FARM_META);
        showToast('🛠️ 已清空全部家族农场与土改档案');
      }}
      onGrantGold={(grams) => {
        const next = saveGoldHoldings(grantGoldForTesting(loadGoldHoldings(), grams, gameYear, gameMonth));
        showToast(`🛠️ 已注入实物黄金 +${grams.toLocaleString()}g（当前共 ${next.grams.toLocaleString()}g）`);
      }}
      onClearGold={() => {
        saveGoldHoldings(EMPTY_GOLD_HOLDINGS);
        showToast('🛠️ 已清空家族金库实物黄金持仓');
      }}
      onClearStage2State={() => {
        saveEducation(EMPTY_EDUCATION_STATE);
        saveCompanies([]);
        saveOrg(EMPTY_ORG_STATE);
        showToast('🛠️ 已清空学历、名下企业与社团政党状态');
      }}
      onSetClassForTesting={(targetClassId) =>
        setFamilyClassForTesting(
          targetClassId,
          targetClassId === 'slave' ? { ...DEFAULT_SLAVE_STATUS, redemptionPrice: 15_000 } : DEFAULT_SLAVE_STATUS,
          `🛠️ 家族阶层已设为「${classLabel(targetClassId)}」`,
        )
      }
      fastForwardRemaining={dev.fastForwardRemaining}
      onFastForward={(months) => dev.setFastForwardRemaining(months)}
      onStopFastForward={() => dev.setFastForwardRemaining(0)}
      onSetAge={(age) => {
        const regYear = gameYear - (age - 8);
        setBirthRegisteredYear(regYear);
        try {
          localStorage.setItem('amigo_birth_registered_year', String(regYear));
        } catch (err) {
          console.warn('[开发工具] 保存出生登记年份失败', err);
        }
        showToast(`🛠️ 年龄已设为 ${age} 岁`);
      }}
      onAddChild={(twins) => {
        const birth = addChildForTesting(family, gameYear, gameMonth, twins, Math.random, playerTraits);
        if (twins) {
          unlockAchievement('twins');
        }
        setFamily(birth.state);
        showToast(`🛠️ 新增子嗣：${birth.children.map((c) => c.name).join('、')}`);
      }}
      onAddAdultChild={() => {
        const birth = addChildForTesting(family, gameYear - 30, gameMonth, false, Math.random, playerTraits);
        setFamily(birth.state);
        showToast(`🛠️ 新增 30 岁单身子女：${birth.children[0].name}`);
      }}
      onKinLayoff={() => {
        setFamily((prev) => layoffAllForTesting(prev));
        showToast('🛠️ 所有在职家人都失业了');
      }}
      achievementProgress={[
        activeAchievementsForSeason().filter((a) => readAchievements()[a.id]).length,
        activeAchievementsForSeason().length,
      ]}
      onUnlockAllAchievements={() => {
        const added = unlockAllForTesting();
        showToast(`🛠️ 已解锁本赛季全部 ${activeAchievementsForSeason().length} 项成就（新增 ${added} 项）`);
        actions.autoPlayCreditsIfComplete();
      }}
      simpleMode={simpleMode}
      onToggleSimpleMode={() => setSimpleMode((v) => !v)}
      antibodyText={antibodies.length ? antibodyNames(antibodies).join('、') : '暂无'}
      onRandomAppearance={() => {
        const g = gender === '男' || gender === '女' ? gender : null;
        setAppearance(randomAppearance(g));
        showToast('🛠️ 已随机外貌');
      }}
      onToggleBeauty={() => {
        const g = gender === '男' || gender === '女' ? gender : '女';
        const has = playerTraits.includes(BEAUTY_TRAIT);
        const result = applyBeauty(playerTraits, !has, randomAppearance(g), g);
        setPlayerTraits(result.traits);
        setAppearance(result.appearance);
        showToast(has ? '🛠️ 已去掉「倾国倾城」' : '🛠️ 已获得「倾国倾城」');
      }}
      onGrantAllAntibodies={() => {
        setAntibodies(DISEASES.filter((d) => d.infectious).map((d) => d.id));
        showToast('🛠️ 已获得全部传染病抗体');
      }}
      onClearAntibodies={() => {
        setAntibodies([]);
        showToast('🛠️ 已清空抗体');
      }}
      smartFastForward={dev.smartFastForward}
      onToggleSmartFastForward={() => dev.setSmartFastForward((v) => !v)}
      onOpenAuctionNow={() => {
        const next = generateAuction(
          gameYear,
          gameMonth,
          getHeirlooms(family).map((h) => h.id),
          isInvited(familyClass.id, reputation),
          Math.random,
          getConsignedHeirloomIds(family),
        );
        setAuction(next);
        overlays.open('auction');
      }}
      onFillAuctionHeirlooms={() => {
        const ownedIds = new Set(getHeirlooms(family).map((h) => h.id));
        const toAdd = HEIRLOOMS.filter((h) => h.auctionable && !ownedIds.has(h.id));
        if (toAdd.length === 0) {
          showToast('🛠️ 已集齐全部可拍卖传家宝，可立即开办拍卖会测试古玩拍品与委托出售');
          return;
        }
        const repAdded = toAdd.reduce((sum, h) => sum + heirloomReputationOf(h.id), 0);
        setFamily((prev) => {
          let nextFam = prev;
          for (const h of toAdd) {
            nextFam = addHeirloom(nextFam, {
              id: h.id,
              source: '拍卖会',
              year: gameYear,
              month: gameMonth,
              keeper: '当家人',
              repGranted: true,
            });
          }
          return nextFam;
        });
        setReputation((r) => clampReputation(r + repAdded));
        showToast(`🛠️ 已补齐 ${toAdd.length} 件可拍卖传家宝（声望 +${repAdded}）`);
      }}
      onGrantScriptureHeirlooms={() => {
        const ownedIds = new Set(getHeirlooms(family).map((h) => h.id));
        const toAdd = SCRIPTURE_HEIRLOOM_GRANTS.filter((entry) => !ownedIds.has(entry.id));
        if (toAdd.length === 0) {
          showToast('🛠️ 已拥有全部 4 部典籍传家宝，可在家族传家宝页点击查看由来与剧情预告');
          return;
        }
        const repAdded = toAdd.reduce((sum, entry) => sum + heirloomReputationOf(entry.id), 0);
        setFamily((prev) => {
          let nextFam = prev;
          for (const entry of toAdd) {
            nextFam = addHeirloom(nextFam, {
              id: entry.id,
              source: heirloomSourceForEvent(entry.eventId),
              year: gameYear,
              month: gameMonth,
              keeper: '当家人',
              repGranted: true,
            });
          }
          return nextFam;
        });
        setReputation((r) => clampReputation(r + repAdded));
        showToast(`🛠️ 已获得 ${toAdd.length} 部典籍传家宝（声望 +${repAdded}）`);
      }}
      onJumpBeforeHistoricalEvent={(eventId) => {
        const ev = HISTORICAL_EVENTS.find((item) => item.id === eventId);
        if (!ev) {
          return;
        }
        const prevMonth = ev.month === 1 ? 12 : ev.month - 1;
        const prevYear = ev.month === 1 ? ev.year - 1 : ev.year;
        const preservedAge = Math.max(8, currentAge);
        const nextRegYear = prevYear - (preservedAge - 8);
        setGameYear(prevYear);
        setGameMonth(prevMonth);
        setBirthRegisteredYear(nextRegYear);
        setHistoricalRecords((prev) => prev.filter((r) => r.eventId !== ev.id));
        setSimEvents((prev) => prev.filter((e) => e.defId !== ev.id));
        try {
          localStorage.setItem('amigo_game_year', String(prevYear));
          localStorage.setItem('amigo_game_month', String(prevMonth));
          localStorage.setItem('amigo_birth_registered_year', String(nextRegYear));
        } catch (err) {
          console.warn('[开发工具] 写入大事件测试年月失败', err);
        }
        showToast(`🛠️ 已跳至 ${prevYear}.${prevMonth < 10 ? `0${prevMonth}` : prevMonth}（保持 ${preservedAge} 岁），推进下个月即触发「${ev.title}」`);
      }}
      onResetHistoricalState={() => {
        setHistoricalRecords([]);
        setMilitaryService(null);
        saveMilitaryService(null);
        setSecretSocietyInvited(false);
        setSimEvents((prev) => prev.filter((e) => !isHistoricalEventId(e.defId)));
        showToast('🛠️ 已清空历史大事件档案、服役状态与秘密结社资格');
      }}
      onSetupRoyalPrinceWithTroops={() => {
        setFamilyClassForTesting('royal', DEFAULT_SLAVE_STATUS, '🛠️ 已设为皇族并配置 15 名私兵，可测试五幕革命剧本');
        const cur = loadRetainers();
        saveRetainers({ ...cur, privateTroops: Math.max(15, cur.privateTroops) });
      }}
      onTriggerRoyalRevAct={(act) => {
        const defId =
          act === 1
            ? ROYAL_REV_AWAKENING_ID
            : act === 3
              ? ROYAL_REV_CLAN_PURGE_ID
              : ROYAL_REV_GARRISON_MUTINY_ID;
        setSimEvents((prev) => [
          ...prev.filter((e) => e.defId !== defId),
          { uid: `dev_${defId}_${gameYear}_${gameMonth}`, defId, year: gameYear, month: gameMonth },
        ]);
        showToast(`🛠️ 已注入皇子革命剧本第 ${act} 幕推演卡`);
      }}
      onResetRoyalRevState={() => {
        saveRoyalRevolution(EMPTY_ROYAL_REV_STATE);
        setFamily((prev) => {
          const next = { ...prev };
          delete next.renouncedTitle;
          return next;
        });
        showToast('🛠️ 已重置皇子革命剧本进度与弃爵记录');
      }}
      giftTotal={giftCount(giftInventory)}
      giftsGiven={readGiftsGiven()}
      onAddGifts={(ids) => {
        setGiftInventory((prev) => addGifts(prev, ids));
        showToast(`🛠️ 已添加 ${ids.length} 件礼物`);
      }}
      onClearGifts={() => {
        setGiftInventory({});
        showToast('🛠️ 已清空礼物背包');
      }}
      onAddGiftsGiven={(n) => {
        const total = recordGiftsGiven(n);
        showToast(`🛠️ 累计赠礼次数：${total}`);
      }}
      allowancePreview={(() => {
        if (!isRegistered) {
          return '未登记';
        }
        const a = familyAllowance(family, membersParams, currentAge, familyClass.id);
        const detail = a.parts.map((p) => `${p.relation} ${p.reason ?? `+${p.amount.toLocaleString()}`}`).join('；');
        return `${a.total.toLocaleString()} ${CURRENCY.symbol}${detail ? `（${detail}）` : '（父母都已故）'}`;
      })()}
      onSetParentAffinity={(value) => {
        const parents = buildFamilyMembers(family, membersParams).filter(
          (m) => m.kin === 'parent' && !m.isPlayer && m.status !== '已故',
        );
        if (parents.length === 0) {
          showToast('🛠️ 父母都已故');
          return;
        }
        setFamily((prev) => ({
          ...prev,
          affinity: { ...prev.affinity, ...Object.fromEntries(parents.map((m) => [m.id, value])) },
        }));
        showToast(`🛠️ 已把 ${parents.length} 位父母的好感设为 ${value}%`);
      }}
      onSetLimitedPity={() => {
        saveStored(GACHA_PITY_KEY, { sinceRare: 0, sinceLimited: PITY_LIMITED - 1 });
        overlays.close('shop');
        showToast(`🛠️ 限定保底计数已设为 ${PITY_LIMITED - 1}，打开商城后下一抽必出限定`);
      }}
      onClearAchievements={() => {
        clearAchievementsForTesting();
        actions.setShowCredits(false);
        showToast('🛠️ 已清空全部成就');
      }}
      onTestSeasonSubmit={
        cloud.enabled
          ? (score, completedMs) =>
              submitSeasonScore({
                season: currentSeason().id,
                score,
                completedMs,
                lazy: seasonMine.lazy,
                cheat: seasonMine.cheat,
              })
          : undefined
      }
    />
  );
};
