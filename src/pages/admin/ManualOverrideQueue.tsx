import { useState } from 'react';
import CampLayout from '@/components/CampLayout';
import ValidationPipeline from '@/components/ValidationPipeline';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { describeSubmissionEvidence } from '@/lib/quest-arena';
import { CheckCircle, XCircle, Loader2 } from 'lucide-react';

export default function ManualOverrideQueue() {
  const [decisions, setDecisions] = useState<Record<string, 'approved' | 'rejected'>>({});
  const [processing, setProcessing] = useState<string | null>(null);
  const { submissions, reviewSubmission, fallbackModeEnabled, getQuest } = useQuestArena();

  const pendingSubs = submissions.filter((s) => s.requiresFallbackReview);

  const handleDecision = async (id: string, decision: 'approved' | 'rejected') => {
    setProcessing(id);
    await new Promise((r) => setTimeout(r, 400));
    await reviewSubmission(id, decision, { actorType: 'operator' });
    setDecisions((prev) => ({ ...prev, [id]: decision }));
    setProcessing(null);
  };

  return (
    <CampLayout title="Manual Override Queue">
      <div className="max-w-2xl mx-auto space-y-4">
        {!fallbackModeEnabled && (
          <div className="paper-card p-4">
            <p className="text-sm font-body text-muted-foreground">
              Creator-led review is active even when fallback mode is off. Fallback mode only controls AI escalations.
            </p>
          </div>
        )}

        {pendingSubs.map((s) => {
          const quest = getQuest(s.questId);
          const decided = decisions[s.id];
          return (
            <div key={s.id} className="wood-card p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-heading text-lg font-bold text-foreground">{s.questTitle}</h3>
                  <p className="text-xs text-muted-foreground font-body">
                    From: {s.participantAddress} · {new Date(s.submittedAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="text-sm font-heading font-semibold text-terracotta">{s.reward} {s.rewardTokenSymbol}</span>
              </div>

              <ValidationPipeline
                stage={s.validationStage}
                status={s.status}
                reviewMethod={quest?.reviewMethod}
                requiresFallbackReview={s.requiresFallbackReview}
              />

              <div className="paper-card p-3">
                <p className="text-xs text-muted-foreground font-body">Evidence: <span className="text-foreground">{describeSubmissionEvidence(s.evidence)}</span></p>
              </div>

              {decided ? (
                <div className={`flex items-center gap-2 p-3 rounded-lg ${decided === 'approved' ? 'bg-sage-light text-sage' : 'bg-terracotta-light text-terracotta'}`}>
                  {decided === 'approved' ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                  <span className="font-heading font-semibold capitalize">{decided}</span>
                </div>
              ) : (
                <div className="flex gap-3">
                  <button
                    onClick={() => handleDecision(s.id, 'approved')}
                    disabled={processing === s.id}
                    className="btn-camp flex-1 text-sm py-2"
                  >
                    {processing === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle className="w-4 h-4 mr-1" /> Approve</>}
                  </button>
                  <button
                    onClick={() => handleDecision(s.id, 'rejected')}
                    disabled={processing === s.id}
                    className="btn-terracotta flex-1 text-sm py-2"
                  >
                    {processing === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><XCircle className="w-4 h-4 mr-1" /> Reject</>}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {pendingSubs.length === 0 && (
          <div className="paper-card p-10 text-center">
            <p className="text-muted-foreground font-body">No pending submissions to review.</p>
          </div>
        )}
      </div>
    </CampLayout>
  );
}
