import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, GraduationCap, Plane } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '../data/seasons';
import {
  AUDITOR_REQUIRED_SESSIONS,
  EducationStage,
  EducationState,
  MajorId,
  SCHOOLS,
  SchoolDef,
  UNPAID_DROP_MONTHS,
  canEnrollSchool,
  dropEnrollment,
  educationLevelLabel,
  enrollSchool,
  hasIssuedPassport,
  loadEducation,
  majorLabel,
  parentsCoverTuition,
  saveEducation,
  schoolById,
  schoolText,
  tuitionForSchool,
} from '../lib/education';
import { readCurrentJobId } from '../lib/jobs';
import { type ClassId, readChildJob } from '../lib/lineage';
import { SOCIETY_HIGHER_TUITION_DISCOUNT, loadOrg } from '../lib/org';
import { isInPrison } from '../lib/prison';
import { CurrencyIcon } from './CurrencyIcon';

/** 教育学府弹窗属性 */
export interface EducationModalProps {
  onClose: () => void;
  coins: number;
  isRegistered: boolean;
  age: number;
  classId: ClassId;
  reputation: number;
  gameYear: number;
  gameMonth: number;
  inMilitaryService: boolean;
  hasLivingParent: boolean;
  onOpenVisa: () => void;
}

const STAGES: readonly EducationStage[] = ['primary', 'secondary', 'higher'];

