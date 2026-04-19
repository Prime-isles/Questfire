import { useState, useRef } from 'react';
import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useQuestFireSpacesByIds } from '@/hooks/use-questfire-registry';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, DEFAULT_PARTICIPANT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { QUEST_TRACKS, type QuestTrack } from '@/lib/types/platform';
import { Search, ChevronLeft, ChevronRight, Wallet } from 'lucide-react';

const filters: { value: QuestTrack | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...QUEST_TRACKS.map((t) => ({ value: t, label: t })),
];

export default function QuestFeed() {
  const [filter, setFilter] = useState<QuestTrack | 'all'>('all');
  const [search, setSearch] = useState('');
  const { quests: allQuests, submissions, campaigns } = useQuestArena();
  const { address, isConnected, connect, isConnecting } = useWallet();
  const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);
  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const sponsoredScrollRef = useRef<HTMLDivElement>(null);

  const quests = allQuests
    .filter((q) => {
      if (q.status !== 'active') return false;
      if (q.clientAddress === clientAddress) return false;

      const userSubs = submissions.filter(
        (s) => s.questId === q.id && s.participantAddress === participantAddress,
      );
      const hasClaimed = userSubs.some((s) => s.status === 'approved' && s.payoutStatus === 'paid');
      if (hasClaimed) return false;
      return true;
    })
    .filter((q) => filter === 'all' || q.track === filter)
    .filter((q) => q.title.toLowerCase().includes(search.toLowerCase()));

  const { spaces } = useQuestFireSpacesByIds(
    quests
      .map((quest) => quest.spaceId)
      .filter((spaceId): spaceId is string => Boolean(spaceId)),
  );
  const campaignsById = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const spacesById = new Map(spaces.map((space) => [space.id, space]));
  const proSpaceIds = new Set(
    spaces
      .filter((space) => space.plan === 'pro')
      .map((space) => space.id),
  );
  const sponsoredQuests = quests
    .filter((quest) => Boolean(quest.spaceId) && proSpaceIds.has(quest.spaceId!))
    .slice(0, 4);
  const regularQuests = quests;

  const getQuestVisual = (quest: typeof quests[number]) => {
    const campaign = quest.campaignId ? campaignsById.get(quest.campaignId) : undefined;
    if (campaign?.logoUrl) {
      return {
        imageUrl: campaign.logoUrl,
        imageAlt: campaign.name,
        imageLabel: campaign.name,
      };
    }

    const space = quest.spaceId ? spacesById.get(quest.spaceId) : undefined;
    if (space?.logoUrl) {
      return {
        imageUrl: space.logoUrl,
        imageAlt: space.name,
        imageLabel: space.name,
      };
    }

    return {};
  };

  const scrollSponsored = (dir: 'left' | 'right') => {
    sponsoredScrollRef.current?.scrollBy({ left: dir === 'left' ? -300 : 300, behavior: 'smooth' });
  };

  if (!isConnected) {
    return (
      <CampLayout title="Discover Quests">
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <Wallet className="w-12 h-12 text-sage mx-auto" />
          <h2 className="font-heading text-xl font-bold text-foreground">Connect Your Wallet</h2>
          <p className="text-sm text-muted-foreground font-body">Connect your wallet to discover and participate in quests.</p>
          <button onClick={connect} disabled={isConnecting} className="btn-camp">
            <Wallet className="w-4 h-4 mr-2" />
            {isConnecting ? 'Connecting...' : 'Connect Wallet'}
          </button>
        </div>
      </CampLayout>
    );
  }

  return (
    <CampLayout title="Discover Quests">
      <div className="space-y-4 sm:space-y-6">
        {sponsoredQuests.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base sm:text-lg font-heading font-bold text-foreground">Featured</h2>
                <p className="text-xs text-muted-foreground font-body mt-0.5">Pro spaces only</p>
              </div>
              <div className="flex gap-1">
                <button onClick={() => scrollSponsored('left')} className="p-1.5 rounded-lg hover:bg-muted transition-colors">
                  <ChevronLeft className="w-4 h-4 text-muted-foreground" />
                </button>
                <button onClick={() => scrollSponsored('right')} className="p-1.5 rounded-lg hover:bg-muted transition-colors">
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
            </div>
            <div
              ref={sponsoredScrollRef}
              className="flex gap-4 overflow-x-auto scrollbar-hide pb-2 -mx-1 px-1"
              style={{ scrollSnapType: 'x mandatory' }}
            >
              {sponsoredQuests.map((q) => (
                <div key={q.id} className="flex-shrink-0 w-72 sm:w-80" style={{ scrollSnapAlign: 'start' }}>
                  <QuestCard
                    quest={q}
                    linkBase="/participant/quest"
                    {...getQuestVisual(q)}
                  />
                </div>
              ))}
            </div>
            <div className="border-t border-border mt-4" />
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search quests..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors"
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          {filters.slice(0, 12).map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-body whitespace-nowrap transition-colors ${
                filter === f.value ? 'bg-sage text-primary-foreground font-semibold' : 'bg-cream border border-border text-muted-foreground hover:border-sage'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          {regularQuests.map((q) => (
            <QuestCard
              key={q.id}
              quest={q}
              linkBase="/participant/quest"
              {...getQuestVisual(q)}
            />
          ))}
        </div>

        {regularQuests.length === 0 && (
          <div className="paper-card p-10 text-center">
            <p className="text-muted-foreground font-body">No quests found. Try adjusting your filters.</p>
          </div>
        )}
      </div>
    </CampLayout>
  );
}
