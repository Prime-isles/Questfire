import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { Coins, Layers, PlusCircle, Wallet } from 'lucide-react';

export default function CampaignDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getCampaign, quests } = useQuestArena();
  const campaign = id ? getCampaign(id) : undefined;
  const campaignQuests = useMemo(
    () => quests.filter((quest) => quest.campaignId === id),
    [id, quests],
  );

  if (!campaign) {
    return (
      <CampLayout title="Campaign Not Found">
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <p className="text-sm text-muted-foreground font-body">This campaign does not exist in the current QuestFire state.</p>
          <button onClick={() => navigate('/client')} className="btn-camp">Back to Dashboard</button>
        </div>
      </CampLayout>
    );
  }

  return (
    <CampLayout title={campaign.name}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="wood-card p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <img
              src={campaign.logoUrl || `https://api.dicebear.com/7.x/shapes/svg?seed=${campaign.id}`}
              alt={campaign.name}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-border"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h1 className="text-xl sm:text-2xl font-heading font-bold text-foreground truncate">{campaign.name}</h1>
                <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
                  campaign.status === 'active' ? 'bg-sage-light text-sage' : 'bg-muted text-muted-foreground'
                }`}>
                  {campaign.status}
                </span>
              </div>
              <p className="text-sm text-muted-foreground font-body mb-3">{campaign.description}</p>
              <div className="flex flex-wrap gap-4 text-xs text-muted-foreground font-body">
                <span className="flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 text-terracotta" />
                  {campaign.budgetRemaining} / {campaign.totalBudget} {campaign.rewardTokenSymbol}
                </span>
                <span className="flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5" />
                  Space #{campaign.spaceId}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => navigate(`/client/create?spaceId=${campaign.spaceId}&campaignId=${campaign.id}`)}
            className="btn-camp text-sm py-2 px-4"
            disabled={campaign.status !== 'active'}
          >
            <PlusCircle className="w-4 h-4 mr-2" /> New Campaign Quest
          </button>
          <button
            onClick={() => navigate(`/client/space/${campaign.spaceId}`)}
            className="btn-camp text-sm py-2 px-4 opacity-80"
          >
            <Layers className="w-4 h-4 mr-2" /> Back to Space
          </button>
        </div>
        {campaign.status !== 'active' && (
          <p className="text-sm text-muted-foreground font-body">
            Fund the campaign on Arc before creating child quests that inherit its budget.
          </p>
        )}

        <div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-4">Campaign Quests</h2>
          {campaignQuests.length === 0 ? (
            <div className="paper-card p-8 text-center">
              <p className="text-muted-foreground font-body">No child quests yet. Create one to start using the campaign budget.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {campaignQuests.map((quest) => (
                <QuestCard
                  key={quest.id}
                  quest={quest}
                  linkBase="/client/quest"
                  linkTo={quest.status === 'draft' ? `/client/fund?questId=${quest.id}` : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </CampLayout>
  );
}
