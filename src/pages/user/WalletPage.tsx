import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { WithdrawPanel, type WalletPanelTab } from '../../components/WithdrawPanel';

const VALID_TABS: WalletPanelTab[] = ['request', 'deposit', 'history', 'ledger'];

export const WalletPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as WalletPanelTab | null;
  const defaultTab: WalletPanelTab =
    rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'request';

  return <WithdrawPanel defaultTab={defaultTab} showLedgerTab={true} />;
};
