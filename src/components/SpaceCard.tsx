import { useNavigate } from 'react-router-dom';
import { Pin, Users } from 'lucide-react';
import type { Space } from '@/lib/types/platform';

interface SpaceCardProps {
  space: Space;
  isPinned?: boolean;
  onPin?: () => void;
}

export default function SpaceCard({ space, isPinned, onPin }: SpaceCardProps) {
  const navigate = useNavigate();

  return (
    <button
      onClick={() => navigate(`/client/space/${space.id}`)}
      className="wood-card p-4 text-left w-full hover:shadow-xl hover:-translate-y-1 active:translate-y-0 active:scale-[0.99] group"
    >
      <div className="flex items-start gap-3">
        <img
          src={space.logoUrl || `https://api.dicebear.com/7.x/shapes/svg?seed=${space.name}`}
          alt={space.name}
          className="w-12 h-12 rounded-xl object-cover border border-border flex-shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-heading text-base font-bold text-foreground truncate group-hover:text-sage transition-colors">
              {space.name}
            </h3>
            <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
              space.plan === 'pro' ? 'bg-terracotta-light text-terracotta' : 'bg-muted text-muted-foreground'
            }`}>
              {space.plan === 'pro' ? 'Pro' : 'Free'}
            </span>
          </div>
          <p className="text-xs text-muted-foreground font-body line-clamp-2 mb-2">{space.introduction}</p>
          <div className="flex items-center gap-3 text-xs text-muted-foreground font-body">
            <span className="flex items-center gap-1">
              <Users className="w-3 h-3" />
              {space.members.length} members
            </span>
            <span className="flex items-center gap-1 flex-wrap">
              {space.categories.length > 0 ? (
                <>
                  {space.categories.slice(0, 3).map((cat) => (
                    <span key={cat} className="px-1.5 py-0.5 rounded bg-muted text-xs">{cat}</span>
                  ))}
                  {space.categories.length > 3 && (
                    <span className="text-muted-foreground">+{space.categories.length - 3}</span>
                  )}
                </>
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-muted text-xs">No categories</span>
              )}
            </span>
          </div>
        </div>
        {onPin && (
          <button
            onClick={(e) => { e.stopPropagation(); onPin(); }}
            className={`p-1.5 rounded-lg transition-colors ${isPinned ? 'text-terracotta' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Pin className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>
    </button>
  );
}
