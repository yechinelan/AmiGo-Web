import React from 'react';
import { useGameApp } from '../../contexts/GameAppContext';
import { useAuctionActions } from '../../hooks/useAuctionActions';
import { calculateAnnualLoanIncome } from '../../lib/bank';
import { getHeirlooms } from '../../lib/family';
import { loadOwnedProperties } from '../../lib/housing';
import { CHILD_LABOR_MAX_AGE, readChildJob } from '../../lib/lineage';
import { BASE_STIPEND, monthlySalary } from '../../lib/monthly';
import { isInPrison } from '../../lib/prison';
import { findFinanceBackground, loadMarket } from '../../lib/stockMarket';
import { salaryMultiplier } from '../../lib/traits';
import { loadEducation } from '../../lib/education';
import { chamberInsiderTip, isSecretSocietyMember, loadOrg } from '../../lib/org';
import { BankModal } from '../BankModal';
import { StockModal } from '../StockModal';
import { WealthChartModal } from '../WealthChartModal';
import { JobModal, JOB_POSITIONS, jobText, readCurrentJobId, readJobHistoryIds } from '../JobModal';
import { HousingModal } from '../HousingModal';
import { LicenseModal } from '../LicenseModal';
import { VisaModal } from '../VisaModal';
import { ImmigrationModal } from '../ImmigrationModal';
import { AuctionModal } from '../AuctionModal';
import { TaxModal } from '../TaxModal';
import { CostModal } from '../CostModal';
import { RetainersModal } from '../RetainersModal';
import { EducationModal } from '../EducationModal';
import { CompanyModal } from '../CompanyModal';
import { FarmModal } from '../FarmModal';
import { OrgModal } from '../OrgModal';

export type EconomyOverlayId =
  | 'bank'
  | 'stock'
  | 'wealthChart'
  | 'job'
  | 'housing'
  | 'license'
  | 'visa'
  | 'immigrate'
  | 'auction'
  | 'tax'
  | 'cost'
  | 'retainers'
  | 'education'
  | 'company'
  | 'farm'
  | 'org';

/**
 * 经济、资产、职业与出行相关全屏弹窗渲染器。
 */
