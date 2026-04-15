import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_PARTICIPANT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { Coins, CheckCircle, Clock, FileText, ArrowRight, Trophy, TrendingUp, Loader2, Wallet } from 'lucide-react';

export default function ParticipantDashboard() {
  const navigate = useNavigate();
  const { submissions, claimSubmissionReward } = useQuestArena();
  const { address, isConnected, connect, isConnecting } = useWallet();
  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const mySubs = submissions.filter((s) => s.participantAddress === participantAddress);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [showAllRecent, setShowAllRecent] = useState(false);

  const totalEarnings = mySubs
    .filter((s) => s.status === 'approved')
    .reduce((a, s) => a + s.reward, 0);
  const approvedTokens = Array.from(new Set(mySubs.filter((s) => s.status === 'approved').map((s) => s.rewardTokenSymbol)));
  const questsCompleted = mySubs.filter((s) => s.status === 'approved' && s.payoutStatus === 'paid').length;
  const pending = mySubs.filter((s) => s.status === 'pending').length;
  const totalSubmissions = mySubs.length;
  const approvalRate = totalSubmissions > 0
    ? Math.round((mySubs.filter(s => s.status === 'approved').length / totalSubmissions) * 100)
    : 0;

  const recentQuestSubs = mySubs.filter((s) =>
    s.status === 'rejected' || (s.status === 'approved' && s.payoutStatus === 'paid')
  ).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  const displayedRecent = showAllRecent ? recentQuestSubs : recentQuestSubs.slice(0, 5);

  const totalEarningsLabel = approvedTokens.length === 1
    ? `${totalEarnings} ${approvedTokens[0]}`
    : approvedTokens.length > 1 ? 'Mixed' : '0';

  if (!isConnected) {
    return (
      <CampLayout title="My Dashboard">
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <Wallet className="w-12 h-12 text-sage mx-auto" />
          <h2 className="font-heading text-xl font-bold text-foreground">Connect Your Wallet</h2>
          <p className="text-sm text-muted-foreground font-body">Connect your wallet to view your dashboard.</p>
          <button onClick={connect} disabled={isConnecting} className="btn-camp">
            <Wallet className="w-4 h-4 mr-2" />
            {isConnecting ? 'Connecting...' : 'Connect Wallet'}
          </button>
        </div>
      </CampLayout>
    );
  }

  return (
    <CampLayout title="My Dashboard">
      <div className="space-y-4 sm:space-y-6 max-w-4xl mx-auto">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <StatCard label="Total Earnings" value={totalEarningsLabel} icon={<Coins className="w-5 h-5" />} accent="terracotta" />
          <StatCard label="Completed" value={questsCompleted} icon={<Trophy className="w-5 h-5" />} accent="sage" />
          <StatCard label="Pending" value={pending} icon={<Clock className="w-5 h-5" />} accent="wood" />
          <StatCard label="Approval Rate" value={`${approvalRate}%`} icon={<TrendingUp className="w-5 h-5" />} accent="pink" />
        </div>

        <div className="grid sm:grid-cols-2 gap-3 sm:gap-4">
          <button
            onClick={() => navigate('/participant')}
            className="wood-card p-4 sm:p-5 text-left group hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 sm:p-3 rounded-xl bg-sage-light text-sage">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading text-base sm:text-lg font-bold text-foreground">Browse Quests</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground font-body">Discover new quests</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-sage group-hover:translate-x-1 transition-all duration-300" />
            </div>
          </button>
          <button
            onClick={() => navigate('/participant/submissions')}
            className="wood-card p-4 sm:p-5 text-left group hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 sm:p-3 rounded-xl bg-terracotta-light text-terracotta">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading text-base sm:text-lg font-bold text-foreground">Active Submissions</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground font-body">Pending & claimable rewards</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-terracotta group-hover:translate-x-1 transition-all duration-300" />
            </div>
          </button>
        </div>

        <div>
          <h2 className="text-lg sm:text-xl font-heading font-bold text-foreground mb-4">Recent Quests</h2>
          <div className="space-y-3">
            {displayedRecent.map((s) => (
              <button
                key={s.id}
                onClick={() => navigate(`/participant/quest/${s.questId}`)}
                className="paper-card p-3 sm:p-4 flex items-center justify-between hover:shadow-md transition-all duration-200 w-full text-left"
              >
                <div className="min-w-0 mr-3">
                  <p className="font-heading font-semibold text-foreground text-sm sm:text-base truncate">{s.questTitle}</p>
                  <p className="text-xs text-muted-foreground font-body">{new Date(s.submittedAt).toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
                  {s.status === 'approved' && (
                    <span className="text-xs sm:text-sm font-heading font-bold text-sage">+{s.reward} {s.rewardTokenSymbol}</span>
                  )}
                  <span className={`text-xs font-heading font-semibold px-2 py-1 rounded-md capitalize ${
                    s.status === 'approved' ? 'bg-sage-light text-sage' : 'bg-terracotta-light text-terracotta'
                  }`}>
                    {s.status === 'approved' ? 'Completed' : 'Failed'}
                  </span>
                </div>
              </button>
            ))}

            {recentQuestSubs.length > 5 && !showAllRecent && (
              <button onClick={() => setShowAllRecent(true)} className="btn-camp w-full text-sm py-2">
                See All ({recentQuestSubs.length} quests)
              </button>
            )}

            {showAllRecent && recentQuestSubs.length > 5 && (
              <button onClick={() => setShowAllRecent(false)} className="text-sm text-muted-foreground font-body hover:text-foreground transition-colors w-full text-center py-2">
                Show Less
              </button>
            )}

            {recentQuestSubs.length === 0 && (
              <div className="paper-card p-8 sm:p-10 text-center">
                <p className="text-muted-foreground font-body">No completed quests yet. Start completing quests to see your history here!</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </CampLayout>
  );
}
