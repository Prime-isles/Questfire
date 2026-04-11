import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import type { TaskType } from '@/data/mockData';

const taskTypes: { value: TaskType; label: string }[] = [
  { value: 'photo', label: '📷 Photo' },
  { value: 'video', label: '🎥 Video' },
  { value: 'screenshot', label: '🖥️ Screenshot' },
  { value: 'text', label: '✍️ Text' },
];

export default function CreateQuest() {
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    await new Promise((r) => setTimeout(r, 1500));
    setIsSubmitting(false);
    navigate('/client/fund');
  };

  return (
    <CampLayout title="Create New Quest">
      <div className="max-w-2xl mx-auto">
        <form onSubmit={handleSubmit} className="wood-card p-6 md:p-8 space-y-6">
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Quest Title</label>
            <input type="text" required placeholder="e.g. Share Your Camp Setup" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors" />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Description</label>
            <textarea required rows={4} placeholder="Describe the quest task in detail..." className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors resize-none" />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Task Type</label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {taskTypes.map((t) => (
                <label key={t.value} className="flex items-center gap-2 p-3 rounded-lg border-2 border-border bg-cream cursor-pointer hover:border-sage transition-colors has-[:checked]:border-sage has-[:checked]:bg-sage-light">
                  <input type="radio" name="taskType" value={t.value} required className="sr-only" />
                  <span className="text-sm font-body">{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Reward per Submission</label>
              <div className="relative">
                <input type="number" required min={1} placeholder="25" className="w-full px-4 py-3 pr-16 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">USDC</span>
              </div>
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Max Participants</label>
              <input type="number" required min={1} placeholder="100" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Start Date</label>
              <input type="date" required className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">End Date</label>
              <input type="date" required className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Total Budget</label>
            <div className="relative">
              <input type="number" required min={1} placeholder="2500" className="w-full px-4 py-3 pr-16 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">USDC</span>
            </div>
          </div>

          <button type="submit" disabled={isSubmitting} className="btn-camp w-full">
            {isSubmitting ? 'Creating Quest...' : 'Continue to Fund Budget →'}
          </button>
        </form>
      </div>
    </CampLayout>
  );
}
