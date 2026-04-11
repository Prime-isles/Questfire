import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress, type StableTokenSymbol, type TaskType } from '@/lib/quest-arena';
import { getSupportedStableTokens } from '@/lib/protocol/stable-tokens';

const taskTypes: { value: TaskType; label: string }[] = [
  { value: 'photo', label: 'Photo' },
  { value: 'video', label: 'Video' },
  { value: 'screenshot', label: 'Screenshot' },
  { value: 'text', label: 'Text' },
];

function toIsoDateTime(value: string) {
  return new Date(value).toISOString();
}

function fromIsoDateTime(value: string) {
  return value ? new Date(value).toISOString().slice(0, 16) : '';
}

export default function CreateQuest() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { createQuestDraft, updateQuestDraft, getQuest } = useQuestArena();
  const { address } = useWallet();
  const supportedTokens = getSupportedStableTokens();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [taskType, setTaskType] = useState<TaskType>('photo');
  const [rewardTokenSymbol, setRewardTokenSymbol] = useState<StableTokenSymbol>(supportedTokens[0]?.symbol ?? 'USDC');
  const [rewardPerSubmission, setRewardPerSubmission] = useState('25');
  const [maxParticipants, setMaxParticipants] = useState('100');
  const [maxAttemptsPerParticipant, setMaxAttemptsPerParticipant] = useState('1');
  const [textMinimumWords, setTextMinimumWords] = useState('0');
  const [textMaximumWords, setTextMaximumWords] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [totalBudget, setTotalBudget] = useState('2500');

  const questId = searchParams.get('questId');
  const editingQuest = questId ? getQuest(questId) : undefined;
  const isEditingDraft = editingQuest?.status === 'draft';

  useEffect(() => {
    if (!editingQuest || editingQuest.status !== 'draft') {
      return;
    }

    setTitle(editingQuest.title);
    setDescription(editingQuest.description);
    setTaskType(editingQuest.taskType);
    setRewardTokenSymbol(editingQuest.rewardTokenSymbol);
    setRewardPerSubmission(String(editingQuest.rewardPerSubmission));
    setMaxParticipants(String(editingQuest.maxParticipants));
    setMaxAttemptsPerParticipant(String(editingQuest.maxAttemptsPerParticipant));
    setTextMinimumWords(String(editingQuest.textMinimumWords ?? 0));
    setTextMaximumWords(editingQuest.textMaximumWords ? String(editingQuest.textMaximumWords) : '');
    setStartDate(fromIsoDateTime(editingQuest.startDate));
    setEndDate(fromIsoDateTime(editingQuest.endDate));
    setTotalBudget(String(editingQuest.totalBudget));
  }, [editingQuest]);

  const selectedToken = supportedTokens.find((token) => token.symbol === rewardTokenSymbol) ?? supportedTokens[0];

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedToken) {
      return;
    }

    setIsSubmitting(true);
    const input = {
      title,
      description,
      taskType,
      rewardTokenSymbol: selectedToken.symbol,
      rewardTokenAddress: selectedToken.address,
      rewardTokenDecimals: selectedToken.decimals,
      rewardPerSubmission,
      maxParticipants: Number(maxParticipants),
      maxAttemptsPerParticipant: Number(maxAttemptsPerParticipant),
      textMinimumWords: taskType === 'text' ? Number(textMinimumWords || '0') : undefined,
      textMaximumWords: taskType === 'text' && textMaximumWords ? Number(textMaximumWords) : undefined,
      startDate: toIsoDateTime(startDate),
      endDate: toIsoDateTime(endDate),
      totalBudget,
    };
    const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);
    const quest = isEditingDraft && editingQuest
      ? updateQuestDraft(editingQuest.id, input, clientAddress)
      : createQuestDraft(input, clientAddress);
    setIsSubmitting(false);
    navigate(`/client/fund?questId=${quest.id}`);
  };

  return (
    <CampLayout title={isEditingDraft ? 'Edit Draft Quest' : 'Create New Quest'}>
      <div className="max-w-2xl mx-auto">
        <form onSubmit={handleSubmit} className="wood-card p-6 md:p-8 space-y-6">
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Quest Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Share Your Quest Setup" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors" />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Description</label>
            <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the quest task in detail..." className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors resize-none" />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Task Type</label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {taskTypes.map((t) => (
                <label key={t.value} className="flex items-center gap-2 p-3 rounded-lg border-2 border-border bg-cream cursor-pointer hover:border-sage transition-colors has-[:checked]:border-sage has-[:checked]:bg-sage-light">
                  <input type="radio" name="taskType" value={t.value} checked={taskType === t.value} onChange={() => setTaskType(t.value)} required className="sr-only" />
                  <span className="text-sm font-body">{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Reward Token</label>
              <select value={rewardTokenSymbol} onChange={(e) => setRewardTokenSymbol(e.target.value as StableTokenSymbol)} className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors">
                {supportedTokens.map((token) => (
                  <option key={token.symbol} value={token.symbol}>{token.symbol}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Reward per Submission</label>
              <div className="relative">
                <input type="number" step="0.000001" required min={0.000001} value={rewardPerSubmission} onChange={(e) => setRewardPerSubmission(e.target.value)} placeholder="25" className="w-full px-4 py-3 pr-16 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">{selectedToken?.symbol ?? 'USDC'}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Max Participants</label>
              <input type="number" required min={1} value={maxParticipants} onChange={(e) => setMaxParticipants(e.target.value)} placeholder="100" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Retry Attempts</label>
              <input type="number" required min={1} value={maxAttemptsPerParticipant} onChange={(e) => setMaxAttemptsPerParticipant(e.target.value)} placeholder="1" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
          </div>

          {taskType === 'text' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Minimum Words</label>
                <input type="number" min={0} value={textMinimumWords} onChange={(e) => setTextMinimumWords(e.target.value)} placeholder="0" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
              </div>
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Maximum Words</label>
                <input type="number" min={0} value={textMaximumWords} onChange={(e) => setTextMaximumWords(e.target.value)} placeholder="Optional" className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Start Time</label>
              <input type="datetime-local" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">End Time</label>
              <input type="datetime-local" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Total Budget</label>
            <div className="relative">
              <input type="number" step="0.000001" required min={0.000001} value={totalBudget} onChange={(e) => setTotalBudget(e.target.value)} placeholder="2500" className="w-full px-4 py-3 pr-16 rounded-lg border-2 border-border bg-cream font-body text-foreground focus:outline-none focus:border-sage transition-colors" />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">{selectedToken?.symbol ?? 'USDC'}</span>
            </div>
          </div>

          <button type="submit" disabled={isSubmitting} className="btn-camp w-full">
            {isSubmitting ? (isEditingDraft ? 'Saving Draft...' : 'Creating Quest...') : (isEditingDraft ? 'Save Draft and Continue ->' : 'Continue to Fund Budget ->')}
          </button>
        </form>
      </div>
    </CampLayout>
  );
}
