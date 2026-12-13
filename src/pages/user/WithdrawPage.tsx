import React from 'react';
import { WithdrawPanel } from '../../components/WithdrawPanel';

export const WithdrawPage: React.FC = () => {
  return <WithdrawPanel defaultTab="request" showLedgerTab={false} />;
};
