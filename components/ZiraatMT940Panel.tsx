import React from 'react';
import { BankMT940Panel } from './BankMT940Panel';

interface BankPanelWrapperProps {
  onNavigateToKasa?: (accountId?: string) => void;
}

export const ZiraatMT940Panel: React.FC<BankPanelWrapperProps> = ({ onNavigateToKasa }) => (
  <BankMT940Panel bank="ziraat" onNavigateToKasa={onNavigateToKasa} />
);

export const VakifKatilimMT940Panel: React.FC<BankPanelWrapperProps> = ({ onNavigateToKasa }) => (
  <BankMT940Panel bank="vakifkatilim" onNavigateToKasa={onNavigateToKasa} />
);

export const EnparaMT940Panel: React.FC<BankPanelWrapperProps> = ({ onNavigateToKasa }) => (
  <BankMT940Panel bank="enpara" onNavigateToKasa={onNavigateToKasa} />
);
