import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import IdentityCreateModal from '@/components/IdentityCreateModal';
import QuestCard from '@/components/QuestCard';
import SpaceCard from '@/components/SpaceCard';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { useQuestFireIdentity, useQuestFireSpaces } from '@/hooks/use-questfire-registry';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { BarChart3, CheckCircle, Clock as ClockIcon, FileText, Layers, Loader2, PlusCircle, Wallet, XCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export default function ClientDashboard() {
  const navigate = useNavigate();
  const { quests, submissions, fallbackModeEnabled, reviewSubmission, cancelPendingQuest } = useQuestArena();
  const { address, isConnected, connect, isConnecting } = useWallet();
  const { identity, createIdentity, isLoading: isIdentityLoading } = useQuestFireIdentity();
  const { spaces, isLoading: isSpacesLoading } = useQuestFireSpaces(identity?.id);
  const [processingSubmissionId, setProcessingSubmissionId] = useState<string | null>(null);
  const [processingQuestId, setProcessingQuestId] = useState<string | null>(null);
  const [cancelDialogQuestId, setCancelDialogQuestId] = useState<string | null>(null);
  const [showIdentityModal, setShowIdentityModal] = useState(false);
  const [newQuestDialog, setNewQuestDialog] = useState<'where' | 'pickSpace' | null>(null);
  const [spacesMenuOpen, setSpacesMenuOpen] = useState(false);

  const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);
  const clientQuests = quests.filter((quest) => quest.clientAddress === clientAddress && !quest.spaceId);
  const clientQuestIds = new Set(clientQuests.map((quest) => quest.id));
  const activeQuests = clientQuests.filter((quest) => (
    quest.status === 'active' ||
    quest.status === 'draft' ||
    quest.status === 'pending_approval' ||
    quest.status === 'scheduled'
  ));
  const hasPastQuests = clientQuests.some((quest) => quest.status === 'completed' || quest.status === 'terminated');
  const fallbackQueue = submissions.filter((submission) => (
    submission.requiresFallbackReview && clientQuestIds.has(submission.questId)
  ));
  const totalSubmissions = clientQuests.reduce((sum, quest) => sum + quest.submissionCount, 0);
  const avgApproval = clientQuests.length > 0
    ? Math.round(clientQuests.reduce((sum, quest) => sum + quest.approvalRate, 0) / clientQuests.length)
    : 0;

  const handleFallbackDecision = async (submissionId: string, decision: 'approved' | 'rejected') => {
    setProcessingSubmissionId(submissionId);
    await reviewSubmission(submissionId, decision, { actorType: 'client', actorAddress: clientAddress });
    setProcessingSubmissionId(null);
  };

  const handleCancelQuest = async (questId: string) => {
    setProcessingQuestId(questId);
    setCancelDialogQuestId(null);
    await cancelPendingQuest(questId);
    setProcessingQuestId(null);
  };

  const isQuestExpiredWithNoSubmissions = (quest: typeof clientQuests[number]) => {
    const endDate = new Date(quest.endDate);
    const now = new Date();
    const questSubs = submissions.filter((submission) => submission.questId === quest.id);
    return endDate <= now && questSubs.length === 0 && quest.status !== 'terminated' && quest.status !== 'draft';
  };

  const handleNewQuest = () => {
    if (!identity) {
      setShowIdentityModal(true);
      return;
    }

    setNewQuestDialog('where');
  };

  const cancelDialogQuest = cancelDialogQuestId ? clientQuests.find((quest) => quest.id === cancelDialogQuestId) : null;

  if (!isConnected) {
    return (
      <CampLayout title="Client Dashboard">
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <Wallet className="w-12 h-12 text-sage mx-auto" />
          <h2 className="font-heading text-xl font-bold text-foreground">Connect Your Wallet</h2>
          <p className="text-sm text-muted-foreground font-body">Connect your wallet to access the client dashboard.</p>
          <button onClick={connect} disabled={isConnecting} className="btn-camp">
            <Wallet className="w-4 h-4 mr-2" />
            {isConnecting ? 'Connecting...' : 'Connect Wallet'}
          </button>
        </div>
      </CampLayout>
    );
  }

  return (
    <CampLayout title="Client Dashboard">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 mb-6 sm:mb-8">
        <StatCard label="Active Quests" value={activeQuests.filter((quest) => quest.status === 'active').length} icon={<FileText className="w-5 h-5" />} accent="sage" />
        <StatCard label="Submissions" value={totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
        <StatCard label="Approval Rate" value={`${avgApproval}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
      </div>

      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 className="text-lg sm:text-xl font-heading font-bold text-foreground">Your Quests</h2>
        <div className="flex items-center gap-2">
          <Popover open={spacesMenuOpen} onOpenChange={setSpacesMenuOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                disabled={!identity}
                className="btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4 opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Layers className="w-4 h-4 mr-1" /> Spaces
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
              <div className="border-b border-border px-3 py-2">
                <button
                  type="button"
                  onClick={() => { setSpacesMenuOpen(false); navigate('/client/space/create'); }}
                  className="w-full text-left rounded-md px-2 py-2 text-sm font-heading font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  + New space
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto p-2">
                {isSpacesLoading ? (
                  <p className="text-xs text-muted-foreground font-body px-2 py-3 text-center">Loading…</p>
                ) : spaces.length === 0 ? (
                  <p className="text-xs text-muted-foreground font-body px-2 py-3">No spaces yet. Create one above.</p>
                ) : (
                  spaces.map((space) => (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => { setSpacesMenuOpen(false); navigate(`/client/space/${space.id}`); }}
                      className="w-full text-left rounded-md px-2 py-2 text-sm font-body text-foreground hover:bg-muted transition-colors truncate"
                    >
                      {space.name}
                    </button>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>
          {hasPastQuests && (
            <button
              onClick={() => navigate('/client/past-quests')}
              className="btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4 opacity-80"
            >
              <ClockIcon className="w-4 h-4 mr-1" /> Past Quests
            </button>
          )}
          <button onClick={handleNewQuest} className="btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4">
            <PlusCircle className="w-4 h-4 mr-1 sm:mr-2" /> New Quest
          </button>
        </div>
      </div>

      <div className="max-h-[500px] overflow-y-auto pr-1 space-y-1">
        <div className="grid md:grid-cols-2 gap-4">
          {activeQuests.map((quest) => {
            const questSubs = submissions.filter((submission) => submission.questId === quest.id);
            const showCancel = quest.status === 'pending_approval' || isQuestExpiredWithNoSubmissions(quest);

            return (
              <div key={quest.id} className="space-y-3">
                <QuestCard
                  quest={quest}
                  linkBase="/client/quest"
                  linkTo={quest.status === 'draft' ? `/client/fund?questId=${quest.id}` : undefined}
                  extraActions={(
                    <>
                      {quest.status === 'draft' && (
                        <button
                          onClick={(event) => { event.stopPropagation(); navigate(`/client/create?questId=${quest.id}`); }}
                          className="btn-camp text-xs py-1.5 px-3"
                        >
                          Edit Draft
                        </button>
                      )}
                      {showCancel && (
                        <button
                          onClick={(event) => { event.stopPropagation(); setCancelDialogQuestId(quest.id); }}
                          disabled={processingQuestId === quest.id}
                          className="btn-terracotta text-xs py-1.5 px-3"
                        >
                          {processingQuestId === quest.id ? <Loader2 className="w-4 h-4 animate-spin" /> : (isQuestExpiredWithNoSubmissions(quest) ? 'Withdraw & Cancel' : 'Cancel')}
                        </button>
                      )}
                      {quest.status !== 'draft' && (
                        <div className="flex gap-3 text-xs font-body text-muted-foreground ml-auto">
                          <span>{questSubs.length} total</span>
                          <span className="text-sage">{questSubs.filter((submission) => submission.status === 'approved').length} approved</span>
                          <span className="text-wood">{questSubs.filter((submission) => submission.status === 'pending').length} pending</span>
                          <span className="text-terracotta">{questSubs.filter((submission) => submission.status === 'rejected').length} failed</span>
                        </div>
                      )}
                    </>
                  )}
                />
              </div>
            );
          })}
        </div>
      </div>

      {activeQuests.length === 0 && (
        <div className="paper-card p-10 text-center">
          <p className="text-muted-foreground font-body">No active quests. Create your first quest to get started!</p>
        </div>
      )}

      <div className="mt-8 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-heading font-bold text-foreground">Your spaces</h2>
            {!identity && (
              <p className="text-sm text-muted-foreground font-body">Create an identity to use spaces.</p>
            )}
          </div>
          <button
            onClick={() => navigate('/client/space/create')}
            disabled={!identity}
            className="btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Layers className="w-4 h-4 mr-1 sm:mr-2" /> New Space
          </button>
        </div>

        {isIdentityLoading || isSpacesLoading ? (
          <div className="paper-card p-8 text-center text-muted-foreground font-body">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-3" />
            Loading registry data...
          </div>
        ) : !identity ? (
          <div className="paper-card p-8 text-center space-y-3">
            <p className="text-muted-foreground font-body">No Arc identity exists for this wallet yet.</p>
            <button onClick={() => setShowIdentityModal(true)} className="btn-camp text-sm py-2 px-4">
              Create Identity
            </button>
          </div>
        ) : spaces.length === 0 ? (
          <div className="paper-card p-8 text-center">
            <p className="text-muted-foreground font-body">No spaces yet.</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {spaces.map((space) => (
              <SpaceCard key={space.id} space={space} />
            ))}
          </div>
        )}
      </div>

      {fallbackQueue.length > 0 && (
        <div className="wood-card p-4 sm:p-5 mt-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-base sm:text-lg font-heading font-bold text-foreground">Creator Review Queue</h3>
              <p className="text-sm font-body text-muted-foreground">
                {fallbackModeEnabled
                  ? 'Review manual-review submissions and AI escalations for your quests.'
                  : 'Review submissions for quests that need creator approval.'}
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
                      {submission.participantAddress} - {new Date(submission.submittedAt).toLocaleDateString()}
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

      <Dialog open={!!cancelDialogQuestId} onOpenChange={(open) => { if (!open) setCancelDialogQuestId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading">Cancel Quest?</DialogTitle>
            <DialogDescription className="font-body">
              {cancelDialogQuest && isQuestExpiredWithNoSubmissions(cancelDialogQuest)
                ? `"${cancelDialogQuest.title}" has expired with no submissions. Cancelling will withdraw your remaining budget.`
                : `Are you sure you want to cancel "${cancelDialogQuest?.title}"? This action cannot be undone.`}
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

      <IdentityCreateModal
        open={showIdentityModal}
        onClose={() => setShowIdentityModal(false)}
        onSubmit={async (data) => {
          await createIdentity(data);
          setShowIdentityModal(false);
          navigate('/client/create');
        }}
        onSkip={() => setShowIdentityModal(false)}
      />

      <Dialog open={newQuestDialog !== null} onOpenChange={(open) => { if (!open) setNewQuestDialog(null); }}>
        <DialogContent className="sm:max-w-sm">
          {newQuestDialog === 'where' && (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading">Create Quest</DialogTitle>
                <DialogDescription className="font-body">Where should this quest live?</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => { setNewQuestDialog(null); navigate('/client/create'); }}
                  className="paper-card p-4 w-full text-left hover:shadow-md transition-all"
                >
                  <p className="font-heading font-semibold text-foreground">My identity</p>
                  <p className="text-xs text-muted-foreground font-body">Personal quests on your dashboard.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setNewQuestDialog('pickSpace')}
                  className="paper-card p-4 w-full text-left hover:shadow-md transition-all"
                >
                  <p className="font-heading font-semibold text-foreground">A space</p>
                  <p className="text-xs text-muted-foreground font-body">Under a space you belong to.</p>
                </button>
              </div>
            </>
          )}
          {newQuestDialog === 'pickSpace' && (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading">Choose a space</DialogTitle>
                <DialogDescription className="font-body">Pick where this quest should appear.</DialogDescription>
              </DialogHeader>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => { setNewQuestDialog(null); navigate('/client/space/create'); }}
                  className="w-full text-left rounded-lg border-2 border-dashed border-sage/50 px-3 py-2.5 text-sm font-heading font-semibold text-foreground hover:bg-sage-light/30 transition-colors"
                >
                  + Create new space
                </button>
                {isSpacesLoading ? (
                  <p className="text-xs text-muted-foreground font-body py-4 text-center">Loading spaces…</p>
                ) : spaces.length === 0 ? (
                  <p className="text-xs text-muted-foreground font-body py-2">You are not in any spaces yet. Create one above.</p>
                ) : (
                  spaces.map((space) => (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => { setNewQuestDialog(null); navigate(`/client/create?spaceId=${space.id}`); }}
                      className="paper-card p-3 w-full text-left hover:shadow-md transition-all"
                    >
                      <p className="font-heading font-semibold text-foreground truncate">{space.name}</p>
                    </button>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => setNewQuestDialog('where')}
                className="btn-camp w-full text-sm mt-2 opacity-90"
              >
                Back
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </CampLayout>
  );
}
