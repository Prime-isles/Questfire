import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { toast } from '@/components/ui/sonner';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { useQuestFireIdentity, useQuestFireSpace } from '@/hooks/use-questfire-registry';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress, type StableTokenSymbol } from '@/lib/quest-arena';
import { getSupportedStableTokens } from '@/lib/protocol/stable-tokens';
import { QUEST_TRACKS, type QuestCondition, type QuestTrack, type ReviewMethod } from '@/lib/types/platform';
import { PlusCircle, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type TaskType = 'image' | 'url' | 'text';

const taskTypes: { value: TaskType; label: string }[] = [
  { value: 'image', label: 'Image' },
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
  const { createQuestDraft, updateQuestDraft, getQuest, getCampaign } = useQuestArena();
  const { address } = useWallet();
  const { identity } = useQuestFireIdentity();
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

  // V2 fields
  const [track, setTrack] = useState<QuestTrack | ''>('');
  const [reviewMethod, setReviewMethod] = useState<ReviewMethod>('manual');
  const [subTasks, setSubTasks] = useState<SubTask[]>([]);
  const [condition, setCondition] = useState<'complete_all' | 'complete_n'>('complete_all');
  const [conditionN, setConditionN] = useState('1');
  const [trackPickerOpen, setTrackPickerOpen] = useState(false);

  const questId = searchParams.get('questId');
  const spaceId = searchParams.get('spaceId');
  const campaignId = searchParams.get('campaignId');
  const editingQuest = questId ? getQuest(questId) : undefined;
  const { space } = useQuestFireSpace(spaceId ?? undefined);
  const campaign = campaignId ? getCampaign(campaignId) : undefined;
  const isEditingDraft = editingQuest?.status === 'draft';
  const isCampaignQuest = Boolean(campaignId);

  useEffect(() => {
    if (!editingQuest || editingQuest.status !== 'draft') return;
    setTitle(editingQuest.title);
    setDescription(editingQuest.description);
    setTaskType(editingQuest.taskType === 'video' ? 'url' : editingQuest.taskType as TaskType);
    setRewardTokenSymbol(editingQuest.rewardTokenSymbol);
    setRewardPerSubmission(String(editingQuest.rewardPerSubmission));
    setMaxParticipants(String(editingQuest.maxParticipants));
    setMaxAttemptsPerParticipant(String(editingQuest.maxAttemptsPerParticipant));
    setTextMinimumWords(String(editingQuest.textMinimumWords ?? 0));
    setTextMaximumWords(editingQuest.textMaximumWords ? String(editingQuest.textMaximumWords) : '');
    setStartDate(fromIsoDateTime(editingQuest.startDate));
    setEndDate(fromIsoDateTime(editingQuest.endDate));
    setTotalBudget(String(editingQuest.totalBudget));
    setTrack(editingQuest.track ?? '');
    setReviewMethod(editingQuest.reviewMethod);
    setSubTasks(editingQuest.subTasks);
    setCondition(editingQuest.completionCondition?.type ?? 'complete_all');
    setConditionN(String(editingQuest.completionCondition?.requiredCount ?? 1));
  }, [editingQuest]);

  useEffect(() => {
    if (!campaign || isEditingDraft) {
      return;
    }

    setRewardTokenSymbol(campaign.rewardTokenSymbol);
    setTotalBudget(String(campaign.budgetRemaining));
    setStartDate(fromIsoDateTime(campaign.startDate));
    setEndDate(fromIsoDateTime(campaign.endDate));
  }, [campaign, isEditingDraft]);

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
    if (!selectedToken) return;
    if (!identity) {
      toast.error('Create an Arc identity before creating quests.');
      return;
    }
    if (spaceId && !space) {
      toast.error('The selected space could not be loaded from the registry.');
      return;
    }
    if (isCampaignQuest && !campaign) {
      toast.error('The selected campaign could not be loaded.');
      return;
    }
    if (isCampaignQuest && campaign.status !== 'active') {
      toast.error('Campaign quests can only be registered after the campaign has been funded on Arc.');
      return;
    }
    if (isCampaignQuest && campaign.spaceId !== spaceId) {
      toast.error('Campaign and space ownership are out of sync.');
      return;
    }
    if (reviewMethod !== 'manual' && !track) {
      toast.error('Select a quest track before using automated review.');
      return;
    }
    if (subTasks.some((subTask) => !subTask.title.trim())) {
      toast.error('Every sub-task needs a title.');
      return;
    }

    setIsSubmitting(true);
    const normalizedSubTasks = subTasks.map((subTask) => ({
      ...subTask,
      title: subTask.title.trim(),
      description: subTask.description.trim(),
    })).filter((subTask) => subTask.title.length > 0);
    const completionCondition: QuestCondition | undefined = normalizedSubTasks.length > 0
      ? (
          condition === 'complete_n'
            ? { type: 'complete_n', requiredCount: Number(conditionN) }
            : { type: 'complete_all' }
        )
      : undefined;
    const input = {
      ownerIdentityId: identity.id,
      spaceId: spaceId ?? undefined,
      campaignId: campaignId ?? undefined,
      title,
      description,
      taskType,
      track: track || undefined,
      reviewMethod,
      subTasks: normalizedSubTasks,
      completionCondition,
      rewardTokenSymbol: (campaign?.rewardTokenSymbol ?? selectedToken.symbol),
      rewardTokenAddress: (campaign?.rewardTokenAddress ?? selectedToken.address),
      rewardTokenDecimals: (campaign?.rewardTokenDecimals ?? selectedToken.decimals),
      rewardPerSubmission,
      maxParticipants: Number(maxParticipants),
      maxAttemptsPerParticipant: Number(maxAttemptsPerParticipant),
      textMinimumWords: taskType === 'text' ? Number(textMinimumWords || '0') : undefined,
      textMaximumWords: taskType === 'text' && textMaximumWords ? Number(textMaximumWords) : undefined,
      startDate: toIsoDateTime(startDate),
      endDate: toIsoDateTime(endDate),
      totalBudget: isCampaignQuest ? '0' : totalBudget,
    };
    const clientAddress = resolveActorAddress(address, DEFAULT_CLIENT_ADDRESS);

    const quest = isEditingDraft && editingQuest
      ? updateQuestDraft(editingQuest.id, input, clientAddress)
      : createQuestDraft(input, clientAddress);
    setIsSubmitting(false);
    navigate(`/client/fund?questId=${quest.id}`);
  };

  const inputClass = "w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm sm:text-base";

  return (
    <CampLayout title={isEditingDraft ? 'Edit Draft Quest' : 'Create New Quest'}>
      <div className="max-w-2xl mx-auto">
        <form onSubmit={handleSubmit} className="wood-card p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
          {spaceId && (
            <div className="paper-card p-3 flex items-center gap-2 border border-sage/30">
              <span className="text-xs font-body text-muted-foreground">Creating quest for space</span>
              <span className="badge-wooden text-xs">{space?.name ?? spaceId}</span>
            </div>
          )}
          {campaign && (
            <div className="paper-card p-3 flex items-center gap-2 border border-terracotta/30">
              <span className="text-xs font-body text-muted-foreground">Linked campaign</span>
              <span className="badge-wooden text-xs">{campaign.name}</span>
            </div>
          )}

          {/* Review Method */}
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-2">Review Method</label>
            <div className="grid grid-cols-3 gap-2">
              {(['manual', 'automated', 'both'] as ReviewMethod[]).map((method) => (
                <label
                  key={method}
                  className={`flex items-center justify-center p-2.5 rounded-lg border-2 cursor-pointer transition-colors text-sm font-body capitalize ${
                    reviewMethod === method ? 'border-sage bg-sage-light font-semibold' : 'border-border bg-cream hover:border-sage'
                  }`}
                >
                  <input type="radio" name="reviewMethod" value={method} checked={reviewMethod === method} onChange={() => setReviewMethod(method)} className="sr-only" />
                  {method}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground font-body">
              {reviewMethod === 'manual'
                ? 'Submissions go to the quest creator for approval first. After that, Questfire backend materializes the approval on Arc.'
                : reviewMethod === 'both'
                  ? 'GenLayer evaluates first. If human judgment is still needed, the quest creator finishes the review.'
                  : 'GenLayer evaluates first. The creator does not review unless the submission is escalated.'}
            </p>
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Quest Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Bridge Assets to Arc Network" className={inputClass} />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Description</label>
            <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the quest task in detail..." className={`${inputClass} resize-none`} />
          </div>

          {/* Track Selection */}
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Quest Track</label>
            <button type="button" onClick={() => setTrackPickerOpen(true)} className={`${inputClass} text-left`}>
              {track || 'Select a track...'}
            </button>
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Task Type</label>
            <div className="grid grid-cols-3 gap-2">
              {taskTypes.map((t) => (
                <label key={t.value} className={`flex items-center justify-center gap-2 p-2.5 sm:p-3 rounded-lg border-2 border-border bg-cream cursor-pointer hover:border-sage transition-colors has-[:checked]:border-sage has-[:checked]:bg-sage-light`}>
                  <input type="radio" name="taskType" value={t.value} checked={taskType === t.value} onChange={() => setTaskType(t.value)} required className="sr-only" />
                  <span className="text-sm font-body">{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Reward Token</label>
              <select
                value={rewardTokenSymbol}
                onChange={(e) => setRewardTokenSymbol(e.target.value as StableTokenSymbol)}
                className={inputClass}
                disabled={isCampaignQuest}
              >
                {supportedTokens.map((token) => (
                  <option key={token.symbol} value={token.symbol}>{token.symbol}</option>
                ))}
              </select>
              {isCampaignQuest && (
                <p className="text-xs text-muted-foreground font-body mt-1">
                  Campaign quests inherit the campaign token and do not choose a separate reward token.
                </p>
              )}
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
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Target Winners</label>
              <input type="number" required min={1} value={maxParticipants} onChange={(e) => setMaxParticipants(e.target.value)} placeholder="100" className={inputClass} />
              <p className="text-xs text-muted-foreground font-body mt-1">
                Used for reward planning. It does not stop new submissions by itself.
              </p>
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
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">
              {isCampaignQuest ? 'Campaign Budget Source' : 'Total Budget'}
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.000001"
                required
                min={isCampaignQuest ? 0 : 0.000001}
                value={isCampaignQuest ? String(campaign?.budgetRemaining ?? 0) : totalBudget}
                onChange={(e) => setTotalBudget(e.target.value)}
                placeholder="2500"
                className={`${inputClass} pr-14`}
                disabled={isCampaignQuest}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">
                {campaign?.rewardTokenSymbol ?? selectedToken?.symbol ?? 'USDC'}
              </span>
            </div>
            {isCampaignQuest && (
              <p className="text-xs text-muted-foreground font-body mt-1">
                This quest inherits funding from the campaign pool. The next step only registers the quest on Arc.
              </p>
            )}
          </div>

          {/* Sub-Tasks */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-heading font-semibold text-foreground">Sub-Tasks <span className="text-xs text-muted-foreground font-normal">(optional)</span></label>
              <button type="button" onClick={addSubTask} className="btn-camp text-xs py-1.5 px-3">
                <PlusCircle className="w-3.5 h-3.5 mr-1" /> Add Sub-Task
              </button>
            </div>
            {subTasks.length > 0 && (
              <p className="text-xs text-muted-foreground font-body">
                Sub-tasks are tied to this quest. Participants must meet the completion condition to earn the reward.
              </p>
            )}
            {subTasks.map((st, idx) => (
              <div key={st.id} className="paper-card p-3 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-heading font-semibold text-muted-foreground">Sub-Task {idx + 1}</span>
                  <button type="button" onClick={() => removeSubTask(st.id)} className="p-1 rounded hover:bg-muted transition-colors">
                    <X className="w-4 h-4 text-muted-foreground" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={st.title}
                  onChange={(e) => updateSubTask(st.id, 'title', e.target.value)}
                  placeholder="Sub-task title"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={st.description}
                  onChange={(e) => updateSubTask(st.id, 'description', e.target.value)}
                  placeholder="Optional description"
                  className={inputClass}
                />
                <div className="grid grid-cols-3 gap-2">
                  {taskTypes.map((t) => (
                    <label key={t.value} className={`flex items-center justify-center gap-1 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${st.taskType === t.value ? 'border-sage bg-sage-light' : 'border-border bg-cream'}`}>
                      <input type="radio" name={`subTaskType-${st.id}`} checked={st.taskType === t.value} onChange={() => updateSubTask(st.id, 'taskType', t.value)} className="sr-only" />
                      {t.label}
                    </label>
                  ))}
                </div>
              </div>
            ))}

            {/* Condition setter */}
            {subTasks.length > 0 && (
              <div className="paper-card p-3 space-y-2">
                <label className="block text-xs font-heading font-semibold text-foreground">Completion Condition</label>
                <div className="flex gap-2">
                  <label className={`flex-1 p-2 rounded-lg border text-xs text-center cursor-pointer transition-colors ${condition === 'complete_all' ? 'border-sage bg-sage-light font-semibold' : 'border-border bg-cream'}`}>
                    <input type="radio" name="condition" checked={condition === 'complete_all'} onChange={() => setCondition('complete_all')} className="sr-only" />
                    Complete All
                  </label>
                  <label className={`flex-1 p-2 rounded-lg border text-xs text-center cursor-pointer transition-colors ${condition === 'complete_n' ? 'border-sage bg-sage-light font-semibold' : 'border-border bg-cream'}`}>
                    <input type="radio" name="condition" checked={condition === 'complete_n'} onChange={() => setCondition('complete_n')} className="sr-only" />
                    Complete N of {subTasks.length + 1}
                  </label>
                </div>
                {condition === 'complete_n' && (
                  <input
                    type="number"
                    min={1}
                    max={subTasks.length + 1}
                    value={conditionN}
                    onChange={(e) => setConditionN(e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder={`How many tasks? (1-${subTasks.length + 1})`}
                  />
                )}
              </div>
            )}
          </div>

          <button type="submit" disabled={isSubmitting} className="btn-camp w-full">
            {isSubmitting ? (isEditingDraft ? 'Saving Draft...' : 'Creating Quest...') : (isEditingDraft ? 'Save Draft and Continue →' : 'Continue to Fund Budget →')}
          </button>
        </form>

        {/* Track Picker Dialog */}
        <Dialog open={trackPickerOpen} onOpenChange={setTrackPickerOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-heading">Select Quest Track</DialogTitle>
            </DialogHeader>
            <div className="flex flex-wrap gap-2 max-h-80 overflow-y-auto">
              {QUEST_TRACKS.map((t) => (
                <button
                  key={t}
                  onClick={() => { setTrack(t); setTrackPickerOpen(false); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-body transition-colors ${
                    track === t ? 'bg-sage text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </CampLayout>
  );
}
