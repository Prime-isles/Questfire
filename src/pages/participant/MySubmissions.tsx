import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import ValidationPipeline from '@/components/ValidationPipeline';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_PARTICIPANT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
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

export default function MySubmissions() {
  const navigate = useNavigate();
  const { submissions, claimSubmissionReward } = useQuestArena();
  const { address } = useWallet();
  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const allSubs = submissions.filter((s) => s.participantAddress === participantAddress);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  // Only show: pending submissions + approved with claimable rewards
  const activeSubs = allSubs.filter((s) =>
    s.status === 'pending' ||
    (s.status === 'approved' && s.payoutStatus !== 'paid')
  );

  return (
    <CampLayout title="Active Submissions">
      <div className="space-y-3 sm:space-y-4 max-w-2xl mx-auto">
        {activeSubs.map((s) => (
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

            <ValidationPipeline stage={s.validationStage} status={s.status} />

            {s.requiresFallbackReview && (
              <div className="paper-card p-3">
                <p className="text-sm font-body text-muted-foreground">
                  Awaiting manual review.
                </p>
              </div>
            )}

            {s.status === 'approved' && (
              <div className="paper-card p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-terracotta" />
                  <span className="text-sm font-body text-foreground">Reward: <span className="font-heading font-bold">{s.reward} {s.rewardTokenSymbol}</span></span>
                </div>
                <div className="flex items-center gap-3">
                  {s.payoutStatus === 'claimable' && (
                    <button
                      type="button"
                      onClick={async () => {
                        setClaimingId(s.id);
                        try {
                          await claimSubmissionReward(s.id);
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
                          Claiming...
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
            )}
          </div>
        ))}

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
