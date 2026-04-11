import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import QuestCard from '@/components/QuestCard';
import StatCard from '@/components/StatCard';
import { mockQuests } from '@/data/mockData';
import { PlusCircle, BarChart3, CheckCircle, Coins, FileText } from 'lucide-react';

export default function ClientDashboard() {
  const navigate = useNavigate();
  const clientQuests = mockQuests.filter((q) => q.clientAddress === '0x1234...abcd');
  const totalSubmissions = clientQuests.reduce((a, q) => a + q.submissionCount, 0);
  const avgApproval = Math.round(clientQuests.reduce((a, q) => a + q.approvalRate, 0) / clientQuests.length);
  const totalBudgetRemaining = clientQuests.reduce((a, q) => a + q.budgetRemaining, 0);
  const totalPayout = clientQuests.reduce((a, q) => a + q.payoutTotal, 0);

  return (
    <CampLayout title="Client Dashboard">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard label="Active Quests" value={clientQuests.filter(q => q.status === 'active').length} icon={<FileText className="w-5 h-5" />} accent="sage" />
        <StatCard label="Submissions" value={totalSubmissions} icon={<BarChart3 className="w-5 h-5" />} accent="terracotta" />
        <StatCard label="Approval Rate" value={`${avgApproval}%`} icon={<CheckCircle className="w-5 h-5" />} accent="pink" />
        <StatCard label="Budget Left" value={`$${totalBudgetRemaining}`} icon={<Coins className="w-5 h-5" />} accent="wood" />
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-heading font-bold text-foreground">Your Quests</h2>
        <button onClick={() => navigate('/client/create')} className="btn-camp text-sm py-2 px-4">
          <PlusCircle className="w-4 h-4 mr-2" /> New Quest
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {clientQuests.map((q) => (
          <QuestCard key={q.id} quest={q} linkBase="/participant/quest" />
        ))}
      </div>

      <div className="paper-card p-5 mt-6">
        <p className="text-sm text-muted-foreground font-body">
          Total paid out: <span className="font-heading font-bold text-foreground">${totalPayout} USDC</span>
        </p>
      </div>
    </CampLayout>
  );
}
