import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { Wallet, CheckCircle, Loader2 } from 'lucide-react';

export default function FundBudget() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isConnected, connect, isConnecting, balance } = useWallet();
  const { getQuest, pendingFundingQuestId, fundQuest, getFundingTotal } = useQuestArena();
  const [isFunding, setIsFunding] = useState(false);
  const questId = searchParams.get('questId') ?? pendingFundingQuestId;
  const quest = questId ? getQuest(questId) : undefined;
  const funded = quest?.status === 'active' || quest?.status === 'scheduled' || quest?.status === 'pending_approval';

  const handleFund = async () => {
    if (!quest) {
      return;
    }

    setIsFunding(true);
    try {
      await fundQuest(quest.id);
      navigate('/client');
    } finally {
      setIsFunding(false);
    }
  };

  return (
    <CampLayout title="Fund Quest Budget">
      <div className="max-w-lg mx-auto">
        <div className="wood-card p-6 md:p-8 space-y-6">
          {!quest ? (
            <div className="paper-card p-6 text-center">
              <p className="text-sm text-muted-foreground font-body">No draft quest is waiting for funding.</p>
            </div>
          ) : (
            <>
          <div className="paper-card p-4 space-y-2">
            <div className="flex justify-between text-sm font-body">
              <span className="text-muted-foreground">Quest Budget</span>
              <span className="font-heading font-bold text-foreground">{quest.totalBudget.toLocaleString()} {quest.rewardTokenSymbol}</span>
            </div>
            <div className="flex justify-between text-sm font-body">
              <span className="text-muted-foreground">Platform Fee (2%)</span>
              <span className="font-heading font-bold text-foreground">{quest.platformFeeAmount.toLocaleString()} {quest.rewardTokenSymbol}</span>
            </div>
            <div className="border-t border-border pt-2 flex justify-between text-sm font-body">
              <span className="font-heading font-semibold text-foreground">Total</span>
              <span className="font-heading font-bold text-terracotta">{getFundingTotal(quest).toLocaleString()} {quest.rewardTokenSymbol}</span>
            </div>
          </div>

          {!isConnected ? (
            <button onClick={connect} disabled={isConnecting} className="btn-camp w-full">
              <Wallet className="w-4 h-4 mr-2" />
              {isConnecting ? 'Connecting Wallet...' : 'Connect Wallet to Fund'}
            </button>
          ) : funded ? (
            <div className="text-center space-y-4">
              <CheckCircle className="w-16 h-16 text-sage mx-auto" />
              <p className="font-heading text-xl font-bold text-foreground">Quest Funded!</p>
              <p className="text-sm text-muted-foreground font-body">
                {quest.status === 'pending_approval'
                  ? 'Your quest is awaiting approval and will appear on your dashboard.'
                  : 'Your quest is funded and listed on your dashboard.'}
              </p>
              <button onClick={() => navigate('/client')} className="btn-camp">
                Back to Dashboard
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground font-body">
                Wallet Balance: <span className="font-heading font-semibold text-foreground">{balance}</span>
              </p>
              <button onClick={handleFund} disabled={isFunding} className="btn-terracotta w-full">
                {isFunding ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Processing Transaction...</>
                ) : (
                  `Fund ${getFundingTotal(quest).toLocaleString()} ${quest.rewardTokenSymbol}`
                )}
              </button>
              {quest.status === 'draft' && (
                <button onClick={() => navigate(`/client/create?questId=${quest.id}`)} className="btn-camp w-full">
                  Edit Draft
                </button>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </CampLayout>
  );
}
