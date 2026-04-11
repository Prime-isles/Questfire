import CampLayout from '@/components/CampLayout';
import StatCard from '@/components/StatCard';
import { adminStats, mockSubmissions } from '@/data/mockData';
import { BarChart3, CheckCircle, Coins, FileText, AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const pendingSubs = mockSubmissions.filter((s) => s.status === 'pending');

  return (
    <CampLayout title="Admin Overview">
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="Total Quests" value={adminStats.totalQuests} icon={<FileText className="w-5 h-5" />} accent="sage" />
          <StatCard label="Submissions" value={adminStats.totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
          <StatCard label="Approval Rate" value={`${adminStats.approvalRate}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
          <StatCard label="Total Paid" value={`$${adminStats.totalPaidOut.toLocaleString()}`} icon={<Coins className="w-5 h-5" />} accent="wood" />
        </div>

        <div className="flex items-center justify-between">
          <h2 className="text-xl font-heading font-bold text-foreground">Pending Review</h2>
          <button onClick={() => navigate('/admin/queue')} className="btn-terracotta text-sm py-2 px-4">
            <AlertTriangle className="w-4 h-4 mr-2" />
            Override Queue ({adminStats.pendingReview})
          </button>
        </div>

        <div className="space-y-3">
          {pendingSubs.map((s) => (
            <div key={s.id} className="paper-card p-4 flex items-center justify-between">
              <div>
                <p className="font-heading font-semibold text-foreground">{s.questTitle}</p>
                <p className="text-xs text-muted-foreground font-body">
                  {s.participantAddress} · {new Date(s.submittedAt).toLocaleDateString()}
                </p>
              </div>
              <span className="text-xs font-body px-2 py-1 rounded-md bg-muted text-muted-foreground capitalize">
                {s.validationStage}
              </span>
            </div>
          ))}
        </div>
      </div>
    </CampLayout>
  );
}
