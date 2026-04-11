import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import StatCard from '@/components/StatCard';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_PARTICIPANT_ADDRESS, resolveActorAddress } from '@/lib/quest-arena';
import { Coins, CheckCircle, Clock, FileText, ArrowRight, Trophy, TrendingUp } from 'lucide-react';

export default function ParticipantDashboard() {
  const navigate = useNavigate();
  const { submissions } = useQuestArena();
  const { address } = useWallet();
  const participantAddress = resolveActorAddress(address, DEFAULT_PARTICIPANT_ADDRESS);
  const mySubs = submissions.filter((s) => s.participantAddress === participantAddress);

  const totalEarnings = mySubs
    .filter((s) => s.status === 'approved')
    .reduce((a, s) => a + s.reward, 0);
  const approvedTokens = Array.from(new Set(mySubs.filter((s) => s.status === 'approved').map((s) => s.rewardTokenSymbol)));
  const questsCompleted = mySubs.filter((s) => s.status === 'approved').length;
  const pending = mySubs.filter((s) => s.status === 'pending').length;
  const totalSubmissions = mySubs.length;
  const approvalRate = totalSubmissions > 0
    ? Math.round((questsCompleted / totalSubmissions) * 100)
    : 0;

  const recentSubs = mySubs.slice(0, 3);
  const totalEarningsLabel = approvedTokens.length === 1
    ? `${totalEarnings} ${approvedTokens[0]}`
    : approvedTokens.length > 1
      ? 'Mixed'
      : '0';

  return (
    <CampLayout title="My Dashboard">
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            label="Total Earnings"
            value={totalEarningsLabel}
            icon={<Coins className="w-5 h-5" />}
            accent="terracotta"
          />
          <StatCard
            label="Quests Completed"
            value={questsCompleted}
            icon={<Trophy className="w-5 h-5" />}
            accent="sage"
          />
          <StatCard
            label="Pending"
            value={pending}
            icon={<Clock className="w-5 h-5" />}
            accent="wood"
          />
          <StatCard
            label="Approval Rate"
            value={`${approvalRate}%`}
            icon={<TrendingUp className="w-5 h-5" />}
            accent="pink"
          />
        </div>

        {/* Quick Actions */}
        <div className="grid md:grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/participant')}
            className="wood-card p-5 text-left group hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-sage-light text-sage">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading text-lg font-bold text-foreground">Browse Quests</h3>
                  <p className="text-sm text-muted-foreground font-body">Discover new quests to complete</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-sage group-hover:translate-x-1 transition-all duration-300" />
            </div>
          </button>
          <button
            onClick={() => navigate('/participant/submissions')}
            className="wood-card p-5 text-left group hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-terracotta-light text-terracotta">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading text-lg font-bold text-foreground">My Submissions</h3>
                  <p className="text-sm text-muted-foreground font-body">Track your submission status</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-terracotta group-hover:translate-x-1 transition-all duration-300" />
            </div>
          </button>
        </div>

        {/* Recent Activity */}
        <div>
          <h2 className="text-xl font-heading font-bold text-foreground mb-4">Recent Activity</h2>
          <div className="space-y-3">
            {recentSubs.map((s, i) => (
              <div
                key={s.id}
                className="paper-card p-4 flex items-center justify-between hover:shadow-md transition-all duration-200"
                style={{ animationDelay: `${i * 100}ms` }}
              >
                <div>
                  <p className="font-heading font-semibold text-foreground">{s.questTitle}</p>
                  <p className="text-xs text-muted-foreground font-body">
                    {new Date(s.submittedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {s.status === 'approved' && (
                    <span className="text-sm font-heading font-bold text-sage">+{s.reward} {s.rewardTokenSymbol}</span>
                  )}
                  <span
                    className={`text-xs font-heading font-semibold px-2 py-1 rounded-md capitalize ${
                      s.status === 'approved'
                        ? 'bg-sage-light text-sage'
                        : s.status === 'rejected'
                        ? 'bg-terracotta-light text-terracotta'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              </div>
            ))}

            {recentSubs.length === 0 && (
              <div className="paper-card p-10 text-center">
                <p className="text-muted-foreground font-body">
                  No submissions yet. Start completing quests to earn rewards!
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </CampLayout>
  );
}
