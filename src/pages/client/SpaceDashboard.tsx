import { useParams, useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { PlusCircle, Settings, Users, UserPlus, Crown, LogOut } from 'lucide-react';

/**
 * Space Dashboard — UI shell
 * Shows space info, quests, campaigns, and member management
 */
export default function SpaceDashboard() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Placeholder space data — will be wired to context later
  const space = {
    id: id ?? 'unknown',
    name: 'Sample Space',
    introduction: 'A sample space for QuestFire quests.',
    logoUrl: `https://api.dicebear.com/7.x/shapes/svg?seed=${id}`,
    plan: 'pro' as const,
    categories: ['DeFi', 'Web3'],
    members: [
      { name: 'Creator', role: 'creator' },
      { name: 'Moderator 1', role: 'moderator' },
    ],
  };

  return (
    <CampLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Space Header */}
        <div className="wood-card p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <img
              src={space.logoUrl}
              alt={space.name}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-border"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h1 className="text-xl sm:text-2xl font-heading font-bold text-foreground truncate">{space.name}</h1>
                <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
                  space.plan === 'pro' ? 'bg-terracotta-light text-terracotta' : 'bg-muted text-muted-foreground'
                }`}>
                  {space.plan === 'pro' ? 'Pro' : 'Free'}
                </span>
              </div>
              <p className="text-sm text-muted-foreground font-body mb-3">{space.introduction}</p>
              <div className="flex flex-wrap gap-1.5">
                {space.categories.map((cat) => (
                  <span key={cat} className="px-2 py-0.5 rounded bg-sage-light text-sage text-xs font-body">{cat}</span>
                ))}
              </div>
            </div>
            <button
              onClick={() => {/* open edit space modal */}}
              className="p-2 rounded-lg hover:bg-muted transition-colors flex-shrink-0"
            >
              <Settings className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => navigate(`/client/create?spaceId=${space.id}`)}
            className="btn-camp text-sm py-2 px-4"
          >
            <PlusCircle className="w-4 h-4 mr-2" /> New Quest
          </button>
          {space.plan === 'pro' && (
            <button
              onClick={() => navigate(`/client/campaign/create?spaceId=${space.id}`)}
              className="btn-terracotta text-sm py-2 px-4"
            >
              <Crown className="w-4 h-4 mr-2" /> New Campaign
            </button>
          )}
          <button className="btn-camp text-sm py-2 px-4 opacity-80">
            <UserPlus className="w-4 h-4 mr-2" /> Invite Member
          </button>
        </div>

        {/* Quests Section */}
        <div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-4">Active Quests</h2>
          <div className="paper-card p-8 text-center">
            <p className="text-muted-foreground font-body">No active quests in this space. Create one to get started.</p>
          </div>
        </div>

        {/* Campaigns Section (Pro only) */}
        {space.plan === 'pro' && (
          <div>
            <h2 className="text-lg font-heading font-bold text-foreground mb-4">Campaigns</h2>
            <div className="paper-card p-8 text-center">
              <p className="text-muted-foreground font-body">No campaigns yet. Create a campaign to run long-term quest programs.</p>
            </div>
          </div>
        )}

        {/* Members */}
        <div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-4">
            <Users className="w-5 h-5 inline mr-2" />
            Members
          </h2>
          <div className="space-y-2">
            {space.members.map((m, i) => (
              <div key={i} className="paper-card p-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-sage-light flex items-center justify-center">
                    <span className="text-xs font-heading font-bold text-sage">{m.name[0]}</span>
                  </div>
                  <div>
                    <p className="text-sm font-heading font-semibold text-foreground">{m.name}</p>
                    <p className="text-xs text-muted-foreground font-body capitalize">{m.role}</p>
                  </div>
                </div>
                {m.role === 'moderator' && (
                  <button className="p-1.5 rounded-lg hover:bg-terracotta-light transition-colors">
                    <LogOut className="w-4 h-4 text-terracotta" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </CampLayout>
  );
}
