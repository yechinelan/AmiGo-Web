import { PoundSterling, RussianRuble, type LucideProps } from 'lucide-react';
import type { CurrencyDef } from '../data/currencies';
import { CURRENCY } from '../data/seasons';

/** 货币图标属性：可显式指定货币，缺省时沿用当前赛季默认货币 */
export interface CurrencyIconProps extends LucideProps {
  currency?: CurrencyDef;
}

/** 货币图标（第 75 题）：卢布显示卢布图标，诺镑显示英镑样式图标 */
export const CurrencyIcon = ({ currency = CURRENCY, ...props }: CurrencyIconProps) =>
  currency.icon === 'pound' ? <PoundSterling {...props} /> : <RussianRuble {...props} />;
