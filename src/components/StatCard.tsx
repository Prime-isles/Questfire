import { type ReactNode } from 'react';

interface Props {
  label: string;
  value: string | number;
  icon: ReactNode;
  accent?: 'sage' | 'terracotta' | 'pink' | 'wood';
}

const accentMap = {
  sage: 'bg-sage-light text-sage',
  terracotta: 'bg-terracotta-light text-terracotta',
  pink: 'bg-pink-light text-pink',
  wood: 'bg-muted text-wood',
};

export default function StatCard({ label, value, icon, accent = 'sage' }: Props) {
  return (
    <div className="paper-card p-5 flex items-center gap-4 hover:shadow-lg hover:-translate-y-0.5">
      <div className={`p-3 rounded-xl ${accentMap[accent]} transition-transform duration-200 group-hover:scale-110`}>
        {icon}
      </div>
      <div>
        <p className="text-sm text-muted-foreground font-body">{label}</p>
        <p className="text-2xl font-heading font-bold text-foreground">{value}</p>
      </div>
    </div>
  );
}
