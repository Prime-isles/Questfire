import { useParams, useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { ImageIcon, Video, Link2, FileText, Users, Clock, Coins, Calendar, Eye } from 'lucide-react';
import { DEFAULT_CLIENT_ADDRESS, DEFAULT_PARTICIPANT_ADDRESS, getAttemptSummary, getQuestSlotsLeft, resolveActorAddress } from '@/lib/quest-arena';

const typeIcons = { image: ImageIcon, video: Video, url: Link2, text: FileText };

export default function QuestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getQuest, submissions } = useQuestArena();
  const { address } = useWallet();
  const quest = id ? getQuest(id) : undefined;

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const Icon = typeIcons[quest.taskType];
  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);
  const attempts = getAttemptSummary(quest, submissions, participantAddress);
  const isOwnQuest = quest.clientAddress === clientAddress;
  const slotsLeft = getQuestSlotsLeft(quest);

  return (
    <CampLayout>
      <div className="max-w-2xl mx-auto space-y-4 sm:space-y-6">
        {isOwnQuest && (
          <div className="paper-card p-3 sm:p-4 flex items-center gap-3 border-2 border-terracotta/30">
            <Eye className="w-5 h-5 text-terracotta flex-shrink-0" />
            <div>
              <p className="text-sm font-heading font-semibold text-foreground">Your Quest</p>
              <p className="text-xs text-muted-foreground font-body">You created this quest and cannot participate in it.</p>
            </div>
          </div>
        )}

        <div className="wood-card p-4 sm:p-6 md:p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 sm:p-3 rounded-xl bg-sage-light text-sage">
              <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-body text-muted-foreground uppercase tracking-wide">{quest.taskType} quest</span>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-heading font-bold text-foreground">{quest.title}</h1>
            </div>
          </div>

          <p className="text-muted-foreground font-body mb-6 text-sm sm:text-base">{quest.description}</p>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-6">
            <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
              <Coins className="w-4 h-4 sm:w-5 sm:h-5 text-terracotta flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground font-body">Reward</p>
                <p className="font-heading font-bold text-foreground text-sm sm:text-base">{quest.rewardPerSubmission} {quest.rewardTokenSymbol}</p>
              </div>
            </div>
            <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
              <Users className="w-4 h-4 sm:w-5 sm:h-5 text-sage flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground font-body">Slots Left</p>
                <p className="font-heading font-bold text-foreground text-sm sm:text-base">{slotsLeft}</p>
              </div>
            </div>
            <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
              <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-pink flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground font-body">Start</p>
                <p className="font-heading font-bold text-foreground text-xs sm:text-sm">{new Date(quest.startDate).toLocaleString()}</p>
              </div>
            </div>
            <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
              <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-wood flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground font-body">Deadline</p>
                <p className="font-heading font-bold text-foreground text-xs sm:text-sm">{new Date(quest.endDate).toLocaleString()}</p>
              </div>
            </div>
            {!isOwnQuest && (
              <>
                <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
                  <Users className="w-4 h-4 sm:w-5 sm:h-5 text-sage flex-shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground font-body">Target Winners</p>
                    <p className="font-heading font-bold text-foreground text-sm sm:text-base">{quest.maxParticipants}</p>
                  </div>
                </div>
                <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
                  <Users className="w-4 h-4 sm:w-5 sm:h-5 text-sage flex-shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground font-body">Retries Left</p>
                    <p className="font-heading font-bold text-foreground text-sm sm:text-base">{attempts.remainingAttempts} / {quest.maxAttemptsPerParticipant}</p>
                  </div>
                </div>
                <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
                  <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-pink flex-shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground font-body">Evidence</p>
                    <p className="font-heading font-bold text-foreground text-sm sm:text-base">
                      {quest.taskType === 'text'
                        ? `${quest.textMinimumWords ?? 0}${quest.textMaximumWords ? `-${quest.textMaximumWords}` : '+'} words`
                        : 'Public URL'}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          {isOwnQuest ? (
            <div className="text-center py-3 rounded-lg bg-muted text-muted-foreground font-body text-sm">
              You cannot participate in your own quest.
            </div>
          ) : quest.status === 'active' ? (
            <button onClick={() => navigate(`/participant/submit/${quest.id}`)} className="btn-camp w-full">
              {'Submit Proof ->'}
            </button>
          ) : (
            <div className="text-center py-3 rounded-lg bg-muted text-muted-foreground font-body text-sm">
              {quest.status === 'scheduled'
                ? 'Quest has not started yet'
                : quest.status === 'pending_approval'
                  ? 'Quest approval is pending'
                  : quest.status === 'completed'
                    ? 'Quest bounty has been exhausted or ended'
                    : 'Quest is not active'}
            </div>
          )}
        </div>
      </div>
    </CampLayout>
  );
}
