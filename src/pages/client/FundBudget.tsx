import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { appEnv } from '@/lib/env';
import { requestFundingIntent } from '@/lib/protocol/orchestrator';
import { Wallet, CheckCircle, Loader2 } from 'lucide-react';

export default function FundBudget() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { address, isConnected, connect, isConnecting, balance } = useWallet();
  const { getQuest, pendingFundingQuestId, fundQuest, getFundingTotal } = useQuestArena();
  const [isFunding, setIsFunding] = useState(false);
  const [fundingMode, setFundingMode] = useState<'arc' | 'crosschain'>('arc');
  const [sourceChainId, setSourceChainId] = useState('84532');
  const [routeStatus, setRouteStatus] = useState<string | null>(null);
  const [isRouting, setIsRouting] = useState(false);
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
      // Stay on this page - user sees the funded state
    } finally {
      setIsFunding(false);
    }
  };

  const handleRouteFunding = async () => {
    if (!quest || !isConnected || !address) {
      return;
    }

    setIsRouting(true);
    setRouteStatus(null);
    try {
      const intentId = `fund_${crypto.randomUUID()}`;
      await requestFundingIntent({
        intentId,
        targetId: quest.id,
        targetType: 'quest',
        requesterIdentityId: 0,
        requesterWallet: address as `0x${string}`,
        beneficiary: address as `0x${string}`,
        sourceChainId: Number(sourceChainId),
        destinationChainId: appEnv.arc.chainId,
        tokenIn: quest.rewardTokenAddress,
        tokenOut: quest.rewardTokenAddress,
        amountIn: quest.totalBudgetUnits,
        minAmountOut: quest.totalBudgetUnits,
      });
      setRouteStatus('Cross-chain funding route prepared in the orchestrator.');
    } catch (error) {
      setRouteStatus(error instanceof Error ? error.message : 'Failed to prepare funding route.');
    } finally {
      setIsRouting(false);
    }
  };

  return (
    <CampLayout title="Fund Quest Budget">
      <div className="max-w-lg mx-auto">
        <div className="wood-card p-4 sm:p-6 md:p-8 space-y-6">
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

          <div className="paper-card p-4 space-y-3">
            <p className="text-sm font-heading font-semibold text-foreground">Funding Route</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFundingMode('arc')}
                className={fundingMode === 'arc' ? 'btn-camp text-xs py-2' : 'btn-camp text-xs py-2 opacity-70'}
              >
                Fund on Arc
              </button>
              <button
                type="button"
                onClick={() => setFundingMode('crosschain')}
                className={fundingMode === 'crosschain' ? 'btn-terracotta text-xs py-2' : 'btn-camp text-xs py-2 opacity-70'}
              >
                Bridge to Arc
              </button>
            </div>
            {fundingMode === 'crosschain' && (
              <div className="space-y-2">
                <label className="block text-xs text-muted-foreground font-body">Source Chain</label>
                <select
                  value={sourceChainId}
                  onChange={(e) => setSourceChainId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border-2 border-border bg-cream font-body text-sm"
                >
                  <option value="84532">Base Sepolia</option>
                  <option value="11155111">Ethereum Sepolia</option>
                  <option value="421614">Arbitrum Sepolia</option>
                </select>
                <button onClick={handleRouteFunding} disabled={isRouting || !isConnected} className="btn-camp w-full text-sm">
                  {isRouting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Preparing Route...</> : 'Prepare Bridge Route'}
                </button>
                {routeStatus && (
                  <p className="text-xs text-muted-foreground font-body">{routeStatus}</p>
                )}
              </div>
            )}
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
                Your quest is funded and listed on your dashboard.
              </p>
              <button onClick={() => navigate('/client')} className="btn-camp">
                Back to Dashboard
              </button>
            </div>
          ) : fundingMode === 'crosschain' ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground font-body">
                Use the bridge route above to move funds onto Arc, then finalize funding from the orchestrator.
              </p>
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
