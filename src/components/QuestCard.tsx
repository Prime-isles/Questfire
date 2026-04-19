import { useNavigate } from 'react-router-dom';
import { ImageIcon, Video, Link2, FileText, Users, Clock, Coins } from 'lucide-react';
import { getQuestSlotsLeft, type Quest } from '@/lib/quest-arena';

const typeIcons = {
  image: ImageIcon,
  video: Video,
  url: Link2,
  text: FileText,
};

const typeLabels = {
  image: 'Image',
  video: 'Video',
  url: 'URL',
  text: 'Text',
};

const statusLabels: Record<Quest['status'], string> = {
  draft: 'Draft',
  pending_approval: 'Pending',
  scheduled: 'Scheduled',
  active: 'Active',
  completed: 'Completed',
  terminated: 'Ended',
};

export default function QuestCard({
  quest,
  linkBase,
  linkTo,
  extraActions,
  imageUrl,
  imageAlt,
  imageLabel,
}: {
  quest: Quest;
  linkBase: string;
  linkTo?: string;
  extraActions?: React.ReactNode;
  imageUrl?: string;
  imageAlt?: string;
  imageLabel?: string;
}) {
  const navigate = useNavigate();
  const Icon = typeIcons[quest.taskType];
  const slotsLeft = getQuestSlotsLeft(quest);

  return (
    <button
      onClick={() => navigate(linkTo ?? `${linkBase}/${quest.id}`)}
      className="wood-card p-4 sm:p-5 text-left w-full hover:shadow-xl hover:-translate-y-1 active:translate-y-0 active:scale-[0.99] group"
    >
      {imageUrl && (
        <div className="relative mb-4 overflow-hidden rounded-xl border border-border bg-muted">
          <img
            src={imageUrl}
            alt={imageAlt ?? quest.title}
            className="h-32 w-full object-cover"
          />
          {imageLabel && (
            <span className="absolute left-2 top-2 rounded-md bg-background/85 px-2 py-1 text-[11px] font-heading font-semibold text-foreground backdrop-blur">
              {imageLabel}
            </span>
          )}
        </div>
      )}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 sm:p-2 rounded-lg bg-sage-light text-sage">
            <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
          <span className="text-xs font-body font-medium text-muted-foreground uppercase tracking-wide">
            {typeLabels[quest.taskType]}
          </span>
        </div>
        <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
          quest.status === 'active'
            ? 'bg-sage-light text-sage'
            : quest.status === 'pending_approval'
              ? 'bg-pink-light text-pink'
              : quest.status === 'draft'
                ? 'bg-muted text-muted-foreground'
                : quest.status === 'terminated'
                  ? 'bg-terracotta-light text-terracotta'
                  : 'bg-muted text-muted-foreground'
        }`}>
          {statusLabels[quest.status]}
        </span>
      </div>
      <h3 className="font-heading text-base sm:text-lg font-bold text-foreground mb-2 group-hover:text-sage transition-colors truncate">
        {quest.title}
      </h3>
      <p className="text-sm text-muted-foreground font-body line-clamp-2 mb-3 sm:mb-4">
        {quest.description}
      </p>
      {(quest.track || quest.campaignId) && (
        <div className="flex items-center gap-2 flex-wrap mb-3">
          {quest.track && (
            <span className="px-2 py-0.5 rounded bg-sage-light text-sage text-xs font-body">
              {quest.track}
            </span>
          )}
          {quest.campaignId && (
            <span className="px-2 py-0.5 rounded bg-terracotta-light text-terracotta text-xs font-body">
              Campaign Quest
            </span>
          )}
        </div>
      )}
      <div className="flex items-center gap-3 sm:gap-4 text-xs text-muted-foreground font-body flex-wrap">
        <span className="flex items-center gap-1">
          <Coins className="w-3.5 h-3.5 text-terracotta" />
          {quest.rewardPerSubmission} {quest.rewardTokenSymbol}
        </span>
        <span className="flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          {slotsLeft} slots left
        </span>
        <span className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" />
          {new Date(quest.endDate).toLocaleDateString()}
        </span>
      </div>
      {extraActions && (
        <div className="flex items-center gap-2 mt-3 sm:mt-4 pt-3 border-t border-border flex-wrap">
          {extraActions}
        </div>
      )}
    </button>
  );
}
