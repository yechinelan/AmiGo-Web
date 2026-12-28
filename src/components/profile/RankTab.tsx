import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { SeasonRankPanel } from '../SeasonRankPanel';
import type { ProfileModalProps } from '../ProfileModal';
import { useTranslation } from 'react-i18next';

// 「排行榜」标签页：仅展示自建赛季排行（本赛季 / 以往赛季），B 站 Toy SDK 排行榜已下线

type SeasonRankTabProps = Pick<ProfileModalProps, 'seasonMine' | 'canRankSeason'>;

export const RankTab = ({ seasonMine, canRankSeason }: SeasonRankTabProps) => {
  const { t } = useTranslation('profile');
  const [mode, setMode] = useState<'current' | 'past'>('current');

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 bg-[#21232e] p-1 rounded-xl border-2 border-black gap-1 shadow-[0_2px_0_#000]">
        {([
          ['current', t('rank.currentSeason')],
          ['past', t('rank.pastSeasons')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setMode(id)}
            className={`py-2 px-2 text-xs font-black rounded-lg border transition-all cursor-pointer leading-tight flex items-center justify-center gap-1.5 ${
              mode === id
                ? 'bg-yellow-400 text-black border-black shadow-[0_1px_0_#000]'
                : 'text-gray-400 border-transparent hover:text-white'
            }`}
          >
            <Trophy size={13} className="shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <SeasonRankPanel key={mode} mode={mode} mine={seasonMine} canRank={!!canRankSeason} />
    </div>
  );
};
