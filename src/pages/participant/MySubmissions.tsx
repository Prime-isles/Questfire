import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import ValidationPipeline from '@/components/ValidationPipeline';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { appEnv } from '@/lib/env';
import type { StableTokenSymbol } from '@/lib/quest-arena';
import { DEFAULT_PARTICIPANT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { getSupportedDestinationChains } from '@/lib/protocol/arc-routing';
import { CheckCircle, XCircle, Clock, Coins, Loader2 } from 'lucide-react';

const statusIcon = {
  approved: <CheckCircle className="w-5 h-5 text-sage" />,
  rejected: <XCircle className="w-5 h-5 text-terracotta" />,
  pending: <Clock className="w-5 h-5 text-wood" />,
};

const payoutLabel = {
  pending: 'Awaiting',
  claimable: 'Claimable',
  processing: 'Processing',
  paid: 'Paid',
  'n/a': '-',
};

function describeRoute(
  rewardTokenSymbol: StableTokenSymbol,
  destinationChainId: number,
  payoutTokenSymbol: StableTokenSymbol,
) {
  const sameChain = destinationChainId === appEnv.arc.chainId;
  const sameToken = rewardTokenSymbol === payoutTokenSymbol;

  if (!sameChain && payoutTokenSymbol !== 'USDC') {
    return {
      label: 'Unsupported',
      detail: 'Cross-chain claims currently bridge USDC only.',
      supported: false,
    };
  }

  if (sameChain && sameToken) {
    return {
      label: 'Direct',
      detail: 'Claim directly on Arc in the funded stablecoin.',
      supported: true,
    };
  }

  if (sameChain && !sameToken) {
    return {
      label: 'Swap',
      detail: 'Swap during claim execution on Arc and deliver the converted token directly.',
      supported: true,
    };
  }

  if (!sameChain && sameToken) {
    return {
      label: 'Bridge',
      detail: 'Bridge during claim execution and deliver directly to the destination wallet.',
      supported: true,
    };
  }

  if (rewardTokenSymbol === 'EURC' && payoutTokenSymbol === 'USDC') {
    return {
      label: 'Swap + Bridge',
      detail: 'Swap to USDC inside the claim route, then bridge directly to the destination wallet.',
      supported: true,
    };
  }

  return {
    label: 'Unsupported',
    detail: 'This route is not currently supported.',
    supported: false,
  };
}

export default function MySubmissions() {
  const navigate = useNavigate();
  const { submissions, claimSubmissionReward, getQuest } = useQuestArena();
  const { address } = useWallet();
  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const allSubs = submissions.filter((s) => s.participantAddress === participantAddress);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [routeTargetById, setRouteTargetById] = useState<Record<string, string>>({});
  const [payoutTokenById, setPayoutTokenById] = useState<Record<string, StableTokenSymbol>>({});
  const [routeMessageById, setRouteMessageById] = useState<Record<string, string>>({});

  const activeSubs = allSubs.filter((s) =>
    s.status === 'pending' ||
    (s.status === 'approved' && s.payoutStatus !== 'paid')
  );
  const supportedChains = getSupportedDestinationChains();

  return (
    <CampLayout title="Active Submissions">
      <div className="space-y-3 sm:space-y-4 max-w-2xl mx-auto">
        {activeSubs.map((s) => {
          const quest = getQuest(s.questId);
          const destinationChainId = Number(routeTargetById[s.id] ?? appEnv.arc.chainId);
          const payoutTokenSymbol = payoutTokenById[s.id] ?? s.rewardTokenSymbol;
          const route = describeRoute(s.rewardTokenSymbol, destinationChainId, payoutTokenSymbol);
          const canClaim = Boolean(address) && route.supported;

          return (
            <div key={s.id} className="wood-card p-4 sm:p-5 space-y-3 sm:space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground font-body">{new Date(s.submittedAt).toLocaleString()}</p>
                  <h3 className="font-heading text-base sm:text-lg font-bold text-foreground truncate">{s.questTitle}</h3>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {statusIcon[s.status]}
                  <span className={`text-sm font-heading font-semibold capitalize ${
                    s.status === 'approved' ? 'text-sage' : s.status === 'rejected' ? 'text-terracotta' : 'text-wood'
                  }`}>{s.status}</span>
                </div>
              </div>

              <ValidationPipeline
                stage={s.validationStage}
                status={s.status}
                reviewMethod={quest?.reviewMethod}
                requiresFallbackReview={s.requiresFallbackReview}
              />

              {s.status === 'pending' && (
                <div className="paper-card p-3">
                  <p className="text-sm font-body text-muted-foreground">
                    {quest?.reviewMethod === 'manual'
                      ? 'Awaiting creator review.'
                      : s.requiresFallbackReview
                        ? 'GenLayer requested manual review before payout can be approved.'
                        : 'Submission is under AI validation.'}
                  </p>
                </div>
              )}

              {s.status === 'approved' && (
                <div className="paper-card p-3 space-y-3">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Coins className="w-4 h-4 text-terracotta" />
                      <span className="text-sm font-body text-foreground">Reward: <span className="font-heading font-bold">{s.reward} {s.rewardTokenSymbol}</span></span>
                    </div>
                    <div className="flex items-center gap-3">
                      {s.payoutStatus === 'claimable' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!canClaim) {
                              setRouteMessageById((current) => ({
                                ...current,
                                [s.id]: route.detail,
                              }));
                              return;
                            }

                            setClaimingId(s.id);
                            setRouteMessageById((current) => ({
                              ...current,
                              [s.id]: `${route.label} route executing...`,
                            }));

                            try {
                              await claimSubmissionReward(s.id, {
                                destinationChainId,
                                preferredPayoutTokenSymbol: payoutTokenSymbol,
                              });
                              setRouteMessageById((current) => ({
                                ...current,
                                [s.id]: `${route.label} route completed.`,
                              }));
                            } catch (error) {
                              setRouteMessageById((current) => ({
                                ...current,
                                [s.id]: error instanceof Error ? error.message : 'Claim route failed.',
                              }));
                            } finally {
                              setClaimingId(null);
                            }
                          }}
                          disabled={claimingId === s.id}
                          className="btn-camp text-sm py-1.5 px-3"
                        >
                          {claimingId === s.id ? (
                            <span className="inline-flex items-center gap-2">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Executing...
                            </span>
                          ) : (
                            'Claim Reward'
                          )}
                        </button>
                      )}
                      <span className={`text-xs font-body px-2 py-1 rounded-md ${
                        s.payoutStatus === 'paid'
                          ? 'bg-sage-light text-sage'
                          : s.payoutStatus === 'claimable'
                            ? 'bg-terracotta-light text-terracotta'
                            : 'bg-muted text-muted-foreground'
                      }`}>
                        {payoutLabel[s.payoutStatus]}
                      </span>
                    </div>
                  </div>

                  {s.payoutStatus === 'claimable' && (
                    <div className="border-t border-border pt-3 space-y-2">
                      <p className="text-xs font-heading font-semibold text-foreground">Payout Route</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select
                          value={String(destinationChainId)}
                          onChange={(e) => setRouteTargetById((current) => ({ ...current, [s.id]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-border bg-cream text-sm font-body"
                        >
                          {supportedChains.map((chain) => (
                            <option key={chain.chainId} value={String(chain.chainId)}>{chain.label}</option>
                          ))}
                        </select>
                        <select
                          value={payoutTokenSymbol}
                          onChange={(e) => setPayoutTokenById((current) => ({ ...current, [s.id]: e.target.value as StableTokenSymbol }))}
                          className="w-full px-3 py-2 rounded-lg border border-border bg-cream text-sm font-body"
                        >
                          <option value="USDC">USDC</option>
                          {appEnv.arc.eurcAddress && <option value="EURC">EURC</option>}
                        </select>
                      </div>
                      <div className="rounded-lg border border-border bg-cream/50 px-3 py-2">
                        <p className="text-xs font-heading font-semibold text-foreground">{route.label}</p>
                        <p className="text-xs text-muted-foreground font-body">{route.detail}</p>
                      </div>
                      {routeMessageById[s.id] && (
                        <p className="text-xs text-muted-foreground font-body">{routeMessageById[s.id]}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {activeSubs.length === 0 && (
          <div className="paper-card p-8 sm:p-10 text-center space-y-3">
            <p className="text-muted-foreground font-body">No active submissions.</p>
            <button onClick={() => navigate('/participant')} className="btn-camp text-sm">
              Browse Quests
            </button>
          </div>
        )}
      </div>
    </CampLayout>
  );
}
