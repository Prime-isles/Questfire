import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { PlusCircle, BarChart3, CheckCircle, Coins, FileText, Loader2, XCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

export default function ClientDashboard() {
  const navigate = useNavigate();
  const { quests, submissions, fallbackModeEnabled, reviewSubmission, cancelPendingQuest } = useQuestArena();
  const { address } = useWallet();
  const [processingSubmissionId, setProcessingSubmissionId] = useState<string | null>(null);
  const [processingQuestId, setProcessingQuestId] = useState<string | null>(null);
  const [cancelDialogQuestId, setCancelDialogQuestId] = useState<string | null>(null);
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
  const budgetTokens = Array.from(new Set(clientQuests.map((quest) => quest.rewardTokenSymbol)));
  const budgetLabel = budgetTokens.length === 1
    ? `${totalBudgetRemaining} ${budgetTokens[0]}`
    : budgetTokens.length > 1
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

  const handleCancelQuest = async (questId: string) => {
    setProcessingQuestId(questId);
    setCancelDialogQuestId(null);
    await cancelPendingQuest(questId);
    setProcessingQuestId(null);
  };

  const isQuestExpiredWithNoSubmissions = (q: typeof clientQuests[0]) => {
    const endDate = new Date(q.endDate);
    const now = new Date();
    const questSubs = submissions.filter((s) => s.questId === q.id);
    return endDate <= now && questSubs.length === 0 && q.status !== 'terminated' && q.status !== 'draft';
  };

  const cancelDialogQuest = cancelDialogQuestId ? clientQuests.find((q) => q.id === cancelDialogQuestId) : null;

  return (
    <CampLayout title="Client Dashboard">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
        <StatCard label="Active Quests" value={clientQuests.filter(q => q.status === 'active').length} icon={<FileText className="w-5 h-5" />} accent="sage" />
        <StatCard label="Submissions" value={totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
        <StatCard label="Approval Rate" value={`${avgApproval}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
        <StatCard label="Budget Left" value={budgetLabel} icon={<Coins className="w-5 h-5" />} accent="wood" />
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg sm:text-xl font-heading font-bold text-foreground">Your Quests</h2>
        <button onClick={() => navigate('/client/create')} className="btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4">
          <PlusCircle className="w-4 h-4 mr-1 sm:mr-2" /> New Quest
        </button>
      </div>

      {/* Scrollable quest list */}
      <div className="max-h-[500px] overflow-y-auto pr-1 space-y-1">
        <div className="grid md:grid-cols-2 gap-4">
          {clientQuests.map((q) => {
            const questSubs = submissions.filter((s) => s.questId === q.id);
            const showCancel = q.status === 'pending_approval' || isQuestExpiredWithNoSubmissions(q);

            return (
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
                      {showCancel && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setCancelDialogQuestId(q.id); }}
                          disabled={processingQuestId === q.id}
                          className="btn-terracotta text-xs py-1.5 px-3"
                        >
                          {processingQuestId === q.id ? <Loader2 className="w-4 h-4 animate-spin" /> : (isQuestExpiredWithNoSubmissions(q) ? 'Withdraw & Cancel' : 'Cancel')}
                        </button>
                      )}
                      {/* Per-quest submission stats */}
                      {q.status !== 'draft' && (
                        <div className="flex gap-3 text-xs font-body text-muted-foreground ml-auto">
                          <span>{questSubs.length} total</span>
                          <span className="text-sage">{questSubs.filter(s => s.status === 'approved').length} approved</span>
                          <span className="text-wood">{questSubs.filter(s => s.status === 'pending').length} pending</span>
                          <span className="text-terracotta">{questSubs.filter(s => s.status === 'rejected').length} failed</span>
                        </div>
                      )}
                    </>
                  }
                />
              </div>
            );
          })}
        </div>
      </div>

      {clientQuests.length === 0 && (
        <div className="paper-card p-10 text-center">
          <p className="text-muted-foreground font-body">No quests yet. Create your first quest to get started!</p>
        </div>
      )}

      {fallbackModeEnabled && fallbackQueue.length > 0 && (
        <div className="wood-card p-4 sm:p-5 mt-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-base sm:text-lg font-heading font-bold text-foreground">Manual Review</h3>
              <p className="text-sm font-body text-muted-foreground">
                Review flagged submissions for your quests.
              </p>
            </div>
            <span className="badge-wooden text-xs">{fallbackQueue.length} queued</span>
          </div>

          <div className="space-y-3 max-h-[400px] overflow-y-auto">
            {fallbackQueue.map((submission) => (
              <div key={submission.id} className="paper-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-heading font-semibold text-foreground truncate">{submission.questTitle}</p>
                    <p className="text-xs text-muted-foreground font-body truncate">
                      {submission.participantAddress} · {new Date(submission.submittedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="text-sm font-heading font-semibold text-terracotta flex-shrink-0">{submission.reward} {submission.rewardTokenSymbol}</span>
                </div>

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
        </div>
      )}

      {/* Cancel Confirmation Dialog */}
      <Dialog open={!!cancelDialogQuestId} onOpenChange={(open) => { if (!open) setCancelDialogQuestId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading">Cancel Quest?</DialogTitle>
            <DialogDescription className="font-body">
              {cancelDialogQuest && isQuestExpiredWithNoSubmissions(cancelDialogQuest)
                ? `"${cancelDialogQuest?.title}" has expired with no submissions. Cancelling will withdraw your remaining budget.`
                : `Are you sure you want to cancel "${cancelDialogQuest?.title}"? This action cannot be undone.`
              }
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <button onClick={() => setCancelDialogQuestId(null)} className="btn-camp text-sm py-2 px-4">
              Keep Quest
            </button>
            <button
              onClick={() => cancelDialogQuestId && handleCancelQuest(cancelDialogQuestId)}
              className="btn-terracotta text-sm py-2 px-4"
            >
              Yes, Cancel Quest
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CampLayout>
  );
}