export const EconomyOverlay: React.FC<{ id: EconomyOverlayId }> = ({ id }) => {
  const { game, derived, overlays, actions } = useGameApp();
  const {
    isRegistered,
    playerName,
    coins,
    health,
    gameYear,
    gameMonth,
    bankDeposit,
    bankLoan,
    auction,
    family,
    guardianship,
    militaryService,
    secretSocietyInvited,
    reputation,
    playerTraits,
  } = game.state;
  const { setCoins, setHealth, setBankDeposit, setBankLoan, setFamily, setSecretSocietyInvited } = game.setters;
  const { currentAge, familyClass, familyOrigin, familyMembersView } = derived;
  const { open, close, swap } = overlays;
  const auctionActions = useAuctionActions(game);

  const computeAnnualLoanIncome = (): number => {
    if (!isRegistered) {
      return 0;
    }
    const owned = loadOwnedProperties();
    const monthlyRentalIncome = owned
      .filter((p) => p.isRentedOut && p.rentPerMonth > 0)
      .reduce((sum, p) => sum + p.rentPerMonth, 0);
    if (isInPrison() || Boolean(militaryService)) {
      return calculateAnnualLoanIncome({ monthlySalary: 0, stipend: 0, monthlyRentalIncome });
    }
    const currentJobId = readCurrentJobId();
    const currentJob = currentJobId ? JOB_POSITIONS.find((j) => j.id === currentJobId) : null;
    const formalSalary = Math.round(monthlySalary(currentJob?.dailySalary, currentAge) * salaryMultiplier(playerTraits));
    if (formalSalary > 0) {
      return calculateAnnualLoanIncome({
        monthlySalary: formalSalary,
        stipend: BASE_STIPEND,
        monthlyRentalIncome,
      });
    }
    const childJob = currentAge <= CHILD_LABOR_MAX_AGE && familyClass.childLabor ? readChildJob() : null;
    if (childJob) {
      return calculateAnnualLoanIncome({
        monthlySalary: childJob.salary,
        stipend: BASE_STIPEND,
        monthlyRentalIncome,
      });
    }
    return calculateAnnualLoanIncome({ monthlySalary: 0, stipend: 0, monthlyRentalIncome });
  };

  switch (id) {
    case 'bank':
      return (
        <BankModal
          onClose={() => close('bank')}
          coins={coins}
          setCoins={setCoins}
          bankDeposit={bankDeposit}
          setBankDeposit={setBankDeposit}
          bankLoan={bankLoan}
          setBankLoan={setBankLoan}
          onOpenWealthChart={() => open('wealthChart')}
          gameYear={gameYear}
          gameMonth={gameMonth}
          annualIncome={computeAnnualLoanIncome()}
        />
      );
    case 'stock': {
      const orgState = loadOrg();
      const chamberTip =
        orgState.orgId === 'chamber'
          ? chamberInsiderTip(loadMarket().stocks, gameYear, gameMonth)
          : null;
      return (
        <StockModal
          onClose={() => close('stock')}
          coins={coins}
          setCoins={setCoins}
          chamberTip={chamberTip}
          financeBackground={findFinanceBackground(
            {
              jobIds: readJobHistoryIds(),
              playerName,
              familyMembers: familyMembersView.filter((m) => !m.isPlayer && m.status !== '已故'),
              education: loadEducation(),
            },
            (jobId) => {
              const job = JOB_POSITIONS.find((x) => x.id === jobId);
              return job ? jobText(job).title : undefined;
            },
          )}
        />
      );
    }
    case 'wealthChart':
      return (
        <WealthChartModal
          onClose={() => close('wealthChart')}
          coins={coins}
          bankDeposit={bankDeposit}
          bankLoan={bankLoan}
          gameYear={gameYear}
          gameMonth={gameMonth}
          onOpenBank={() => swap('wealthChart', 'bank')}
          onOpenStock={() => swap('wealthChart', 'stock')}
          onOpenHousing={() => swap('wealthChart', 'housing')}
        />
      );
    case 'job':
      return (
        <JobModal
          onClose={() => close('job')}
          coins={coins}
          setCoins={setCoins}
          age={currentAge}
          childLaborAllowed={isRegistered && familyClass.childLabor}
          inMilitaryService={Boolean(militaryService)}
          reputation={reputation}
          classId={familyClass.id}
          gameYear={gameYear}
          gameMonth={gameMonth}
        />
      );
    case 'housing':
      return (
        <HousingModal
          onClose={() => close('housing')}
          coins={coins}
          setCoins={setCoins}
          gameYear={gameYear}
          gameMonth={gameMonth}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          guardianship={guardianship}
          playerName={playerName}
          health={health}
          setHealth={setHealth}
          onOpenBirth={() => swap('housing', 'birth')}
        />
      );
    case 'license':
      return (
        <LicenseModal
          onClose={() => close('license')}
          coins={coins}
          setCoins={setCoins}
          changeReputation={actions.changeReputation}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          gameYear={gameYear}
          gameMonth={gameMonth}
          onOpenRetainers={() => swap('license', 'retainers')}
        />
      );
    case 'visa':
      return (
        <VisaModal
          onClose={() => close('visa')}
          coins={coins}
          setCoins={setCoins}
          gameYear={gameYear}
          gameMonth={gameMonth}
          isRegistered={isRegistered}
          classId={familyClass.id}
          playerName={playerName}
          health={health}
          setHealth={setHealth}
          onOpenBirth={() => swap('visa', 'birth')}
          onAdvanceMonth={actions.handleNextMonth}
        />
      );
    case 'immigrate':
      return (
        <ImmigrationModal
          onClose={() => close('immigrate')}
          coins={coins}
          setCoins={setCoins}
          gameYear={gameYear}
          gameMonth={gameMonth}
          isRegistered={isRegistered}
          classId={familyClass.id}
          playerName={playerName}
          health={health}
          setHealth={setHealth}
          onOpenBirth={() => swap('immigrate', 'birth')}
        />
      );
    case 'auction':
      if (!auction) {
        return null;
      }
      return (
        <AuctionModal
          auction={auction}
          coins={coins}
          ownedHeirlooms={getHeirlooms(family)}
          onClose={() => close('auction')}
          onBuyTicket={auctionActions.buyTicket}
          onAction={auctionActions.handleLotAction}
          onConsign={auctionActions.consignOwnedHeirloom}
        />
      );
    case 'tax':
      return (
        <TaxModal
          onClose={() => close('tax')}
          coins={coins}
          setCoins={setCoins}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          gameYear={gameYear}
          gameMonth={gameMonth}
        />
      );
    case 'cost':
      return (
        <CostModal
          onClose={() => close('cost')}
          coins={coins}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          gameYear={gameYear}
          gameMonth={gameMonth}
          family={family}
          familyMembers={familyMembersView}
          onOpenRetainers={() => swap('cost', 'retainers')}
        />
      );
    case 'retainers':
      return (
        <RetainersModal
          onClose={() => close('retainers')}
          coins={coins}
          setCoins={setCoins}
          health={health}
          setHealth={setHealth}
          changeReputation={actions.changeReputation}
          isRegistered={isRegistered}
          classId={familyClass.id}
          gameYear={gameYear}
          gameMonth={gameMonth}
          secretSocietyInvited={secretSocietyInvited || isSecretSocietyMember(loadOrg().orgId)}
          family={family}
          setFamily={setFamily}
        />
      );
    case 'education': {
      const hasLivingParent = familyMembersView.some((m) => m.kin === 'parent' && !m.isPlayer && m.status !== '已故');
      return (
        <EducationModal
          onClose={() => close('education')}
          coins={coins}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          reputation={reputation}
          gameYear={gameYear}
          gameMonth={gameMonth}
          inMilitaryService={Boolean(militaryService)}
          hasLivingParent={hasLivingParent}
          onOpenVisa={() => swap('education', 'visa')}
        />
      );
    }
    case 'company':
      return (
        <CompanyModal
          onClose={() => close('company')}
          coins={coins}
          setCoins={setCoins}
          changeReputation={actions.changeReputation}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          surname={familyOrigin.surname}
          gameYear={gameYear}
          gameMonth={gameMonth}
          inMilitaryService={Boolean(militaryService)}
          familyMembers={familyMembersView}
        />
      );
    case 'farm':
      return (
        <FarmModal
          onClose={() => close('farm')}
          coins={coins}
          setCoins={setCoins}
          isRegistered={isRegistered}
          age={currentAge}
          health={health}
          classId={familyClass.id}
          surname={familyOrigin.surname}
          gameYear={gameYear}
          gameMonth={gameMonth}
          inMilitaryService={Boolean(militaryService)}
          familyMembers={familyMembersView}
        />
      );
    case 'org':
      return (
        <OrgModal
          onClose={() => close('org')}
          coins={coins}
          setCoins={setCoins}
          changeReputation={actions.changeReputation}
          isRegistered={isRegistered}
          age={currentAge}
          classId={familyClass.id}
          reputation={reputation}
          gameYear={gameYear}
          gameMonth={gameMonth}
          secretSocietyInvited={secretSocietyInvited}
          family={family}
          setFamily={setFamily}
          onGrantSecretSociety={() => setSecretSocietyInvited(true)}
        />
      );
  }
};