/** 教育学府弹窗：管理学堂、中学与高等学府入学、专业选择、学费折扣与童工旁听进度 */
export const EducationModal: React.FC<EducationModalProps> = ({
  onClose,
  coins,
  isRegistered,
  age,
  classId,
  reputation,
  gameYear,
  gameMonth,
  inMilitaryService,
  hasLivingParent,
  onOpenVisa,
}) => {
  const { t } = useTranslation('education');
  const [edu, setEdu] = useState<EducationState>(loadEducation);
  const [stageTab, setStageTab] = useState<EducationStage>(() => {
    const cur = loadEducation();
    if (cur.level === 'secondary' || cur.level === 'higher') {
      return 'higher';
    }
    if (cur.level === 'primary') {
      return 'secondary';
    }
    return 'primary';
  });
  const [selectedMajors, setSelectedMajors] = useState<Record<string, MajorId>>({});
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
  const inSociety = loadOrg().orgId === 'society';
  const societyDiscount = inSociety ? SOCIETY_HIGHER_TUITION_DISCOUNT : 0;
  const passportReady = hasIssuedPassport();
  const inPrison = isInPrison();
  const hasFormalJob = readCurrentJobId() !== null;
  const hasChildJob = readChildJob() !== null;

  const enrollCtx = {
    isRegistered,
    age,
    classId,
    reputation,
    year: gameYear,
    month: gameMonth,
    coins,
    inPrison,
    inMilitaryService,
    hasPassport: passportReady,
    hasLivingParent,
    hasFormalJob,
    hasChildJob,
  };

  const chosenMajorFor = (school: SchoolDef): MajorId | undefined => {
    if (school.stage !== 'higher' || !school.majors || school.majors.length === 0) {
      return undefined;
    }
    return selectedMajors[school.id] ?? school.majors[0];
  };

  const reasonText = (check: Exclude<ReturnType<typeof canEnrollSchool>, { ok: true }>): string => {
    if (check.reason === 'need_reputation') {
      return t('reasons.need_reputation', { needed: check.needed ?? 20 });
    }
    if (check.reason === 'insufficient_cash') {
      return t('reasons.insufficient_cash', { amount: money(check.needed ?? 0) });
    }
    return t(`reasons.${check.reason}` as never) as string;
  };

  const handleEnroll = (school: SchoolDef) => {
    const major = chosenMajorFor(school);
    const check = canEnrollSchool(school, edu, enrollCtx, major, societyDiscount);
    if (!check.ok) {
      showToast(reasonText(check));
      return;
    }
    const next = enrollSchool(edu, school, major);
    setEdu(next);
    saveEducation(next);
    const st = schoolText(school);
    const majorPart = major ? t('majorParen', { major: majorLabel(major) }) : '';
    showToast(t('toast.enrolled', { school: st.name, major: majorPart }));
  };

  const handleDrop = () => {
    if (!edu.enrollment) {
      return;
    }
    const next = dropEnrollment(edu);
    setEdu(next);
    saveEducation(next);
    showToast(t('toast.dropped'));
  };

  const almaMater = schoolById(edu.almaMaterId);
  const activeSchool = edu.enrollment ? schoolById(edu.enrollment.schoolId) : undefined;
  const stageSchools = SCHOOLS.filter((s) => s.stage === stageTab);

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
          <div className="bg-[#283254] border-2 border-sky-400/80 px-4 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2">
            <GraduationCap size={18} className="text-sky-200 flex-shrink-0" />
            <span className="text-sky-100 text-sm font-black tracking-wider">{t('title')}</span>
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
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-black text-sky-300">
                  <BookOpen size={14} />
                  <span>{t('status.cardTitle')}</span>
                </div>
                <span className="text-xs font-mono font-black text-amber-300">
                  {t('status.knowledge')} {edu.knowledge} / 100
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#181a24] rounded-xl p-2 border border-black">
                  <div className="text-[10px] text-gray-400 font-bold">{t('status.level')}</div>
                  <div className="font-black text-white mt-0.5">{educationLevelLabel(edu.level)}</div>
                </div>
                <div className="bg-[#181a24] rounded-xl p-2 border border-black">
                  <div className="text-[10px] text-gray-400 font-bold">{t('status.almaMater')}</div>
                  <div className="font-black text-sky-200 mt-0.5 truncate">
                    {almaMater ? schoolText(almaMater).name : t('status.noneAlmaMater')}
                  </div>
                </div>
              </div>

              {edu.completedMajors.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-gray-400 font-bold">{t('status.completedMajors')}:</span>
                  {edu.completedMajors.map((m) => (
                    <span
                      key={m}
                      className="bg-sky-500/20 text-sky-200 border border-sky-400/50 px-2 py-0.5 rounded-lg font-black"
                    >
                      {majorLabel(m)}
                    </span>
                  ))}
                </div>
              )}

              {edu.enrollment && activeSchool && (
                <div className="bg-[#1b2236] border border-sky-500/50 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-sky-200 truncate">
                        {t('status.enrolledTitle', {
                          school: schoolText(activeSchool).name,
                          major: edu.enrollment.major ? t('majorParen', { major: majorLabel(edu.enrollment.major) }) : '',
                        })}
                      </div>
                      <div className="text-[10px] text-gray-300 font-bold mt-0.5">
                        {t('status.progress', {
                          done: edu.enrollment.monthsCompleted,
                          total: edu.enrollment.monthsRequired,
                        })}
                      </div>
                    </div>
                    <button
                      onClick={handleDrop}
                      className="bg-rose-900/70 hover:bg-rose-800 text-rose-100 text-[10px] font-black px-2.5 py-1.5 rounded-lg border border-black cursor-pointer shrink-0"
                    >
                      {t('status.dropBtn')}
                    </button>
                  </div>
                  <div className="w-full h-2 bg-black/60 rounded-full overflow-hidden border border-black">
                    <div
                      className="h-full bg-sky-400 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((edu.enrollment.monthsCompleted / edu.enrollment.monthsRequired) * 100))}%`,
                      }}
                    />
                  </div>
                  {edu.enrollment.unpaidMonths > 0 && (
                    <div className="text-[10px] text-rose-300 font-bold">
                      {t('status.unpaidWarn', { count: edu.enrollment.unpaidMonths, limit: UNPAID_DROP_MONTHS })}
                    </div>
                  )}
                </div>
              )}

              {edu.level === 'none' && !edu.enrollment && (hasChildJob || edu.auditorCount > 0) && (
                <div className="bg-[#2a2318] border border-amber-500/50 rounded-xl p-2.5 space-y-1">
                  <div className="text-[11px] font-black text-amber-300">
                    {t('status.auditorTitle', { done: edu.auditorCount, total: AUDITOR_REQUIRED_SESSIONS })}
                  </div>
                  <p className="text-[10px] text-amber-100/80 font-bold leading-relaxed">{t('status.auditorDesc')}</p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {STAGES.map((st) => (
                <button
                  key={st}
                  onClick={() => setStageTab(st)}
                  className={`py-2 rounded-xl border-2 border-black text-xs font-black cursor-pointer ${
                    stageTab === st ? 'bg-sky-400 text-black shadow-[0_2px_0_#000]' : 'bg-[#2d2f3d] text-gray-300'
                  }`}
                >
                  {t(`tabs.${st}` as never) as string}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              {stageSchools.map((school) => {
                const st = schoolText(school);
                const selectedMajor = chosenMajorFor(school);
                const parentPaid = parentsCoverTuition(school, age, classId, hasLivingParent);
                const monthlyFee = tuitionForSchool(
                  school,
                  gameYear,
                  gameMonth,
                  school.stage === 'higher' ? societyDiscount : 0,
                );
                const check = canEnrollSchool(school, edu, enrollCtx, selectedMajor, societyDiscount);
                const isStudyingHere = edu.enrollment?.schoolId === school.id;

                return (
                  <div key={school.id} className={card}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-white">{st.name}</span>
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-black/50 border border-white/15 text-amber-300">
                            {t('schoolCard.tier', { tier: school.tier })}
                          </span>
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${
                              school.abroad
                                ? 'bg-indigo-950/80 text-indigo-200 border-indigo-500/50'
                                : 'bg-emerald-950/80 text-emerald-200 border-emerald-500/50'
                            }`}
                          >
                            {school.abroad ? t('schoolCard.abroad') : t('schoolCard.local')}
                          </span>
                        </div>
                        <div className="text-[10px] text-gray-400 font-bold mt-0.5">{st.location}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-mono font-black text-amber-300">
                          {parentPaid ? t('schoolCard.parentPaid') : t('schoolCard.tuitionMonthly', { amount: money(monthlyFee) })}
                        </div>
                        <div className="text-[10px] text-gray-400 font-bold">
                          {t('schoolCard.duration', {
                            years: Math.round(school.durationMonths / 12),
                            months: school.durationMonths,
                          })}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-gray-300 font-bold leading-relaxed">{st.desc}</p>

                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      {school.stage === 'higher' && inSociety && (
                        <span className="bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded">
                          {t('schoolCard.societyDiscount')}
                        </span>
                      )}
                      {school.graduateHealthBonus && (
                        <span className="bg-rose-950/70 text-rose-200 border border-rose-500/40 px-1.5 py-0.5 rounded">
                          {t('schoolCard.healthBonus', { bonus: school.graduateHealthBonus })}
                        </span>
                      )}
                      {gameYear < school.minYear && (
                        <span className="bg-slate-800 text-slate-300 border border-slate-600 px-1.5 py-0.5 rounded">
                          {t('schoolCard.notFounded', { year: school.minYear })}
                        </span>
                      )}
                    </div>

                    {school.stage === 'higher' && school.majors && (
                      <div className="space-y-1.5 pt-1 border-t border-white/10">
                        <div className="text-[10px] text-gray-400 font-bold">{t('schoolCard.chooseMajor')}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {school.majors.map((m) => {
                            const active = selectedMajor === m;
                            const done = edu.completedMajors.includes(m);
                            return (
                              <button
                                key={m}
                                onClick={() => setSelectedMajors((prev) => ({ ...prev, [school.id]: m }))}
                                className={`text-[10px] font-black px-2 py-1 rounded-lg border cursor-pointer ${
                                  active
                                    ? 'bg-sky-400 text-black border-black'
                                    : done
                                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                                      : 'bg-[#181a24] text-gray-300 border-black'
                                }`}
                              >
                                {majorLabel(m)}
                              </button>
                            );
                          })}
                        </div>
                        {selectedMajor && (
                          <div className="text-[10px] text-sky-300 font-bold">
                            {t(`majorPerks.${selectedMajor}` as never) as string}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                      <div className="text-[10px] font-bold text-rose-300 min-w-0">
                        {isStudyingHere ? (
                          <span className="text-sky-300">{t('schoolCard.enrolledBadge')}</span>
                        ) : !check.ok ? (
                          reasonText(check)
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!check.ok && check.reason === 'need_passport' && (
                          <button
                            onClick={onOpenVisa}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black px-2.5 py-1.5 rounded-xl border-2 border-black flex items-center gap-1 cursor-pointer"
                          >
                            <Plane size={11} />
                            <span>{t('schoolCard.openVisa')}</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleEnroll(school)}
                          disabled={!check.ok}
                          className={btn}
                        >
                          {isStudyingHere ? t('schoolCard.enrolledBadge') : t('schoolCard.enrollBtn')}
                        </button>
                      </div>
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
