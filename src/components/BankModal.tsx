import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Landmark, Wallet, Building, TrendingUp, ChevronRight, AlertTriangle, Coins, ShieldCheck } from 'lucide-react';
import { addLifeLog } from '../lib/lifeLog';
import { BANK_LIST, BankAccounts, LOAN_INCOME_MULTIPLE, calculateLoanLimit, loadAccounts, saveAccounts as persistBankAccounts, currentRateEvent, loanRateFor, formatRate, bankText, rateEventText, bankTxText, isBankLiquidated } from '../lib/bank';
import { currencyForDate } from '../data/seasons';
import {
  GoldHoldings,
  goldBuyPricePerGram,
  goldCrisisPremium,
  goldMarketValue,
  goldSellPricePerGram,
  loadGoldHoldings,
} from '../lib/gold';
import { GoldVaultPanel } from './bank/GoldVaultPanel';
import { useTranslation } from 'react-i18next';

// 银行：各银行账户存取款、贷款与利率

type BankAccountData = BankAccounts[string];

export const BankModal = ({
  onClose,
  coins,
  setCoins,
  bankDeposit,
  setBankDeposit,
  bankLoan,
  setBankLoan,
  onOpenWealthChart,
  gameYear,
  gameMonth = 1,
  annualIncome = 0,
}: {
  onClose: () => void;
  coins: number;
  setCoins: React.Dispatch<React.SetStateAction<number>>;
  bankDeposit: number;
  setBankDeposit: React.Dispatch<React.SetStateAction<number>>;
  bankLoan: number;
  setBankLoan: React.Dispatch<React.SetStateAction<number>>;
  onOpenWealthChart?: () => void;
  /** 当前游戏年份：决定贷款利率是否受历史大事件影响 */
  gameYear: number;
  /** 当前游戏月份：配合年份判断 1920.02 后俄资银行停业清算 */
  gameMonth?: number;
  /** 用于信贷额度审核的当前稳定年收入（在职收入与租金） */
  annualIncome?: number;
}) => {
  const { t } = useTranslation('bank');
  const activeCurrency = currencyForDate(gameYear, gameMonth);
  const currencySymbol = activeCurrency.symbol;
  const [selectedBankId, setSelectedBankId] = useState<string | null>(null);
  const [showGoldVault, setShowGoldVault] = useState(false);
  const [goldHoldings, setGoldHoldings] = useState<GoldHoldings>(() => loadGoldHoldings());
  const [activeTab, setActiveTab] = useState<'deposit' | 'investment' | 'loan' | 'history'>('deposit');
  const [amountInput, setAmountInput] = useState('');
  const [loanAmountInput, setLoanAmountInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // 多银行账户数据（读取时会把已归档理财基金的申购本金退回存款）
  const [accounts, setAccounts] = useState<BankAccounts>(() => loadAccounts(bankDeposit, bankLoan));

  // 保存数据并同步总资产
  const saveAccounts = (updated: BankAccounts) => {
    setAccounts(updated);
    const totals = persistBankAccounts(updated);
    setBankDeposit(totals.deposit);
    setBankLoan(totals.loan);
  };

  // 打开时保存一次：保存退款结果并刷新汇总
  React.useEffect(() => {
    saveAccounts(accounts);
  }, []);

  const rateEvent = currentRateEvent(gameYear);
  const localizedRateEvent = rateEvent ? rateEventText(rateEvent) : null;

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2500);
  };

  // 开立新银行账户
  const handleOpenAccount = (bank: typeof BANK_LIST[0]) => {
    if (isBankLiquidated(bank.id, gameYear, gameMonth) || accounts[bank.id]?.closed) {
      showToast(t('toast.liquidated'));
      return;
    }
    if (coins < bank.openFee) {
      showToast(t('toast.openFeeShort', { fee: bank.openFee.toLocaleString(), symbol: currencySymbol }));
      return;
    }

    if (bank.openFee > 0) {
      setCoins(prev => prev - bank.openFee);
    }

    const randomCard = `${bank.id.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`;

    const updated = {
      ...accounts,
      [bank.id]: {
        opened: true,
        cardNo: randomCard,
        deposit: 0,
        loan: 0,
        transactions: [
          {
            id: Date.now().toString(),
            type: 'deposit' as const,
            title: `在 [${bank.shortName}] 开立银行账户`,
            amount: 0,
            time: '刚才',
            txKey: 'opened' as const,
            txParams: { bankId: bank.id },
            timeKey: 'justNow' as const,
          },
        ],
      },
    };

    saveAccounts(updated);
    const bText = bankText(bank);
    addLifeLog('财富', `在${bank.shortName}开户`, `卡号 ${randomCard}。`, undefined, {
      key: 'bankOpen',
      params: { bank: bank.shortName, bankId: bank.id, card: randomCard },
    });
    showToast(t('toast.opened', { bank: bText.shortName, card: randomCard }));
    setSelectedBankId(bank.id);
  };

  const currentBank = BANK_LIST.find(b => b.id === selectedBankId);
  const currentBankText = currentBank ? bankText(currentBank) : null;
  const currentAccount = selectedBankId ? accounts[selectedBankId] : null;
  const currentBankLiquidated = Boolean(
    selectedBankId && (isBankLiquidated(selectedBankId, gameYear, gameMonth) || currentAccount?.closed),
  );

  // 存款处理
  const handleDeposit = () => {
    if (!selectedBankId || !currentAccount) {
      return;
    }
    if (currentBankLiquidated) {
      showToast(t('toast.liquidated'));
      return;
    }
    const val = parseInt(amountInput, 10);
    if (isNaN(val) || val <= 0) {
      showToast(t('toast.depositInvalid'));
      return;
    }
    if (val > coins) {
      showToast(t('toast.cashShort'));
      return;
    }

    setCoins(prev => prev - val);
    const updated = {
      ...accounts,
      [selectedBankId]: {
        ...currentAccount,
        deposit: currentAccount.deposit + val,
        transactions: [
          {
            id: Date.now().toString(),
            type: 'deposit' as const,
            title: `存入 [${currentBank?.shortName}]`,
            amount: val,
            time: '刚才',
            txKey: 'deposit' as const,
            txParams: { bankId: selectedBankId },
            timeKey: 'justNow' as const,
          },
          ...(currentAccount.transactions || [])
        ],
      },
    };
    saveAccounts(updated);
    setAmountInput('');
    showToast(t('toast.deposited', { amount: val.toLocaleString(), symbol: currencySymbol }));
  };

  // 取款处理
  const handleWithdraw = () => {
    if (!selectedBankId || !currentAccount) {
      return;
    }
    if (currentBankLiquidated) {
      showToast(t('toast.liquidated'));
      return;
    }
    const val = parseInt(amountInput, 10);
    if (isNaN(val) || val <= 0) {
      showToast(t('toast.withdrawInvalid'));
      return;
    }
    if (val > currentAccount.deposit) {
      showToast(t('toast.depositShort'));
      return;
    }

    const updated = {
      ...accounts,
      [selectedBankId]: {
        ...currentAccount,
        deposit: currentAccount.deposit - val,
        transactions: [
          {
            id: Date.now().toString(),
            type: 'withdraw' as const,
            title: `从 [${currentBank?.shortName}] 支取现金`,
            amount: -val,
            time: '刚才',
            txKey: 'withdraw' as const,
            txParams: { bankId: selectedBankId },
            timeKey: 'justNow' as const,
          },
          ...(currentAccount.transactions || [])
        ],
      },
    };
    saveAccounts(updated);
    setCoins(prev => prev + val);
    setAmountInput('');
    showToast(t('toast.withdrawn', { amount: val.toLocaleString(), symbol: currencySymbol }));
  };

  const currentLoanLimit = currentBank ? calculateLoanLimit(currentBank, accounts, annualIncome) : null;

  // 申请贷款
  const handleApplyLoan = (loanAmount: number) => {
    if (!selectedBankId || !currentAccount || !currentBank || !currentLoanLimit) {
      return;
    }
    if (currentBankLiquidated) {
      showToast(t('toast.liquidated'));
      return;
    }
    if (!Number.isFinite(loanAmount) || loanAmount <= 0) {
      showToast(t('toast.loanInvalid'));
      return;
    }
    if (currentAccount.loan + loanAmount > currentBank.maxLoan) {
      showToast(t('toast.overLimit', { limit: currentBank.maxLoan.toLocaleString(), symbol: currencySymbol }));
      return;
    }
    if (currentLoanLimit.incomeCap <= 0) {
      showToast(t('toast.noIncomeForLoan'));
      return;
    }
    if (loanAmount > currentLoanLimit.incomeRemaining) {
      showToast(
        t('toast.overIncomeLimit', {
          multiple: LOAN_INCOME_MULTIPLE,
          cap: currentLoanLimit.incomeCap.toLocaleString(),
          remaining: currentLoanLimit.incomeRemaining.toLocaleString(),
          symbol: currencySymbol,
        }),
      );
      return;
    }

    const updated = {
      ...accounts,
      [selectedBankId]: {
        ...currentAccount,
        loan: currentAccount.loan + loanAmount,
        transactions: [
          {
            id: Date.now().toString(),
            type: 'loan' as const,
            title: `申请 [${currentBank.shortName}] 信贷放款`,
            amount: loanAmount,
            time: '刚才',
            txKey: 'loan' as const,
            txParams: { bankId: currentBank.id },
            timeKey: 'justNow' as const,
          },
          ...(currentAccount.transactions || [])
        ],
      },
    };
    saveAccounts(updated);
    setCoins(prev => prev + loanAmount);
    setLoanAmountInput('');
    if (loanAmount >= 100000) {
      addLifeLog('财富', `向${currentBank.shortName}贷款`, `借入 ${loanAmount.toLocaleString()} ${currencySymbol}。`, undefined, {
        key: 'bankLoan',
        params: { bank: currentBank.shortName, bankId: currentBank.id, amount: loanAmount.toLocaleString(), symbol: currencySymbol },
      });
    }
    showToast(t('toast.loaned', { amount: loanAmount.toLocaleString(), symbol: currencySymbol }));
  };

  // 归还贷款
  const handleRepayLoan = () => {
    if (!selectedBankId || !currentAccount || !currentBank) {
      return;
    }
    if (currentBankLiquidated) {
      showToast(t('toast.liquidated'));
      return;
    }
    const val = parseInt(amountInput, 10);
    if (isNaN(val) || val <= 0) {
      showToast(t('toast.repayInvalid'));
      return;
    }
    if (val > coins) {
      showToast(t('toast.repayNoCash'));
      return;
    }
    const repayVal = Math.min(val, currentAccount.loan);
    if (repayVal <= 0) {
      showToast(t('toast.noLoan'));
      return;
    }

    setCoins(prev => prev - repayVal);
    const updated = {
      ...accounts,
      [selectedBankId]: {
        ...currentAccount,
        loan: currentAccount.loan - repayVal,
        transactions: [
          {
            id: Date.now().toString(),
            type: 'repay' as const,
            title: `归还 [${currentBank.shortName}] 信贷欠款`,
            amount: -repayVal,
            time: '刚才',
            txKey: 'repay' as const,
            txParams: { bankId: currentBank.id },
            timeKey: 'justNow' as const,
          },
          ...(currentAccount.transactions || [])
        ],
      },
    };
    saveAccounts(updated);
    setAmountInput('');
    showToast(t('toast.repaid', { amount: repayVal.toLocaleString(), symbol: currencySymbol }));
  };

  // 计算多账户总资产与实物黄金估值
  const accountList = Object.values(accounts) as BankAccountData[];
  const totalDepositAll = accountList.reduce((acc, curr) => acc + (curr.opened ? curr.deposit : 0), 0);
  const totalLoanAll = accountList.reduce((acc, curr) => acc + (curr.opened ? curr.loan : 0), 0);
  const openedBankCount = accountList.filter(a => a.opened).length;
  const goldValueAll = goldMarketValue(goldHoldings, gameYear, gameMonth);
  const goldBuyUnit = goldBuyPricePerGram(gameYear, gameMonth);
  const goldSellUnit = goldSellPricePerGram(gameYear, gameMonth);
  const goldPremium = goldCrisisPremium(gameYear, gameMonth);

  return (
    <div className="absolute inset-0 bg-[#252632] flex flex-col z-50 animate-in slide-in-from-bottom-4 duration-200 overflow-hidden text-white">
      {toastMsg && (
        <div className="absolute top-22 left-1/2 -translate-x-1/2 z-50 bg-black/95 text-yellow-300 border-2 border-yellow-500 text-xs font-black px-4 py-2 rounded-xl shadow-[0_4px_0_#000] animate-in fade-in slide-in-from-top-2 duration-200 text-center max-w-[85%]">
          {toastMsg}
        </div>
      )}

      {/* 帝国银行业顶栏 (Imperial Bank Vault Header) */}
      <div className="relative w-full h-16 bg-[#181a24] border-b-2 border-black shadow-[0_4px_10px_rgba(0,0,0,0.5)] z-20 flex items-center justify-between px-4 flex-shrink-0">
        {/* 左侧返回/切换按钮 */}
        <button
          onClick={showGoldVault ? () => setShowGoldVault(false) : selectedBankId ? () => setSelectedBankId(null) : onClose}
          className="p-2 bg-[#2d2f3d] hover:bg-[#383b4e] border-2 border-black rounded-xl active:translate-y-0.5 shadow-[0_2px_0_#000] cursor-pointer text-white flex items-center justify-center transition-all z-10"
        >
          <ChevronLeft size={20} className="text-white drop-shadow" strokeWidth={3} />
        </button>

        {/* 中央银行金库牌匾 */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-12">
          <div className="bg-[#232635] border-2 border-amber-500/70 px-4 py-1.5 rounded-xl shadow-[0_3px_0_#000] flex items-center gap-2 max-w-[85%]">
            {showGoldVault ? (
              <Coins size={18} className="text-yellow-400 flex-shrink-0" />
            ) : (
              <Landmark size={18} className="text-amber-400 flex-shrink-0" />
            )}
            <span className="text-amber-300 text-xs sm:text-sm font-black tracking-wider truncate">
              {showGoldVault ? t('gold.title') : currentBankText ? currentBankText.shortName : t('title')}
            </span>
          </div>
        </div>

        {/* 右侧占位保持对称 */}
        <div className="w-9 z-10" />
      </div>

      {/* 主体区 */}
      <div className="flex-1 overflow-y-auto pb-6 pt-5 px-4 space-y-4">
        {showGoldVault ? (
          <GoldVaultPanel
            coins={coins}
            setCoins={setCoins}
            gameYear={gameYear}
            gameMonth={gameMonth}
            holdings={goldHoldings}
            onUpdateHoldings={setGoldHoldings}
            onToast={showToast}
            onBackToHall={() => setShowGoldVault(false)}
          />
        ) : !selectedBankId ? (
          <div className="space-y-4">
            {/* 总体资产卡片 */}
            <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] relative">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-xs text-yellow-400 font-bold flex items-center gap-1">
                    <Wallet size={14} /> {t('totalAssets')}
                  </div>
                  <div className="text-white font-black text-2xl mt-1 tracking-wider font-mono">
                    {(coins + totalDepositAll + goldValueAll).toLocaleString()} <span className="text-sm font-bold text-yellow-400">{currencySymbol}</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <span className="bg-yellow-400 text-black text-[10px] font-black px-2 py-0.5 rounded border border-black shadow-[0_1px_0_#000]">
                    {t('openedCount', { opened: openedBankCount, total: BANK_LIST.length })}
                  </span>
                  {onOpenWealthChart && (
                    <button
                      onClick={onOpenWealthChart}
                      className="bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/50 text-[10px] font-black px-2 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer transition-colors active:scale-95"
                    >
                      <span>{t('overview')}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-3 border-t border-gray-700/80 text-xs">
                <div className="bg-[#21232e] p-2 rounded-xl border border-black">
                  <span className="text-gray-400 text-[10px] block font-bold">{t('cash')}</span>
                  <span className="text-yellow-400 font-black font-mono text-xs">{coins.toLocaleString()} {currencySymbol}</span>
                </div>
                <div className="bg-[#21232e] p-2 rounded-xl border border-black">
                  <span className="text-gray-400 text-[10px] block font-bold">{t('depositTotal')}</span>
                  <span className="text-emerald-400 font-black font-mono text-xs">{totalDepositAll.toLocaleString()} {currencySymbol}</span>
                </div>
                <div className="bg-[#21232e] p-2 rounded-xl border border-black">
                  <span className="text-gray-400 text-[10px] block font-bold">{t('gold.summaryLabel')}</span>
                  <span className="text-amber-300 font-black font-mono text-xs">
                    {goldHoldings.grams.toLocaleString()}g · {goldValueAll.toLocaleString()} {currencySymbol}
                  </span>
                </div>
                <div className="bg-[#21232e] p-2 rounded-xl border border-black">
                  <span className="text-gray-400 text-[10px] block font-bold">{t('loanTotal')}</span>
                  <span className="text-red-400 font-black font-mono text-xs">{totalLoanAll.toLocaleString()} {currencySymbol}</span>
                </div>
              </div>
            </div>

            {/* 实物黄金储藏柜台入口卡 */}
            <div className="bg-gradient-to-r from-[#362e1e] to-[#28241d] border-2 border-amber-500/80 rounded-2xl p-4 shadow-[0_4px_0_#000] space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Coins size={16} className="text-yellow-400 shrink-0" />
                    <h3 className="text-amber-200 font-black text-sm">{t('gold.bannerTitle')}</h3>
                    {goldPremium > 1 && (
                      <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/60">
                        {t('gold.crisisPremiumBadge', { pct: Math.round((goldPremium - 1) * 100) })}
                      </span>
                    )}
                  </div>
                  <p className="text-amber-100/80 text-[11px] font-bold leading-relaxed flex items-center gap-1">
                    <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
                    <span>{t('gold.bannerDesc')}</span>
                  </p>
                </div>
                <button
                  onClick={() => setShowGoldVault(true)}
                  className="bg-amber-400 hover:bg-yellow-300 text-black font-black text-xs px-3.5 py-1.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer flex items-center gap-1 active:translate-y-0.5 shrink-0"
                >
                  <span>{t('gold.enterVault')}</span>
                  <ChevronRight size={14} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-amber-500/30 text-[11px] font-mono font-bold">
                <div className="text-amber-200/90">
                  {t('gold.bannerQuote', {
                    buy: goldBuyUnit.toLocaleString(),
                    sell: goldSellUnit.toLocaleString(),
                    symbol: currencySymbol,
                  })}
                </div>
                <div className="text-right text-yellow-300">
                  {t('gold.bannerHolding', {
                    grams: goldHoldings.grams.toLocaleString(),
                    value: goldValueAll.toLocaleString(),
                    symbol: currencySymbol,
                  })}
                </div>
              </div>
            </div>

            {rateEvent && localizedRateEvent && (
              <div className="bg-red-950/70 border-2 border-red-500/60 rounded-2xl p-3 text-xs shadow-[0_3px_0_#000]">
                <div className="text-red-300 font-black flex items-center gap-1.5">
                  <AlertTriangle size={14} /> {t('rateEvent', { title: localizedRateEvent.title, from: rateEvent.fromYear, to: rateEvent.toYear })}
                </div>
                <p className="text-red-200/80 font-bold mt-1 leading-relaxed">
                  {t('rateEventDesc', { desc: localizedRateEvent.desc, rate: formatRate(rateEvent.loanRateDelta) })}
                </p>
              </div>
            )}

            <div className="text-xs font-black text-yellow-400 flex items-center gap-1.5 px-1">
              <Building size={16} className="text-amber-400" /> {t('chooseBank')}
            </div>

            {/* 4 家银行列表 */}
            <div className="space-y-3">
              {BANK_LIST.map((bank) => {
                const acc = accounts[bank.id];
                const isOpened = acc && acc.opened;
                const isLiquidated = isBankLiquidated(bank.id, gameYear, gameMonth) || Boolean(acc?.closed);
                const bt = bankText(bank);

                return (
                  <div
                    key={bank.id}
                    className={`bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] relative overflow-hidden transition-all ${
                      isLiquidated ? 'opacity-75' : 'hover:bg-[#343747]'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-white font-black text-sm">{bt.name}</h3>
                        </div>
                        <p className="text-gray-300 text-[11px] leading-relaxed max-w-[90%]">
                          {isLiquidated ? t('liquidatedDesc') : bt.desc}
                        </p>
                      </div>

                      <span
                        className={`text-[9px] font-black px-2 py-0.5 rounded border border-black shrink-0 ${
                          isLiquidated ? 'bg-red-600 text-white' : 'bg-yellow-400 text-black'
                        }`}
                      >
                        {isLiquidated ? t('liquidatedBadge') : bt.badge}
                      </span>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-gray-700/80 flex items-center justify-between">
                      <div className="flex items-center gap-3 text-xs">
                        <span className={`font-black flex items-center gap-1 ${isLiquidated ? 'text-gray-400 line-through' : 'text-emerald-400'}`}>
                          <TrendingUp size={14} /> {bt.rate}
                        </span>
                        <span className={`font-black text-[11px] ${isLiquidated ? 'text-gray-500' : rateEvent ? 'text-red-400' : 'text-gray-400'}`}>
                          {t('loanRate', { rate: formatRate(loanRateFor(bank, gameYear)) })}
                        </span>
                        {isOpened && (
                          <span className="text-amber-300 font-mono text-[11px] font-bold">
                            {t('cardNo', { card: acc.cardNo })}
                          </span>
                        )}
                      </div>

                      {isOpened ? (
                        <button
                          onClick={() => {
                            setSelectedBankId(bank.id);
                            setActiveTab(isLiquidated ? 'history' : 'deposit');
                          }}
                          className={`font-black text-xs px-3.5 py-1.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer flex items-center gap-1 active:translate-y-0.5 ${
                            isLiquidated ? 'bg-gray-600 hover:bg-gray-500 text-white' : 'bg-amber-400 hover:bg-yellow-300 text-black'
                          }`}
                        >
                          <span>{isLiquidated ? t('viewHistory') : t('enter')}</span>
                          <ChevronRight size={14} />
                        </button>
                      ) : isLiquidated ? (
                        <button
                          disabled
                          className="bg-gray-700 text-gray-400 font-black text-xs px-3.5 py-1.5 rounded-xl border-2 border-black cursor-not-allowed"
                        >
                          {t('liquidatedClosed')}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleOpenAccount(bank)}
                          className="bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-3.5 py-1.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer active:translate-y-0.5"
                        >
                          {bank.openFee === 0 ? t('openFree') : t('openFee', { fee: (bank.openFee / 1000).toFixed(0), symbol: currencySymbol })}
                        </button>
                      )}
                    </div>

                    {isOpened && (
                      <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] bg-[#21232e] p-2 rounded-xl border border-black">
                        <div className="text-gray-300">
                          {t('depositBalance')}<span className="text-emerald-400 font-mono font-bold">{acc.deposit.toLocaleString()} {currencySymbol}</span>
                        </div>
                        <div className="text-gray-300">
                          {t('loanBalance')}<span className="text-red-400 font-mono font-bold">{acc.loan.toLocaleString()} {currencySymbol}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* 2. 具体银行操作面板 (当选中某家银行时) */
          <div className="space-y-4">
            {/* 选中银行专属卡片 */}
            <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] relative">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-xs text-yellow-400 font-black flex items-center gap-1">
                    <Building size={14} /> {currentBankText?.name}
                  </div>
                  <div className="text-white font-mono text-[11px] font-bold mt-0.5 text-gray-300">
                    {t('accountCard', { card: currentAccount?.cardNo })}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedBankId(null)}
                  className="bg-[#21232e] text-yellow-300 hover:text-white text-[10px] font-black px-2.5 py-1 rounded-lg border border-black cursor-pointer shadow-[0_1px_0_#000]"
                >
                  {t('switchBank')}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-gray-700/80 text-xs">
                <div className="bg-[#21232e] p-2 rounded-xl border border-black">
                  <span className="text-gray-300 text-[10px] block font-bold">{t('termDeposit')}</span>
                  <span className="text-emerald-400 font-black font-mono text-sm">
                    {currentAccount?.deposit.toLocaleString()} {currencySymbol}
                  </span>
                </div>
                <div className="bg-[#21232e] p-2 rounded-xl border border-black">
                  <span className="text-gray-300 text-[10px] block font-bold">{t('bankLoan')}</span>
                  <span className="text-red-400 font-black font-mono text-sm">
                    {currentAccount?.loan.toLocaleString()} {currencySymbol}
                  </span>
                </div>
              </div>
              {currentBankLiquidated && (
                <div className="mt-3 bg-red-950/70 border border-red-500/60 rounded-xl p-2.5 text-[11px] font-bold text-red-200 flex items-center gap-1.5">
                  <AlertTriangle size={14} className="text-red-400 shrink-0" />
                  <span>{t('liquidatedDesc')}</span>
                </div>
              )}
            </div>

            {/* 标签栏 */}
            <div className="grid grid-cols-3 bg-[#21232e] p-1 rounded-xl border-2 border-black gap-1 shadow-[0_2px_0_#000]">
              <button
                disabled={currentBankLiquidated}
                onClick={() => setActiveTab('deposit')}
                className={`py-2 text-[11px] font-black rounded-lg border transition-all truncate ${
                  currentBankLiquidated
                    ? 'text-gray-600 border-transparent cursor-not-allowed'
                    : activeTab === 'deposit'
                      ? 'bg-amber-400 text-black border-black shadow-[0_1px_0_#000] cursor-pointer'
                      : 'text-gray-400 border-transparent hover:text-white cursor-pointer'
                }`}
              >
                {t('tabs.deposit')}
              </button>
              <button
                disabled={currentBankLiquidated}
                onClick={() => setActiveTab('loan')}
                className={`py-2 text-[11px] font-black rounded-lg border transition-all truncate ${
                  currentBankLiquidated
                    ? 'text-gray-600 border-transparent cursor-not-allowed'
                    : activeTab === 'loan'
                      ? 'bg-amber-400 text-black border-black shadow-[0_1px_0_#000] cursor-pointer'
                      : 'text-gray-400 border-transparent hover:text-white cursor-pointer'
                }`}
              >
                {t('tabs.loan')}
              </button>
              <button
                onClick={() => setActiveTab('history')}
                className={`py-2 text-[11px] font-black rounded-lg border transition-all cursor-pointer truncate ${
                  activeTab === 'history'
                    ? 'bg-amber-400 text-black border-black shadow-[0_1px_0_#000]'
                    : 'text-gray-400 border-transparent hover:text-white'
                }`}
              >
                {t('tabs.history')}
              </button>
            </div>

            {/* 存款面板 */}
            {activeTab === 'deposit' && (
              <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] space-y-4">
                <div className="flex items-center justify-between border-b border-gray-700 pb-2">
                  <span className="text-white font-black text-xs flex items-center gap-1.5">
                    <Landmark size={16} className="text-yellow-400" /> {t('depositZone', { bank: currentBankText?.shortName })}
                  </span>
                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 rounded border border-emerald-600">
                    {currentBankText?.rate}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-gray-300 font-bold">
                    <span>{t('amount')}</span>
                    <span className="text-amber-300">{t('cashOnHand', { coins: coins.toLocaleString(), symbol: currencySymbol })}</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      placeholder={t('amountPlaceholder')}
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="flex-1 bg-[#1b1c25] text-white font-black text-sm px-3 py-2 rounded-xl border-2 border-black focus:border-yellow-400 focus:outline-none font-mono"
                    />
                    <button
                      onClick={() => setAmountInput(coins.toString())}
                      className="bg-gray-700 hover:bg-gray-600 text-yellow-300 font-black text-xs px-3 rounded-xl border-2 border-black cursor-pointer shadow-[0_2px_0_#000]"
                    >
                      {t('allCash')}
                    </button>
                  </div>

                  <div className="flex gap-2 pt-1">
                    {[10000, 50000, 100000, 500000].map((amt) => (
                      <button
                        key={amt}
                        onClick={() => setAmountInput(amt.toString())}
                        className="flex-1 bg-[#21232e] hover:bg-[#2e3142] text-gray-200 font-black text-[10px] py-1.5 rounded-lg border border-black cursor-pointer"
                      >
                        {t('plusWan', { n: amt / 10000 })}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    onClick={handleDeposit}
                    className="bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl border-2 border-black shadow-[0_3px_0_#000] active:translate-y-0.5 transition-all text-xs cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>{t('deposit')}</span>
                  </button>
                  <button
                    onClick={handleWithdraw}
                    className="bg-amber-400 hover:bg-amber-300 text-black font-black py-3 rounded-xl border-2 border-black shadow-[0_3px_0_#000] active:translate-y-0.5 transition-all text-xs cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>{t('withdraw')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 信贷借还 */}
            {activeTab === 'loan' && (
              <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-4 shadow-[0_4px_0_#000] space-y-4">
                <div className="bg-[#21232e] p-3 rounded-xl border border-black space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400 font-bold">{t('borrowed')}</span>
                    <span className="text-red-400 font-black font-mono">{currentAccount?.loan.toLocaleString()} {currencySymbol}</span>
                  </div>
                  {currentBank && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400 font-bold">{t('currentRate')}</span>
                      <span className={`font-black font-mono ${rateEvent ? 'text-red-400' : 'text-amber-300'}`}>
                        {formatRate(loanRateFor(currentBank, gameYear))}
                        {rateEvent && localizedRateEvent ? ` (${localizedRateEvent.title} +${formatRate(rateEvent.loanRateDelta)})` : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs text-gray-500">
                    <span className="font-bold">{t('interestRule')}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400 font-bold">{t('remainingLimit')}</span>
                    <span className="text-emerald-400 font-black font-mono">
                      {(currentLoanLimit?.available ?? 0).toLocaleString()} {currencySymbol}
                    </span>
                  </div>
                  {currentLoanLimit && (
                    <div className="flex justify-between text-[11px] text-gray-400">
                      <span className="font-bold">
                        {t('incomeCapLabel', { multiple: LOAN_INCOME_MULTIPLE, income: annualIncome.toLocaleString(), symbol: currencySymbol })}
                      </span>
                      <span className="text-amber-300 font-mono font-bold">
                        {currentLoanLimit.incomeRemaining.toLocaleString()} / {currentLoanLimit.incomeCap.toLocaleString()} {currencySymbol}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-gray-300 text-xs font-bold block">{t('quickLoan')}</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[10000, 50000, 200000, 500000].map((amt) => (
                      <button
                        key={amt}
                        onClick={() => handleApplyLoan(amt)}
                        className="bg-amber-400 hover:bg-amber-300 text-black font-black text-xs py-2 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer"
                      >
                        {t('loanAmount', { n: amt / 10000, symbol: currencySymbol })}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="text-gray-300 text-xs font-bold block">{t('customLoanLabel')}</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      placeholder={t('customLoanPlaceholder')}
                      value={loanAmountInput}
                      onChange={(e) => setLoanAmountInput(e.target.value)}
                      className="flex-1 bg-[#1b1c25] text-white font-black text-xs px-3 py-2 rounded-xl border-2 border-black focus:border-yellow-400 focus:outline-none font-mono"
                    />
                    <button
                      onClick={() => setLoanAmountInput(String(currentLoanLimit?.available ?? 0))}
                      className="bg-gray-700 hover:bg-gray-600 text-yellow-300 font-black text-xs px-2.5 rounded-xl border-2 border-black cursor-pointer shadow-[0_2px_0_#000]"
                    >
                      {t('maxLoanBtn')}
                    </button>
                    <button
                      onClick={() => handleApplyLoan(parseInt(loanAmountInput, 10))}
                      className="bg-amber-400 hover:bg-amber-300 text-black font-black text-xs px-3.5 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer"
                    >
                      {t('applyLoan')}
                    </button>
                  </div>
                </div>

                {currentAccount && currentAccount.loan > 0 && (
                  <div className="pt-2 border-t border-gray-700/80 space-y-2">
                    <label className="text-gray-300 text-xs font-bold block">{t('repayLabel')}</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        placeholder={t('repayPlaceholder')}
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        className="flex-1 bg-[#1b1c25] text-white font-black text-xs px-3 py-2 rounded-xl border-2 border-black focus:border-yellow-400 focus:outline-none font-mono"
                      />
                      <button
                        onClick={handleRepayLoan}
                        className="bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 rounded-xl border-2 border-black shadow-[0_2px_0_#000] cursor-pointer"
                      >
                        {t('repay')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 交易明细 */}
            {activeTab === 'history' && (
              <div className="bg-[#2d2f3d] border-2 border-black rounded-2xl p-3 shadow-[0_4px_0_#000] space-y-2">
                <div className="text-white font-black text-xs border-b border-gray-700 pb-2 flex items-center justify-between">
                  <span>{t('historyTitle', { bank: currentBankText?.shortName })}</span>
                  <span className="text-gray-400 text-[10px]">{t('historyCount', { count: currentAccount?.transactions?.length || 0 })}</span>
                </div>
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                  {currentAccount?.transactions?.map((tx) => {
                    const displayTx = currentBank ? bankTxText(tx, currentBank) : { title: tx.title, time: tx.time };
                    return (
                    <div key={tx.id} className="bg-[#21232e] border border-black rounded-xl p-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-white font-black text-xs">{displayTx.title}</div>
                        <div className="text-gray-400 text-[10px] font-mono mt-0.5">{displayTx.time}</div>
                      </div>
                      <div
                        className={`font-black font-mono text-xs ${
                          tx.amount > 0 ? 'text-emerald-400' : tx.amount < 0 ? 'text-red-400' : 'text-gray-400'
                        }`}
                      >
                        {tx.amount > 0 ? `+${tx.amount.toLocaleString()}` : tx.amount.toLocaleString()} {currencySymbol}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
