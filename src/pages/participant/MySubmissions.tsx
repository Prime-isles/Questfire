import CampLayout from '@/components/CampLayout';
import ValidationPipeline from '@/components/ValidationPipeline';
import { mockSubmissions } from '@/data/mockData';
import { CheckCircle, XCircle, Clock, Coins } from 'lucide-react';

const statusIcon = {
  approved: <CheckCircle className="w-5 h-5 text-sage" />,
  rejected: <XCircle className="w-5 h-5 text-terracotta" />,
  pending: <Clock className="w-5 h-5 text-wood" />,
};

const payoutLabel = {
  pending: 'Awaiting',
  processing: 'Processing',
  paid: 'Paid',
  'n/a': '—',
};

export default function MySubmissions() {
  const subs = mockSubmissions.filter((s) => s.participantAddress === '0xabcd...1234');

  return (
    <CampLayout title="My Submissions">
      <div className="space-y-4 max-w-2xl mx-auto">
        {subs.map((s) => (
          <div key={s.id} className="wood-card p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-body">{new Date(s.submittedAt).toLocaleDateString()}</p>
                <h3 className="font-heading text-lg font-bold text-foreground">{s.questTitle}</h3>
              </div>
              <div className="flex items-center gap-2">
                {statusIcon[s.status]}
                <span className={`text-sm font-heading font-semibold capitalize ${
                  s.status === 'approved' ? 'text-sage' : s.status === 'rejected' ? 'text-terracotta' : 'text-wood'
                }`}>{s.status}</span>
              </div>
            </div>

            <ValidationPipeline stage={s.validationStage} status={s.status} />

            {s.status === 'approved' && (
              <div className="paper-card p-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-terracotta" />
                  <span className="text-sm font-body text-foreground">Reward: <span className="font-heading font-bold">{s.reward} USDC</span></span>
                </div>
                <span className={`text-xs font-body px-2 py-1 rounded-md ${
                  s.payoutStatus === 'paid' ? 'bg-sage-light text-sage' : 'bg-muted text-muted-foreground'
                }`}>
                  {payoutLabel[s.payoutStatus]}
                  {s.payoutEta && s.payoutStatus === 'processing' && ` · ETA ${new Date(s.payoutEta).toLocaleDateString()}`}
                </span>
              </div>
            )}

            {s.status === 'rejected' && s.rejectionReason && (
              <div className="bg-terracotta-light rounded-lg p-3">
                <p className="text-sm text-terracotta font-body">
                  <span className="font-heading font-semibold">Reason: </span>{s.rejectionReason}
                </p>
              </div>
            )}
          </div>
        ))}

        {subs.length === 0 && (
          <div className="paper-card p-10 text-center">
            <p className="text-muted-foreground font-body">No submissions yet. Start completing quests!</p>
          </div>
        )}
      </div>
    </CampLayout>
  );
}
