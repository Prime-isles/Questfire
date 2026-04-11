import { useParams, useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { mockQuests } from '@/data/mockData';
import { Camera, Video, Monitor, FileText, Users, Clock, Coins, Calendar } from 'lucide-react';

const typeIcons = { photo: Camera, video: Video, screenshot: Monitor, text: FileText };

export default function QuestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const quest = mockQuests.find((q) => q.id === id);

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const Icon = typeIcons[quest.taskType];
  const slotsLeft = quest.maxParticipants - quest.currentParticipants;

  return (
    <CampLayout>
      <div className="max-w-2xl mx-auto space-y-6">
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
                <p className="font-heading font-bold text-foreground">{quest.rewardPerSubmission} USDC</p>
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
                <p className="font-heading font-bold text-foreground">{new Date(quest.startDate).toLocaleDateString()}</p>
              </div>
            </div>
            <div className="paper-card p-4 flex items-center gap-3">
              <Clock className="w-5 h-5 text-wood" />
              <div>
                <p className="text-xs text-muted-foreground font-body">Deadline</p>
                <p className="font-heading font-bold text-foreground">{new Date(quest.endDate).toLocaleDateString()}</p>
              </div>
            </div>
          </div>

          {quest.status === 'active' && slotsLeft > 0 ? (
            <button onClick={() => navigate(`/participant/submit/${quest.id}`)} className="btn-camp w-full">
              Submit Proof →
            </button>
          ) : (
            <div className="text-center py-3 rounded-lg bg-muted text-muted-foreground font-body text-sm">
              {slotsLeft === 0 ? 'Quest is full' : 'Quest is not active'}
            </div>
          )}
        </div>
      </div>
    </CampLayout>
  );
}
