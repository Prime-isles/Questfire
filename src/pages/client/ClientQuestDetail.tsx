import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import ValidationPipeline from '@/components/ValidationPipeline';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress, describeSubmissionEvidence, submissionNeedsCreatorReview } from '@/lib/quest-arena';
import { ImageIcon, Link2, FileText, Users, Clock, Coins, Calendar, CheckCircle, XCircle, Loader2 } from 'lucide-react';

const typeIcons = { image: ImageIcon, video: FileText, url: Link2, text: FileText };

export default function ClientQuestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getQuest, getCampaign, submissions, reviewSubmission } = useQuestArena();
  const { address } = useWallet();
  const quest = id ? getQuest(id) : undefined;
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [tab, setTab] = useState<'submissions' | 'payments'>('submissions');

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const Icon = typeIcons[quest.taskType] ?? FileText;
  const campaign = quest.campaignId ? getCampaign(quest.campaignId) : undefined;
  const questSubs = submissions.filter((s) => s.questId === quest.id);
  const approvedCount = questSubs.filter((s) => s.status === 'approved').length;
  const pendingCount = questSubs.filter((s) => s.status === 'pending').length;
  const rejectedCount = questSubs.filter((s) => s.status === 'rejected').length;
  const paidSubs = questSubs.filter((s) => s.payoutStatus === 'paid');

  const handleDecision = async (submissionId: string, decision: 'approved' | 'rejected') => {
    setProcessingId(submissionId);
    const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);
    await reviewSubmission(submissionId, decision, { actorType: 'client', actorAddress: clientAddress });
    setProcessingId(null);
  };

  return (
    <CampLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Quest Header */}
        <div className="wood-card p-5 sm:p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-xl bg-sage-light text-sage">
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-body text-muted-foreground uppercase tracking-wide">{quest.taskType} quest</span>
              <h1 className="text-xl sm:text-2xl font-heading font-bold text-foreground truncate">{quest.title}</h1>
            </div>
            <span className={`text-xs font-heading font-semibold px-2 py-1 rounded-md ${
              quest.status === 'active' ? 'bg-sage-light text-sage'
              : quest.status === 'pending_approval' ? 'bg-pink-light text-pink'
              : quest.status === 'completed' ? 'bg-muted text-muted-foreground'
              : quest.status === 'terminated' ? 'bg-terracotta-light text-terracotta'
              : 'bg-muted text-muted-foreground'
            }`}>
              {quest.status === 'active' ? 'Active' : quest.status === 'pending_approval' ? 'Pending' : quest.status === 'completed' ? 'Completed' : quest.status === 'terminated' ? 'Ended' : quest.status}
            </span>
          </div>
          <p className="text-sm text-muted-foreground font-body mb-4">{quest.description}</p>
          <div className="flex flex-wrap gap-2 mb-4">
            {quest.track && (
              <span className="px-2 py-0.5 rounded bg-sage-light text-sage text-xs font-body">{quest.track}</span>
            )}
            <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs font-body capitalize">
              {quest.reviewMethod} review
            </span>
            {campaign && (
              <button
                type="button"
                onClick={() => navigate(`/client/campaign/${campaign.id}`)}
                className="px-2 py-0.5 rounded bg-terracotta-light text-terracotta text-xs font-body"
              >
                Campaign: {campaign.name}
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground font-body mb-4">
            {quest.reviewMethod === 'manual'
              ? 'Valid submissions go straight to the quest creator for approval. The backend then materializes the approval on Arc.'
              : quest.reviewMethod === 'both'
                ? 'GenLayer evaluates first. If the result needs human judgment, the quest creator finishes the review before payout is authorized on Arc.'
                : 'GenLayer evaluates submissions first. Approved results are later materialized into Arc claim approval by the backend.'}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="paper-card p-3 text-center">
              <p className="text-lg font-heading font-bold text-foreground">{questSubs.length}</p>
              <p className="text-xs text-muted-foreground font-body">Total</p>
            </div>
            <div className="paper-card p-3 text-center">
              <p className="text-lg font-heading font-bold text-sage">{approvedCount}</p>
              <p className="text-xs text-muted-foreground font-body">Approved</p>
            </div>
            <div className="paper-card p-3 text-center">
              <p className="text-lg font-heading font-bold text-wood">{pendingCount}</p>
              <p className="text-xs text-muted-foreground font-body">Pending</p>
            </div>
            <div className="paper-card p-3 text-center">
              <p className="text-lg font-heading font-bold text-terracotta">{rejectedCount}</p>
              <p className="text-xs text-muted-foreground font-body">Failed</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-body">
              <Coins className="w-3.5 h-3.5 text-terracotta" />
              {quest.rewardPerSubmission} {quest.rewardTokenSymbol}/task
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-body">
              <Users className="w-3.5 h-3.5" />
              {quest.budgetRemaining} {quest.rewardTokenSymbol} left
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-body">
              <Calendar className="w-3.5 h-3.5 text-pink" />
              {new Date(quest.startDate).toLocaleDateString()}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-body">
              <Clock className="w-3.5 h-3.5 text-wood" />
              {new Date(quest.endDate).toLocaleDateString()}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          <button
            onClick={() => setTab('submissions')}
            className={`px-4 py-2 rounded-lg text-sm font-heading font-semibold transition-colors ${tab === 'submissions' ? 'bg-sage text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            Submissions ({questSubs.length})
          </button>
          <button
            onClick={() => setTab('payments')}
            className={`px-4 py-2 rounded-lg text-sm font-heading font-semibold transition-colors ${tab === 'payments' ? 'bg-sage text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            Payment History ({paidSubs.length})
          </button>
        </div>

        {/* Submissions */}
        {tab === 'submissions' && (
          <div className="space-y-3 max-h-[600px] overflow-y-auto">
            {questSubs.length === 0 && (
              <div className="paper-card p-8 text-center">
                <p className="text-muted-foreground font-body">No submissions yet.</p>
              </div>
            )}
            {questSubs.map((s) => (
              <div key={s.id} className="paper-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-heading font-semibold text-foreground truncate">{s.participantAddress}</p>
                    <p className="text-xs text-muted-foreground font-body">{new Date(s.submittedAt).toLocaleString()}</p>
                  </div>
                  <span className={`text-xs font-heading font-semibold px-2 py-1 rounded-md capitalize ${
                    s.status === 'approved' ? 'bg-sage-light text-sage' : s.status === 'rejected' ? 'bg-terracotta-light text-terracotta' : 'bg-muted text-muted-foreground'
                  }`}>{s.status}</span>
                </div>

                <div className="text-xs font-body text-muted-foreground">
                  Evidence: <span className="text-foreground">{describeSubmissionEvidence(s.evidence)}</span>
                </div>

                <ValidationPipeline
                  stage={s.validationStage}
                  status={s.status}
                  reviewMethod={quest.reviewMethod}
                  requiresFallbackReview={s.requiresFallbackReview}
                />

                {s.status === 'pending' && (
                  <p className="text-xs text-muted-foreground font-body">
                    {quest.reviewMethod === 'manual'
                      ? 'Waiting for creator review.'
                      : s.requiresFallbackReview
                        ? 'GenLayer requested creator review before Questfire can authorize payout.'
                        : 'Currently under AI validation.'}
                  </p>
                )}

                {submissionNeedsCreatorReview(quest, s) && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDecision(s.id, 'approved')}
                      disabled={processingId === s.id}
                      className="btn-camp flex-1 text-xs py-1.5"
                    >
                      {processingId === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve</>}
                    </button>
                    <button
                      onClick={() => handleDecision(s.id, 'rejected')}
                      disabled={processingId === s.id}
                      className="btn-terracotta flex-1 text-xs py-1.5"
                    >
                      {processingId === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><XCircle className="w-3.5 h-3.5 mr-1" /> Reject</>}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Payment History */}
        {tab === 'payments' && (
          <div className="space-y-3">
            {paidSubs.length === 0 && (
              <div className="paper-card p-8 text-center">
                <p className="text-muted-foreground font-body">No payments made yet.</p>
              </div>
            )}
            {paidSubs.map((s) => (
              <div key={s.id} className="paper-card p-3 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-heading font-semibold text-foreground truncate">{s.participantAddress}</p>
                  <p className="text-xs text-muted-foreground font-body">{new Date(s.reviewedAt ?? s.submittedAt).toLocaleString()}</p>
                </div>
                <span className="text-sm font-heading font-bold text-sage">+{s.reward} {s.rewardTokenSymbol}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </CampLayout>
  );
}
