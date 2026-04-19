import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { Wallet, CheckCircle, Loader2 } from 'lucide-react';

export default function FundBudget() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { address, isConnected, connect, isConnecting, balance } = useWallet();
  const {
    getQuest,
    getCampaign,
    pendingFundingQuestId,
    pendingFundingCampaignId,
    fundQuest,
    fundCampaign,
    bridgeFundQuest,
    bridgeFundCampaign,
    getFundingTotal,
    getCampaignFundingTotal,
  } = useQuestArena();
  const [isFunding, setIsFunding] = useState(false);
  const [fundingMode, setFundingMode] = useState<'arc' | 'crosschain'>('arc');
  const [sourceChainId, setSourceChainId] = useState('84532');
  const [routeStatus, setRouteStatus] = useState<string | null>(null);
  const [isRouting, setIsRouting] = useState(false);
  const questId = searchParams.get('questId') ?? pendingFundingQuestId;
  const campaignId = searchParams.get('campaignId') ?? pendingFundingCampaignId;
  const quest = questId ? getQuest(questId) : undefined;
  const campaign = campaignId ? getCampaign(campaignId) : undefined;
  const target = quest ?? campaign;
  const questUsesCampaignBudget = Boolean(quest?.campaignId);
  const crossChainSupported = Boolean(target) && target.rewardTokenSymbol === 'USDC' && !questUsesCampaignBudget;
  const funded = quest?.status === 'active' || quest?.status === 'scheduled' || quest?.status === 'pending_approval';
  const campaignFunded = campaign?.status === 'active';
  const targetFunded = funded || campaignFunded;
  const isCampaignFunding = Boolean(campaign && !quest);
  const backPath =
    (isCampaignFunding && campaign?.spaceId)
      ? `/client/space/${campaign.spaceId}`
      : quest?.spaceId
        ? `/client/space/${quest.spaceId}`
        : '/client';
  const backLabel = quest?.spaceId || (isCampaignFunding && campaign?.spaceId) ? 'Back to space' : 'Back to dashboard';

  const handleFund = async () => {
    if (!target) {
      return;
    }

    setIsFunding(true);
    try {
      if (isCampaignFunding && campaign) {
        await fundCampaign(campaign.id);
      } else if (quest) {
        await fundQuest(quest.id);
      }
      // Stay on this page - user sees the funded state
    } finally {
      setIsFunding(false);
    }
  };

  const handleRouteFunding = async () => {
    if (!target || !isConnected || !address) {
      return;
    }
    if (questUsesCampaignBudget) {
      setRouteStatus('Campaign-linked quests inherit their budget from the campaign pool. No cross-chain quest funding route is needed.');
      return;
    }
    if (!crossChainSupported) {
      setRouteStatus('Direct cross-chain funding currently supports USDC-funded quests and campaigns only.');
      return;
    }

    setIsRouting(true);
    setRouteStatus(null);
    try {
      const onProgress = (message: string) => setRouteStatus(message);
      if (isCampaignFunding && campaign) {
        await bridgeFundCampaign(campaign.id, Number(sourceChainId), onProgress);
      } else if (quest) {
        await bridgeFundQuest(quest.id, Number(sourceChainId), onProgress);
      }
      setRouteStatus(`Cross-chain funding completed. ${isCampaignFunding ? 'Campaign' : 'Quest'} funded on Arc.`);
    } catch (error) {
      setRouteStatus(error instanceof Error ? error.message : 'Cross-chain funding failed.');
    } finally {
      setIsRouting(false);
    }
  };

  return (
    <CampLayout title="Fund Quest Budget">
      <div className="max-w-lg mx-auto">
        <div className="wood-card p-4 sm:p-6 md:p-8 space-y-6">
          {!target ? (
            <div className="paper-card p-6 text-center">
              <p className="text-sm text-muted-foreground font-body">No draft quest or campaign is waiting for funding.</p>
            </div>
          ) : (
            <>
          <div className="paper-card p-4 space-y-2">
            <div className="flex justify-between text-sm font-body">
              <span className="text-muted-foreground">
                {isCampaignFunding ? 'Campaign Budget' : questUsesCampaignBudget ? 'Campaign-backed Quest' : 'Quest Budget'}
              </span>
              <span className="font-heading font-bold text-foreground">
                {questUsesCampaignBudget ? 'Inherited' : `${target.totalBudget.toLocaleString()} ${target.rewardTokenSymbol}`}
              </span>
            </div>
            <div className="flex justify-between text-sm font-body">
              <span className="text-muted-foreground">Platform Fee (2%)</span>
              <span className="font-heading font-bold text-foreground">
                {(questUsesCampaignBudget
                  ? 0
                  : isCampaignFunding
                    ? Number((campaign.totalBudget * 0.02).toFixed(campaign.rewardTokenDecimals))
                    : quest.platformFeeAmount).toLocaleString()} {target.rewardTokenSymbol}
              </span>
            </div>
            <div className="border-t border-border pt-2 flex justify-between text-sm font-body">
              <span className="font-heading font-semibold text-foreground">Total</span>
              <span className="font-heading font-bold text-terracotta">
                {(isCampaignFunding ? getCampaignFundingTotal(campaign) : getFundingTotal(quest)).toLocaleString()} {target.rewardTokenSymbol}
              </span>
            </div>
            {questUsesCampaignBudget && campaign && (
              <p className="text-xs text-muted-foreground font-body">
                This quest draws rewards from campaign <span className="text-foreground">{campaign.name}</span>. This step only registers the quest against the campaign pool on Arc.
              </p>
            )}
          </div>

          {!targetFunded && (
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
                {!questUsesCampaignBudget && (
                  <button
                    type="button"
                    onClick={() => setFundingMode('crosschain')}
                    disabled={!crossChainSupported}
                    className={fundingMode === 'crosschain' ? 'btn-terracotta text-xs py-2 disabled:opacity-50' : 'btn-camp text-xs py-2 opacity-70 disabled:opacity-50'}
                  >
                    Bridge to Arc
                  </button>
                )}
              </div>
              {fundingMode === 'crosschain' && (
                <div className="space-y-2">
                  {isRouting && (
                    <div className="rounded-lg border-2 border-sage/40 bg-sage-light/40 px-3 py-3 space-y-1">
                      <p className="text-sm font-heading font-semibold text-foreground flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-sage flex-shrink-0" />
                        Bridge pending — waiting for confirmations
                      </p>
                      <p className="text-xs text-muted-foreground font-body">Chains can take a few minutes. Keep this tab open.</p>
                    </div>
                  )}
                  <label className="block text-xs text-muted-foreground font-body">Source Chain</label>
                  <select
                    value={sourceChainId}
                    onChange={(e) => setSourceChainId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border-2 border-border bg-cream font-body text-sm"
                    disabled={isRouting}
                  >
                    <option value="84532">Base Sepolia</option>
                    <option value="11155111">Ethereum Sepolia</option>
                    <option value="421614">Arbitrum Sepolia</option>
                  </select>
                  <button onClick={handleRouteFunding} disabled={isRouting || !isConnected} className="btn-camp w-full text-sm">
                    {isRouting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Bridging & Funding...</> : 'Bridge to Arc & Fund'}
                  </button>
                  {routeStatus && (
                    <p className="text-xs text-muted-foreground font-body">{routeStatus}</p>
                  )}
                  {!crossChainSupported && (
                    <p className="text-xs text-muted-foreground font-body">
                      Direct cross-chain funding currently supports USDC-funded quests and campaigns only. Other payout tokens still need escrow-side conversion.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {!isConnected ? (
            <button onClick={connect} disabled={isConnecting} className="btn-camp w-full">
              <Wallet className="w-4 h-4 mr-2" />
              {isConnecting ? 'Connecting Wallet...' : 'Connect Wallet to Fund'}
            </button>
          ) : targetFunded ? (
            <div className="text-center space-y-4">
              <CheckCircle className="w-16 h-16 text-sage mx-auto" />
              <p className="font-heading text-xl font-bold text-foreground">{isCampaignFunding ? 'Campaign Funded!' : 'Quest Funded!'}</p>
              <p className="text-sm text-muted-foreground font-body">
                {isCampaignFunding ? 'Your campaign is funded and ready to host space quests.' : 'Your quest is funded and listed on your dashboard.'}
              </p>
              <button onClick={() => navigate(backPath)} className="btn-camp">
                {backLabel}
              </button>
            </div>
          ) : fundingMode === 'crosschain' ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground font-body">
                USDC is bridged from the chain you pick into Arc escrow, then applied to this {isCampaignFunding ? 'campaign' : 'quest'} budget. You approve the transfer on the source chain.
              </p>
              <button type="button" onClick={() => navigate(backPath)} className="btn-camp w-full text-sm opacity-90">
                {backLabel}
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
                  questUsesCampaignBudget
                    ? 'Register Quest Against Campaign Budget'
                    : `Fund ${(isCampaignFunding ? getCampaignFundingTotal(campaign) : getFundingTotal(quest)).toLocaleString()} ${target.rewardTokenSymbol}`
                )}
              </button>
              {quest?.status === 'draft' && (
                <button onClick={() => navigate(`/client/create?questId=${quest.id}`)} className="btn-camp w-full">
                  Edit Draft
                </button>
              )}
              {campaign?.status === 'draft' && (
                <button onClick={() => navigate(`/client/campaign/create?campaignId=${campaign.id}&spaceId=${campaign.spaceId}`)} className="btn-camp w-full">
                  Edit Draft
                </button>
              )}
              <button type="button" onClick={() => navigate(backPath)} className="btn-camp w-full text-sm opacity-90">
                {backLabel}
              </button>
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </CampLayout>
  );
}
