import { useParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { ImageIcon, Video, Link2, FileText, Users, Clock, Coins, Calendar, Eye } from 'lucide-react';
import { getQuestSlotsLeft } from '@/lib/quest-arena';

const typeIcons = { image: ImageIcon, video: Video, url: Link2, text: FileText };

export default function ClientQuestPreview() {
  const { id } = useParams();
  const { getQuest, submissions } = useQuestArena();
  const quest = id ? getQuest(id) : undefined;

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const Icon = typeIcons[quest.taskType];
  const slotsLeft = getQuestSlotsLeft(quest);
  const questSubs = submissions.filter((s) => s.questId === quest.id);
  const approvedCount = questSubs.filter((s) => s.status === 'approved').length;
  const pendingCount = questSubs.filter((s) => s.status === 'pending').length;
  const rejectedCount = questSubs.filter((s) => s.status === 'rejected').length;

  return (
    <CampLayout>
      <div className="max-w-2xl mx-auto space-y-4 sm:space-y-6">
        {/* Preview Banner */}
        <div className="paper-card p-3 sm:p-4 flex items-center gap-3 border-2 border-sage/30">
          <Eye className="w-5 h-5 text-sage flex-shrink-0" />
          <div>
            <p className="text-sm font-heading font-semibold text-foreground">Client Preview</p>
            <p className="text-xs text-muted-foreground font-body">You are viewing this quest as its creator.</p>
          </div>
        </div>

        <div className="wood-card p-4 sm:p-6 md:p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 sm:p-3 rounded-xl bg-sage-light text-sage">
              <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-body text-muted-foreground uppercase tracking-wide">{quest.taskType} quest</span>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-heading font-bold text-foreground truncate">{quest.title}</h1>
            </div>
          </div>

          <p className="text-muted-foreground font-body mb-6 text-sm sm:text-base">{quest.description}</p>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-6">
            <div className="paper-card p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
              <Coins className="w-4 h-4 sm:w-5 sm:h-5 text-terracotta flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground font-body">Reward</p>
                <p className="font-heading font-bold text-foreground text-sm sm:text-base truncate">{quest.rewardPerSubmission} {quest.rewardTokenSymbol}</p>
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
          </div>

          {/* Submission Stats */}
          <div className="paper-card p-4 sm:p-5 space-y-3">
            <h3 className="font-heading font-bold text-foreground">Submission Stats</h3>
            <div className="grid grid-cols-4 gap-3 sm:gap-4 text-center">
              <div>
                <p className="text-xl sm:text-2xl font-heading font-bold text-foreground">{questSubs.length}</p>
                <p className="text-xs text-muted-foreground font-body">Total</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-heading font-bold text-sage">{approvedCount}</p>
                <p className="text-xs text-muted-foreground font-body">Approved</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-heading font-bold text-wood">{pendingCount}</p>
                <p className="text-xs text-muted-foreground font-body">Pending</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-heading font-bold text-terracotta">{rejectedCount}</p>
                <p className="text-xs text-muted-foreground font-body">Failed</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </CampLayout>
  );
}
