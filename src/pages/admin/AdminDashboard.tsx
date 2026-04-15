import CampLayout from '@/components/CampLayout';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useNavigate } from 'react-router-dom';
import { BarChart3, CheckCircle, Coins, FileText, AlertTriangle, Shield, XCircle, Loader2 } from 'lucide-react';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { adminStats, submissions, quests, fallbackModeEnabled, setFallbackModeEnabled, cancelPendingQuest } = useQuestArena();
  const pendingSubs = submissions.filter((s) => s.requiresFallbackReview);
  const [killQuestId, setKillQuestId] = useState<string | null>(null);
  const [processingKill, setProcessingKill] = useState(false);

  const killQuest = quests.find((q) => q.id === killQuestId);

  const handleKillQuest = async () => {
    if (!killQuestId) return;
    setProcessingKill(true);
    await cancelPendingQuest(killQuestId);
    setProcessingKill(false);
    setKillQuestId(null);
  };

  return (
    <CampLayout title="Admin Dashboard">
      <div className="space-y-4 sm:space-y-6">
        {/* Whitelist notice */}
        <div className="paper-card p-3 sm:p-4 flex items-center gap-3 border-2 border-sage/30">
          <Shield className="w-5 h-5 text-sage flex-shrink-0" />
          <div>
            <p className="text-sm font-heading font-semibold text-foreground">Admin Access</p>
            <p className="text-xs text-muted-foreground font-body">Only whitelisted identities can access this page.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <StatCard label="Total Quests" value={adminStats.totalQuests} icon={<FileText className="w-5 h-5" />} accent="sage" />
          <StatCard label="Submissions" value={adminStats.totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
          <StatCard label="Approval Rate" value={`${adminStats.approvalRate}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
          <StatCard label="Total Paid" value={`$${adminStats.totalPaidOut.toLocaleString()}`} icon={<Coins className="w-5 h-5" />} accent="wood" />
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-heading font-bold text-foreground">Platform Controls</h2>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => setFallbackModeEnabled(!fallbackModeEnabled)}
              className={fallbackModeEnabled ? 'btn-terracotta text-xs sm:text-sm py-2 px-3 sm:px-4' : 'btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4'}
            >
              <AlertTriangle className="w-4 h-4 mr-1 sm:mr-2" />
              Manual Review {fallbackModeEnabled ? 'On' : 'Off'}
            </button>
            <button onClick={() => navigate('/main/admin/queue')} className="btn-terracotta text-xs sm:text-sm py-2 px-3 sm:px-4">
              Queue ({pendingSubs.length})
            </button>
            <button className="btn-camp text-xs sm:text-sm py-2 px-3 sm:px-4 opacity-70" disabled>
              <Coins className="w-4 h-4 mr-1" /> Withdraw Fees
            </button>
          </div>
        </div>

        {/* All Quests — Admin can kill */}
        <div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-3">All Quests</h2>
          <div className="space-y-2 max-h-[500px] overflow-y-auto">
            {quests.map((q) => (
              <div key={q.id} className="paper-card p-3 sm:p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-heading font-semibold text-foreground text-sm truncate">{q.title}</p>
                  <p className="text-xs text-muted-foreground font-body">
                    {q.clientAddress.slice(0, 8)}... · {q.status}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className={`text-xs font-heading font-semibold px-2 py-1 rounded-md ${
                    q.status === 'active' ? 'bg-sage-light text-sage' : q.status === 'terminated' ? 'bg-terracotta-light text-terracotta' : 'bg-muted text-muted-foreground'
                  }`}>{q.status}</span>
                  {q.status !== 'terminated' && q.status !== 'completed' && (
                    <button
                      onClick={() => setKillQuestId(q.id)}
                      className="p-1.5 rounded-lg hover:bg-terracotta-light transition-colors"
                    >
                      <XCircle className="w-4 h-4 text-terracotta" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {quests.length === 0 && (
              <div className="paper-card p-8 text-center">
                <p className="text-muted-foreground font-body">No quests on the platform.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Kill Quest Dialog */}
      <Dialog open={!!killQuestId} onOpenChange={(o) => { if (!o) setKillQuestId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading text-terracotta">Terminate Quest</DialogTitle>
            <DialogDescription className="font-body">
              This will terminate "{killQuest?.title}" and refund the remaining budget to the creator. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button onClick={() => setKillQuestId(null)} className="btn-camp text-sm py-2 px-4">Cancel</button>
            <button onClick={handleKillQuest} disabled={processingKill} className="btn-terracotta text-sm py-2 px-4">
              {processingKill ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Terminate & Refund'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CampLayout>
  );
}
