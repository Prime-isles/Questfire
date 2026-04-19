import { Check, X, Loader2, Circle } from 'lucide-react';
import type { ReviewMethod } from '@/lib/types/platform';
import type { ValidationStage, SubmissionStatus } from '@/lib/quest-arena';

interface Props {
  stage: ValidationStage;
  status: SubmissionStatus;
  reviewMethod?: ReviewMethod;
  requiresFallbackReview?: boolean;
}

function getStages(
  reviewMethod: ReviewMethod = 'automated',
  requiresFallbackReview = false,
  stage: ValidationStage = 'deterministic',
) {
  if (reviewMethod === 'manual') {
    return [
      { key: 'deterministic', label: 'Format Checks' },
      { key: 'manual', label: 'Creator Review' },
      { key: 'decision', label: 'Decision' },
    ] satisfies { key: ValidationStage; label: string }[];
  }

  if (reviewMethod === 'both' || requiresFallbackReview || stage === 'manual') {
    return [
      { key: 'deterministic', label: 'Format Checks' },
      { key: 'ai', label: 'AI Validation' },
      { key: 'manual', label: 'Creator Review' },
      { key: 'decision', label: 'Decision' },
    ] satisfies { key: ValidationStage; label: string }[];
  }

  return [
    { key: 'deterministic', label: 'Format Checks' },
    { key: 'ai', label: 'AI Validation' },
    { key: 'decision', label: 'Decision' },
  ] satisfies { key: ValidationStage; label: string }[];
}

export default function ValidationPipeline({ stage, status, reviewMethod = 'automated', requiresFallbackReview = false }: Props) {
  const stages = getStages(reviewMethod, requiresFallbackReview, stage);
  const stageIndex = stages.findIndex((s) => s.key === stage);

  return (
    <div className="flex items-center gap-1 flex-wrap">
      {stages.map((s, i) => {
        let state: 'completed' | 'active' | 'pending' | 'rejected' = 'pending';
        if (i < stageIndex) state = 'completed';
        else if (i === stageIndex) {
          if (status === 'rejected') state = 'rejected';
          else if (status === 'approved') state = 'completed';
          else state = 'active';
        }

        return (
          <div key={s.key} className="flex items-center gap-1">
            <div className={`pipeline-step ${state}`}>
              {state === 'completed' && <Check className="w-3.5 h-3.5" />}
              {state === 'active' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {state === 'pending' && <Circle className="w-3.5 h-3.5" />}
              {state === 'rejected' && <X className="w-3.5 h-3.5" />}
              <span className="text-xs">{s.label}</span>
            </div>
            {i < stages.length - 1 && (
              <div className={`w-4 h-0.5 ${i < stageIndex ? 'bg-sage' : 'bg-muted'}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}
