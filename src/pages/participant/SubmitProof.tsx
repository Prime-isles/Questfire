import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { appEnv } from '@/lib/env';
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
  const [note, setNote] = useState('');
  const [transactionHash, setTransactionHash] = useState('');
  const [imageUrlsText, setImageUrlsText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!quest) {
    return <CampLayout title="Quest Not Found"><p className="text-muted-foreground font-body">This quest doesn't exist.</p></CampLayout>;
  }

  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const attempts = getAttemptSummary(quest, submissions, participantAddress);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const imageUrls = imageUrlsText
      .split('\n')
      .map((value) => value.trim())
      .filter(Boolean);

    await submitSubmission({
      questId: quest.id,
      participantAddress,
      evidence: quest.taskType === 'text'
        ? {
            type: 'text',
            text: textProof,
            note: note || undefined,
            url: url || undefined,
            transactionHash: transactionHash || undefined,
            chainId: transactionHash ? appEnv.arc.chainId : undefined,
          }
        : {
            type: quest.taskType,
            url: url || undefined,
            text: textProof || undefined,
            note: note || undefined,
            imageUrls: imageUrls.length > 0 ? imageUrls : undefined,
            transactionHash: transactionHash || undefined,
            chainId: transactionHash ? appEnv.arc.chainId : undefined,
          },
    });
    await new Promise((r) => setTimeout(r, 400));
    setIsSubmitting(false);
    navigate('/participant/dashboard');
  };

  const inputClass = 'w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm sm:text-base';

  return (
    <CampLayout title={`Submit: ${quest.title}`}>
      <div className="max-w-lg mx-auto">
        <form onSubmit={handleSubmit} className="wood-card p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
          <div className="paper-card p-3 sm:p-4 space-y-1">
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
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">
              {quest.taskType === 'text' ? 'Your Submission' : 'Context / Notes'}
            </label>
            <textarea
              required={quest.taskType === 'text'}
              rows={quest.taskType === 'text' ? 6 : 4}
              value={quest.taskType === 'text' ? textProof : note}
              onChange={(e) => quest.taskType === 'text' ? setTextProof(e.target.value) : setNote(e.target.value)}
              placeholder={quest.taskType === 'text' ? 'Write your submission here...' : 'Add any useful context for the verifier.'}
              className={`${inputClass} resize-none`}
            />
          </div>

          {quest.taskType !== 'text' && (
            <>
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Public URL</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={quest.taskType === 'image' ? 'https://example.com/proof-or-post' : 'https://example.com/post-or-page'}
                  className={inputClass}
                />
              </div>

              {quest.taskType === 'image' && (
                <div>
                  <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Image URLs</label>
                  <textarea
                    rows={4}
                    value={imageUrlsText}
                    onChange={(e) => setImageUrlsText(e.target.value)}
                    placeholder={'https://example.com/image-1.png\nhttps://example.com/image-2.png'}
                    className={`${inputClass} resize-none`}
                  />
                  <p className="mt-1 text-xs text-muted-foreground font-body">One public image URL per line.</p>
                </div>
              )}

              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Arc Transaction Hash</label>
                <input
                  type="text"
                  value={transactionHash}
                  onChange={(e) => setTransactionHash(e.target.value)}
                  placeholder="0x..."
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-muted-foreground font-body">Use this for onchain quests or when the proof is easier to verify from Arc directly.</p>
              </div>
            </>
          )}

          {quest.taskType === 'text' && (
            <>
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Optional Public URL</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/supporting-proof"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Optional Arc Transaction Hash</label>
                <input
                  type="text"
                  value={transactionHash}
                  onChange={(e) => setTransactionHash(e.target.value)}
                  placeholder="0x..."
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1.5">Optional Note</label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Anything else the verifier should know."
                  className={`${inputClass} resize-none`}
                />
              </div>
            </>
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
