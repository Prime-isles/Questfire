import { useState } from 'react';
import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import type { TaskType } from '@/lib/quest-arena';
import { Search } from 'lucide-react';

const filters: { value: TaskType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'photo', label: '📷 Photo' },
  { value: 'video', label: '🎥 Video' },
  { value: 'screenshot', label: '🖥️ Screenshot' },
  { value: 'text', label: '✍️ Text' },
];

export default function QuestFeed() {
  const [filter, setFilter] = useState<TaskType | 'all'>('all');
  const [search, setSearch] = useState('');
  const { quests: allQuests } = useQuestArena();

  const quests = allQuests
    .filter((q) => q.status === 'active')
    .filter((q) => filter === 'all' || q.taskType === filter)
    .filter((q) => q.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <CampLayout title="Discover Quests">
      <div className="space-y-6">
        {/* Search + Filters */}
        <div className="flex flex-col md:flex-row gap-3">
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
          <div className="flex gap-2 flex-wrap">
            {filters.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={`px-3 py-2 rounded-lg text-sm font-body transition-colors ${
                  filter === f.value ? 'bg-sage text-primary-foreground font-semibold' : 'bg-cream border border-border text-muted-foreground hover:border-sage'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quest Grid */}
        <div className="grid md:grid-cols-2 gap-4">
          {quests.map((q) => (
            <QuestCard key={q.id} quest={q} linkBase="/participant/quest" />
          ))}
        </div>

        {quests.length === 0 && (
          <div className="paper-card p-10 text-center">
            <p className="text-muted-foreground font-body">No quests found. Try adjusting your filters.</p>
          </div>
        )}
      </div>
    </CampLayout>
  );
}
