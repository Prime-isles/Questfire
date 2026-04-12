import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { PlusCircle, BarChart3, CheckCircle, Coins, FileText, Loader2, XCircle } from 'lucide-react';
import { useState } from 'react';

export default function ClientDashboard() {
  const navigate = useNavigate();
  const { quests, submissions, fallbackModeEnabled, reviewSubmission, cancelPendingQuest } = useQuestArena();
  const { address } = useWallet();
  const [processingSubmissionId, setProcessingSubmissionId] = useState<string | null>(null);
  const [processingQuestId, setProcessingQuestId] = useState<string | null>(null);
  const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);
  const clientQuests = quests.filter((q) => q.clientAddress === clientAddress);
  const clientQuestIds = new Set(clientQuests.map((quest) => quest.id));
  const fallbackQueue = submissions.filter((submission) => (
    submission.requiresFallbackReview &&
    clientQuestIds.has(submission.questId)
  ));
  const totalSubmissions = clientQuests.reduce((a, q) => a + q.submissionCount, 0);
  const avgApproval = clientQuests.length > 0
    ? Math.round(clientQuests.reduce((a, q) => a + q.approvalRate, 0) / clientQuests.length)
    : 0;
  const totalBudgetRemaining = clientQuests.reduce((a, q) => a + q.budgetRemaining, 0);
  const totalPayout = clientQuests.reduce((a, q) => a + q.payoutTotal, 0);
  const budgetTokens = Array.from(new Set(clientQuests.map((quest) => quest.rewardTokenSymbol)));
  const payoutTokens = Array.from(new Set(clientQuests.filter((quest) => quest.payoutTotal > 0).map((quest) => quest.rewardTokenSymbol)));
  const budgetLabel = budgetTokens.length === 1
    ? `${totalBudgetRemaining} ${budgetTokens[0]}`
    : budgetTokens.length > 1
      ? 'Mixed'
      : '0';
  const payoutLabel = payoutTokens.length === 1
    ? `${totalPayout} ${payoutTokens[0]}`
    : payoutTokens.length > 1
      ? 'Mixed'
      : '0';

  const handleFallbackDecision = async (submissionId: string, decision: 'approved' | 'rejected') => {
    setProcessingSubmissionId(submissionId);
    await reviewSubmission(submissionId, decision, {
      actorType: 'client',
      actorAddress: clientAddress,
    });
    setProcessingSubmissionId(null);
  };

  const handleCancelPendingQuest = async (questId: string) => {
    setProcessingQuestId(questId);
    await cancelPendingQuest(questId);
    setProcessingQuestId(null);
  };

  return (
    <CampLayout title="Client Dashboard">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard label="Active Quests" value={clientQuests.filter(q => q.status === 'active').length} icon={<FileText className="w-5 h-5" />} accent="sage" />
        <StatCard label="Submissions" value={totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
        <StatCard label="Approval Rate" value={`${avgApproval}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
        <StatCard label="Budget Left" value={budgetLabel} icon={<Coins className="w-5 h-5" />} accent="wood" />
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-heading font-bold text-foreground">Your Quests</h2>
        <button onClick={() => navigate('/client/create')} className="btn-camp text-sm py-2 px-4">
          <PlusCircle className="w-4 h-4 mr-2" /> New Quest
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {clientQuests.map((q) => (
          <div key={q.id} className="space-y-3">
            <QuestCard
              quest={q}
              linkBase="/client/quest-preview"
              linkTo={q.status === 'draft' ? `/client/fund?questId=${q.id}` : undefined}
              extraActions={
                <>
                  {q.status === 'draft' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); navigate(`/client/create?questId=${q.id}`); }}
                      className="btn-camp text-xs py-1.5 px-3"
                    >
                      Edit Draft
                    </button>
                  )}
                  {q.status === 'pending_approval' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleCancelPendingQuest(q.id); }}
                      disabled={processingQuestId === q.id}
                      className="btn-terracotta text-xs py-1.5 px-3"
                    >
                      {processingQuestId === q.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Cancel'}
                    </button>
                  )}
                </>
              }
            />
          </div>
        ))}
      </div>

      <div className="paper-card p-5 mt-6">
        <p className="text-sm text-muted-foreground font-body">
          Total paid out: <span className="font-heading font-bold text-foreground">{payoutLabel}</span>
        </p>
      </div>

      {fallbackModeEnabled && (
        <div className="wood-card p-5 mt-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-heading font-bold text-foreground">Fallback Review</h3>
              <p className="text-sm font-body text-muted-foreground">
                Manual review is active. Review flagged submissions for your quests below.
              </p>
            </div>
            <span className="badge-wooden text-xs">{fallbackQueue.length} queued</span>
          </div>

          {fallbackQueue.length === 0 ? (
            <div className="paper-card p-4">
              <p className="text-sm font-body text-muted-foreground">No submissions need your review right now.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {fallbackQueue.map((submission) => (
                <div key={submission.id} className="paper-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-heading font-semibold text-foreground">{submission.questTitle}</p>
                      <p className="text-xs text-muted-foreground font-body">
                        {submission.participantAddress} · {new Date(submission.submittedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-sm font-heading font-semibold text-terracotta">{submission.reward} {submission.rewardTokenSymbol}</span>
                  </div>

                  <p className="text-sm font-body text-muted-foreground">
                    {submission.rejectionReason || 'This submission was flagged for manual review.'}
                  </p>

                  <div className="flex gap-3">
                    <button
                      onClick={() => handleFallbackDecision(submission.id, 'approved')}
                      disabled={processingSubmissionId === submission.id}
                      className="btn-camp flex-1 text-sm py-2"
                    >
                      {processingSubmissionId === submission.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle className="w-4 h-4 mr-1" /> Approve</>}
                    </button>
                    <button
                      onClick={() => handleFallbackDecision(submission.id, 'rejected')}
                      disabled={processingSubmissionId === submission.id}
                      className="btn-terracotta flex-1 text-sm py-2"
                    >
                      {processingSubmissionId === submission.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><XCircle className="w-4 h-4 mr-1" /> Reject</>}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </CampLayout>
  );
}
