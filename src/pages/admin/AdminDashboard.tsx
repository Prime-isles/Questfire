import CampLayout from '@/components/CampLayout';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { BarChart3, CheckCircle, Coins, FileText, AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { adminStats, submissions, fallbackModeEnabled, setFallbackModeEnabled } = useQuestArena();
  const pendingSubs = submissions.filter((s) => s.requiresFallbackReview);

  return (
    <CampLayout title="Admin Overview">
      <div className="space-y-4 sm:space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <StatCard label="Total Quests" value={adminStats.totalQuests} icon={<FileText className="w-5 h-5" />} accent="sage" />
          <StatCard label="Submissions" value={adminStats.totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
          <StatCard label="Approval Rate" value={`${adminStats.approvalRate}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
          <StatCard label="Total Paid" value={`$${adminStats.totalPaidOut.toLocaleString()}`} icon={<Coins className="w-5 h-5" />} accent="wood" />
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-heading font-bold text-foreground">Pending Review</h2>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => setFallbackModeEnabled(!fallbackModeEnabled)}
              className={fallbackModeEnabled ? 'btn-terracotta text-xs sm:text-sm py-2 px-3 sm:px-4' : 'btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4'}
            >
              <AlertTriangle className="w-4 h-4 mr-1 sm:mr-2" />
              Manual Review {fallbackModeEnabled ? 'On' : 'Off'}
            </button>
            <button onClick={() => navigate('/main/admin/queue')} className="btn-terracotta text-xs sm:text-sm py-2 px-3 sm:px-4">
              <AlertTriangle className="w-4 h-4 mr-1 sm:mr-2" />
              Queue ({pendingSubs.length})
            </button>
          </div>
        </div>

        <div className={`paper-card p-4 ${fallbackModeEnabled ? 'border-terracotta/40 bg-terracotta-light/40' : ''}`}>
          <p className="text-sm font-body text-muted-foreground">
            Manual review is <span className="font-heading font-semibold text-foreground">{fallbackModeEnabled ? 'enabled' : 'disabled'}</span>.
            {fallbackModeEnabled
              ? ' Clients can review flagged submissions for their own quests.'
              : ' Automated verification is the primary review path.'}
          </p>
        </div>

        <div className="space-y-3">
          {pendingSubs.map((s) => (
            <div key={s.id} className="paper-card p-3 sm:p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-heading font-semibold text-foreground text-sm sm:text-base truncate">{s.questTitle}</p>
                <p className="text-xs text-muted-foreground font-body truncate">
                  {s.participantAddress} · {new Date(s.submittedAt).toLocaleDateString()}
                </p>
              </div>
              <span className="text-xs font-body px-2 py-1 rounded-md bg-muted text-muted-foreground capitalize flex-shrink-0">
                {s.validationStage}
              </span>
            </div>
          ))}
        </div>
      </div>
    </CampLayout>
  );
}
