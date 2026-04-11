import { useNavigate } from 'react-router-dom';
import { Camera, Video, Monitor, FileText, Users, Clock, Coins } from 'lucide-react';
import type { Quest } from '@/data/mockData';

const typeIcons = {
  photo: Camera,
  video: Video,
  screenshot: Monitor,
  text: FileText,
};

const typeLabels = {
  photo: 'Photo',
  video: 'Video',
  screenshot: 'Screenshot',
  text: 'Text',
};

export default function QuestCard({ quest, linkBase }: { quest: Quest; linkBase: string }) {
  const navigate = useNavigate();
  const Icon = typeIcons[quest.taskType];
  const slotsLeft = quest.maxParticipants - quest.currentParticipants;

  return (
    <button
      onClick={() => navigate(`${linkBase}/${quest.id}`)}
      className="wood-card p-5 text-left w-full hover:shadow-xl hover:-translate-y-1 active:translate-y-0 active:scale-[0.99] group"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-sage-light text-sage">
            <Icon className="w-4 h-4" />
          </div>
          <span className="text-xs font-body font-medium text-muted-foreground uppercase tracking-wide">
            {typeLabels[quest.taskType]}
          </span>
        </div>
        <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
          quest.status === 'active' ? 'bg-sage-light text-sage' : 'bg-muted text-muted-foreground'
        }`}>
          {quest.status}
        </span>
      </div>
      <h3 className="font-heading text-lg font-bold text-foreground mb-2 group-hover:text-sage transition-colors">
        {quest.title}
      </h3>
      <p className="text-sm text-muted-foreground font-body line-clamp-2 mb-4">
        {quest.description}
      </p>
      <div className="flex items-center gap-4 text-xs text-muted-foreground font-body">
        <span className="flex items-center gap-1">
          <Coins className="w-3.5 h-3.5 text-terracotta" />
          {quest.rewardPerSubmission} USDC
        </span>
        <span className="flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          {slotsLeft > 0 ? `${slotsLeft} slots left` : 'Full'}
        </span>
        <span className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" />
          {new Date(quest.endDate).toLocaleDateString()}
        </span>
      </div>
    </button>
  );
}
