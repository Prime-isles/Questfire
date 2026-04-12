import { useParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { Camera, Video, Monitor, FileText, Users, Clock, Coins, Calendar, Eye } from 'lucide-react';

const typeIcons = { photo: Camera, video: Video, screenshot: Monitor, text: FileText };

export default function ClientQuestPreview() {
  const { id } = useParams();
  const { getQuest, submissions } = useQuestArena();
  const quest = id ? getQuest(id) : undefined;

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const Icon = typeIcons[quest.taskType];
  const slotsLeft = quest.maxParticipants - quest.currentParticipants;
  const questSubs = submissions.filter((s) => s.questId === quest.id);
  const approvedCount = questSubs.filter((s) => s.status === 'approved').length;
  const pendingCount = questSubs.filter((s) => s.status === 'pending').length;

  return (
    <CampLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Preview Banner */}
        <div className="paper-card p-4 flex items-center gap-3 border-2 border-sage/30">
          <Eye className="w-5 h-5 text-sage" />
          <div>
            <p className="text-sm font-heading font-semibold text-foreground">Client Preview</p>
            <p className="text-xs text-muted-foreground font-body">You are viewing this quest as its creator. Participation is not available.</p>
          </div>
        </div>

        <div className="wood-card p-6 md:p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 rounded-xl bg-sage-light text-sage">
              <Icon className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-body text-muted-foreground uppercase tracking-wide">{quest.taskType} Quest</span>
              <h1 className="text-2xl md:text-3xl font-heading font-bold text-foreground">{quest.title}</h1>
            </div>
          </div>

          <p className="text-muted-foreground font-body mb-6">{quest.description}</p>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="paper-card p-4 flex items-center gap-3">
              <Coins className="w-5 h-5 text-terracotta" />
              <div>
                <p className="text-xs text-muted-foreground font-body">Reward</p>
                <p className="font-heading font-bold text-foreground">{quest.rewardPerSubmission} {quest.rewardTokenSymbol}</p>
              </div>
            </div>
            <div className="paper-card p-4 flex items-center gap-3">
              <Users className="w-5 h-5 text-sage" />
              <div>
                <p className="text-xs text-muted-foreground font-body">Slots Left</p>
                <p className="font-heading font-bold text-foreground">{slotsLeft} / {quest.maxParticipants}</p>
              </div>
            </div>
            <div className="paper-card p-4 flex items-center gap-3">
              <Calendar className="w-5 h-5 text-pink" />
              <div>
                <p className="text-xs text-muted-foreground font-body">Start</p>
                <p className="font-heading font-bold text-foreground">{new Date(quest.startDate).toLocaleString()}</p>
              </div>
            </div>
            <div className="paper-card p-4 flex items-center gap-3">
              <Clock className="w-5 h-5 text-wood" />
              <div>
                <p className="text-xs text-muted-foreground font-body">Deadline</p>
                <p className="font-heading font-bold text-foreground">{new Date(quest.endDate).toLocaleString()}</p>
              </div>
            </div>
          </div>

          {/* Submission Stats - Client view */}
          <div className="paper-card p-5 space-y-3">
            <h3 className="font-heading font-bold text-foreground">Submission Stats</h3>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-heading font-bold text-foreground">{questSubs.length}</p>
                <p className="text-xs text-muted-foreground font-body">Total</p>
              </div>
              <div>
                <p className="text-2xl font-heading font-bold text-sage">{approvedCount}</p>
                <p className="text-xs text-muted-foreground font-body">Approved</p>
              </div>
              <div>
                <p className="text-2xl font-heading font-bold text-terracotta">{pendingCount}</p>
                <p className="text-xs text-muted-foreground font-body">Pending</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </CampLayout>
  );
}
