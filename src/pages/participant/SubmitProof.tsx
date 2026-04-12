import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_PARTICIPANT_ADDRESS, getAttemptSummary, resolveActorAddress } from '@/lib/quest-arena';
import { Loader2 } from 'lucide-react';

export default function SubmitProof() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getQuest, submitSubmission, submissions } = useQuestArena();
  const { address } = useWallet();
  const quest = id ? getQuest(id) : undefined;
  const [url, setUrl] = useState('');
  const [textProof, setTextProof] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const attempts = getAttemptSummary(quest, submissions, participantAddress);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    await submitSubmission({
      questId: quest.id,
      participantAddress,
      evidence: quest.taskType === 'text'
        ? {
            type: 'text',
            text: textProof,
          }
        : {
            type: quest.taskType,
            url,
          },
    });
    await new Promise((r) => setTimeout(r, 400));
    setIsSubmitting(false);
    navigate('/participant/dashboard');
  };

  return (
    <CampLayout title={`Submit: ${quest.title}`}>
      <div className="max-w-lg mx-auto">
        <form onSubmit={handleSubmit} className="wood-card p-6 md:p-8 space-y-6">
          <div className="paper-card p-4">
            <p className="text-sm text-muted-foreground font-body">
              Task Type: <span className="font-heading font-semibold text-foreground capitalize">{quest.taskType}</span>
            </p>
            <p className="text-sm text-muted-foreground font-body">
              Reward: <span className="font-heading font-semibold text-terracotta">{quest.rewardPerSubmission} {quest.rewardTokenSymbol}</span>
            </p>
            <p className="text-sm text-muted-foreground font-body">
              Attempts Remaining: <span className="font-heading font-semibold text-foreground">{attempts.remainingAttempts}</span>
            </p>
            {quest.taskType === 'text' && (
              <p className="text-sm text-muted-foreground font-body">
                Word Rules: <span className="font-heading font-semibold text-foreground">{quest.textMinimumWords ?? 0}{quest.textMaximumWords ? `-${quest.textMaximumWords}` : '+'} words</span>
              </p>
            )}
            <p className="text-sm text-muted-foreground font-body">
              Window: <span className="font-heading font-semibold text-foreground">{new Date(quest.startDate).toLocaleString()} to {new Date(quest.endDate).toLocaleString()}</span>
            </p>
          </div>

          {quest.taskType === 'text' ? (
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Your Submission</label>
              <textarea
                required
                rows={6}
                value={textProof}
                onChange={(e) => setTextProof(e.target.value)}
                placeholder="Write your submission here..."
                className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors resize-none"
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Public URL</label>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={
                  quest.taskType === 'url'
                    ? 'https://x.com/...'
                    : quest.taskType === 'image'
                      ? 'https://.../image.jpg'
                      : 'https://.../video.mp4'
                }
                className="w-full px-4 py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors"
              />
            </div>
          )}

          <button type="submit" disabled={isSubmitting} className="btn-camp w-full">
            {isSubmitting ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</>
            ) : (
              'Submit Proof'
            )}
          </button>
        </form>
      </div>
    </CampLayout>
  );
}
