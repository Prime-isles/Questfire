import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';

export default function PastQuests() {
  const { quests, submissions } = useQuestArena();
  const { address } = useWallet();
  const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);

  const pastQuests = quests.filter(
    (q) => q.clientAddress === clientAddress && !q.spaceId && (q.status === 'completed' || q.status === 'terminated')
  );

  return (
    <CampLayout title="Past Quests">
      <div className="max-w-4xl mx-auto">
        {pastQuests.length === 0 ? (
          <div className="paper-card p-10 text-center">
            <p className="text-muted-foreground font-body">No completed or ended quests yet.</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {pastQuests.map((q) => (
              <QuestCard key={q.id} quest={q} linkBase="/client/quest-preview" />
            ))}
          </div>
        )}
      </div>
    </CampLayout>
  );
}
