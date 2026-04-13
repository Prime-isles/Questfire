import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress, type StableTokenSymbol, type TaskType } from '@/lib/quest-arena';
import { getSupportedStableTokens } from '@/lib/protocol/stable-tokens';
import { PlusCircle, X, Layers } from 'lucide-react';

const taskTypes: { value: TaskType; label: string }[] = [
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Video' },
  { value: 'url', label: 'URL' },
  { value: 'text', label: 'Text' },
];

interface SubTask {
  id: string;
  title: string;
  description: string;
  taskType: TaskType;
}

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
  const [taskType, setTaskType] = useState<TaskType>('image');
  const [rewardTokenSymbol, setRewardTokenSymbol] = useState<StableTokenSymbol>(supportedTokens[0]?.symbol ?? 'USDC');
  const [rewardPerSubmission, setRewardPerSubmission] = useState('25');
  const [maxParticipants, setMaxParticipants] = useState('100');
  const [maxAttemptsPerParticipant, setMaxAttemptsPerParticipant] = useState('1');
  const [textMinimumWords, setTextMinimumWords] = useState('0');
  const [textMaximumWords, setTextMaximumWords] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [totalBudget, setTotalBudget] = useState('2500');

  // Group quest state
  const [isGroupQuest, setIsGroupQuest] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [subTasks, setSubTasks] = useState<SubTask[]>([]);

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

  const addSubTask = () => {
    setSubTasks([...subTasks, {
      id: `st_${Math.random().toString(36).slice(2, 8)}`,
      title: '',
      description: '',
      taskType: 'url',
    }]);
  };

  const updateSubTask = (id: string, field: keyof SubTask, value: string) => {
    setSubTasks(subTasks.map((st) =>
      st.id === id ? { ...st, [field]: value } : st
    ));
  };

  const removeSubTask = (id: string) => {
    setSubTasks(subTasks.filter((st) => st.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedToken) {
      return;
    }

    setIsSubmitting(true);
    const input = {
      title: isGroupQuest && groupName ? `[${groupName}] ${title}` : title,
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

    if (isGroupQuest && subTasks.length > 0) {
      // Create the main quest first
      const mainQuest = isEditingDraft && editingQuest
        ? updateQuestDraft(editingQuest.id, input, clientAddress)
        : createQuestDraft(input, clientAddress);

      // Create sub-task quests linked by group name
      const rewardPerSubTask = String(Number(rewardPerSubmission) / (subTasks.length + 1));
      for (const st of subTasks) {
        createQuestDraft({
          ...input,
          title: `[${groupName}] ${st.title}`,
          description: st.description || description,
          taskType: st.taskType,
          rewardPerSubmission: rewardPerSubTask,
          totalBudget: String(Number(totalBudget) / (subTasks.length + 1)),
        }, clientAddress);
      }

      setIsSubmitting(false);
      navigate(`/client/fund?questId=${mainQuest.id}`);
    } else {
      const quest = isEditingDraft && editingQuest
        ? updateQuestDraft(editingQuest.id, input, clientAddress)
        : createQuestDraft(input, clientAddress);
      setIsSubmitting(false);
      navigate(`/client/fund?questId=${quest.id}`);
    }
  };

  const inputClass = "w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm sm:text-base";

  return (
    <CampLayout title={isEditingDraft ? 'Edit Draft Quest' : 'Create New Quest'}>
      <div className="max-w-2xl mx-auto">
        <form onSubmit={handleSubmit} className="wood-card p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
          {/* Quest Type Toggle */}
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-2">Quest Mode</label>
            <div className="grid grid-cols-2 gap-2">
              <label className={`flex items-center gap-2 p-3 rounded-lg border-2 cursor-pointer transition-colors ${!isGroupQuest ? 'border-sage bg-sage-light' : 'border-border bg-cream hover:border-sage'}`}>
                <input type="radio" name="questMode" checked={!isGroupQuest} onChange={() => setIsGroupQuest(false)} className="sr-only" />
                <span className="text-sm font-body font-medium">Single Quest</span>
              </label>
              <label className={`flex items-center gap-2 p-3 rounded-lg border-2 cursor-pointer transition-colors ${isGroupQuest ? 'border-sage bg-sage-light' : 'border-border bg-cream hover:border-sage'}`}>
                <input type="radio" name="questMode" checked={isGroupQuest} onChange={() => setIsGroupQuest(true)} className="sr-only" />
                <Layers className="w-4 h-4" />
                <span className="text-sm font-body font-medium">Quest Group</span>
              </label>
            </div>
          </div>

          {isGroupQuest && (
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Group Name</label>
              <input
                type="text"
                required={isGroupQuest}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Arc Summer Campaign"
                className={inputClass}
              />
              <p className="text-xs text-muted-foreground font-body mt-1">All quests in this group share a single campaign identity and reward pool.</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Quest Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Share Your Quest Setup" className={inputClass} />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Description</label>
            <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the quest task in detail..." className={`${inputClass} resize-none`} />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Task Type</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {taskTypes.map((t) => (
                <label key={t.value} className="flex items-center gap-2 p-2.5 sm:p-3 rounded-lg border-2 border-border bg-cream cursor-pointer hover:border-sage transition-colors has-[:checked]:border-sage has-[:checked]:bg-sage-light">
                  <input type="radio" name="taskType" value={t.value} checked={taskType === t.value} onChange={() => setTaskType(t.value)} required className="sr-only" />
                  <span className="text-sm font-body">{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Reward Token</label>
              <select value={rewardTokenSymbol} onChange={(e) => setRewardTokenSymbol(e.target.value as StableTokenSymbol)} className={inputClass}>
                {supportedTokens.map((token) => (
                  <option key={token.symbol} value={token.symbol}>{token.symbol}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Reward per Submission</label>
              <div className="relative">
                <input type="number" step="0.000001" required min={0.000001} value={rewardPerSubmission} onChange={(e) => setRewardPerSubmission(e.target.value)} placeholder="25" className={`${inputClass} pr-14`} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">{selectedToken?.symbol ?? 'USDC'}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Max Participants</label>
              <input type="number" required min={1} value={maxParticipants} onChange={(e) => setMaxParticipants(e.target.value)} placeholder="100" className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Retry Attempts</label>
              <input type="number" required min={1} value={maxAttemptsPerParticipant} onChange={(e) => setMaxAttemptsPerParticipant(e.target.value)} placeholder="1" className={inputClass} />
            </div>
          </div>

          {taskType === 'text' && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Minimum Words</label>
                <input type="number" min={0} value={textMinimumWords} onChange={(e) => setTextMinimumWords(e.target.value)} placeholder="0" className={inputClass} />
              </div>
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Maximum Words</label>
                <input type="number" min={0} value={textMaximumWords} onChange={(e) => setTextMaximumWords(e.target.value)} placeholder="Optional" className={inputClass} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Start Time</label>
              <input type="datetime-local" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">End Time</label>
              <input type="datetime-local" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Total Budget</label>
            <div className="relative">
              <input type="number" step="0.000001" required min={0.000001} value={totalBudget} onChange={(e) => setTotalBudget(e.target.value)} placeholder="2500" className={`${inputClass} pr-14`} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">{selectedToken?.symbol ?? 'USDC'}</span>
            </div>
          </div>

          {/* Group Quest Sub-Tasks */}
          {isGroupQuest && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-heading font-semibold text-foreground">Sub-Tasks</label>
                <button type="button" onClick={addSubTask} className="btn-camp text-xs py-1.5 px-3">
                  <PlusCircle className="w-3.5 h-3.5 mr-1" /> Add Task
                </button>
              </div>
              <p className="text-xs text-muted-foreground font-body">
                Each sub-task becomes a separate quest linked to this group. Participants must complete all tasks to earn the full reward.
              </p>
              {subTasks.map((st, idx) => (
                <div key={st.id} className="paper-card p-3 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-heading font-semibold text-muted-foreground">Task {idx + 2}</span>
                    <button type="button" onClick={() => removeSubTask(st.id)} className="p-1 rounded hover:bg-muted transition-colors">
                      <X className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={st.title}
                    onChange={(e) => updateSubTask(st.id, 'title', e.target.value)}
                    placeholder="Sub-task title, e.g. Repost this tweet"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={st.description}
                    onChange={(e) => updateSubTask(st.id, 'description', e.target.value)}
                    placeholder="Optional description"
                    className={inputClass}
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {taskTypes.map((t) => (
                      <label key={t.value} className={`flex items-center gap-1 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${st.taskType === t.value ? 'border-sage bg-sage-light' : 'border-border bg-cream'}`}>
                        <input type="radio" name={`subTaskType-${st.id}`} checked={st.taskType === t.value} onChange={() => updateSubTask(st.id, 'taskType', t.value)} className="sr-only" />
                        {t.label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <button type="submit" disabled={isSubmitting} className="btn-camp w-full">
            {isSubmitting ? (isEditingDraft ? 'Saving Draft...' : 'Creating Quest...') : (isEditingDraft ? 'Save Draft and Continue ->' : 'Continue to Fund Budget ->')}
          </button>
        </form>
      </div>
    </CampLayout>
  );
}
