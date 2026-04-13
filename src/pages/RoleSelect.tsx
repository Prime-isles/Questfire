import { useNavigate } from 'react-router-dom';
import { useRole } from '@/contexts/RoleContext';
import CampLayout from '@/components/CampLayout';
import foxMascot from '@/assets/fox-mascot.png';
import { Briefcase, Compass } from 'lucide-react';

const roles = [
  {
    key: 'client' as const,
    label: 'Client',
    desc: 'Create quests, fund budgets, and review submissions.',
    icon: Briefcase,
    path: '/client',
    accent: 'terracotta' as const,
  },
  {
    key: 'participant' as const,
    label: 'Participant',
    desc: 'Discover quests, submit proof, and earn rewards.',
    icon: Compass,
    path: '/participant',
    accent: 'sage' as const,
  },
];

const accentStyles = {
  terracotta: 'border-terracotta/40 hover:border-terracotta hover:shadow-terracotta/20',
  sage: 'border-sage/40 hover:border-sage hover:shadow-sage/20',
};

const iconBg = {
  terracotta: 'bg-terracotta-light text-terracotta',
  sage: 'bg-sage-light text-sage',
};

export default function RoleSelect() {
  const navigate = useNavigate();
  const { setRole } = useRole();

  return (
    <CampLayout>
      <div className="max-w-2xl mx-auto text-center pt-8 px-4">
        <img src={foxMascot} alt="Questfire mascot" width={120} height={120} className="mx-auto mb-6" />
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-heading font-bold text-foreground mb-3">
          Welcome to Questfire
        </h1>
        <p className="text-base sm:text-lg text-muted-foreground font-body mb-10">
          Fund campaigns, verify real outcomes, and pay contributors for completed work.
        </p>

        <div className="grid gap-4">
          {roles.map((r, i) => {
            const Icon = r.icon;
            return (
              <button
                key={r.key}
                onClick={() => { setRole(r.key); navigate(r.path); }}
                className={`wood-card p-5 sm:p-6 text-left flex items-center gap-4 sm:gap-5 border-2 hover:shadow-xl hover:-translate-y-1 active:translate-y-0 active:scale-[0.99] animate-stagger-in ${accentStyles[r.accent]}`}
                style={{ animationDelay: `${i * 100}ms` }}
              >
                <div className={`p-3 sm:p-4 rounded-xl ${iconBg[r.accent]} transition-transform duration-200`}>
                  <Icon className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <div>
                  <h2 className="font-heading text-lg sm:text-xl font-bold text-foreground">{r.label}</h2>
                  <p className="text-sm text-muted-foreground font-body">{r.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </CampLayout>
  );
}
