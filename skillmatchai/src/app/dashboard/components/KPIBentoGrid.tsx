'use client';
import React from 'react';
import { CheckCircle2, TrendingUp, AlertTriangle, Users } from 'lucide-react';
import ConfidenceChart from './ConfidenceChart';
import { useAllocation } from '@/lib/AllocationContext';

type KPICardData = {
  id: string;
  label: string;
  value: string;
  sub: string;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
  trend: string;
  trendPositive: boolean;
  highlight: boolean;
  alert?: boolean;
};

function KPICard({ card }: { card: KPICardData }) {
  const Icon = card.icon;
  return (
    <div
      className="rounded-xl p-5 flex flex-col justify-between transition-all duration-200 hover:scale-[1.01]"
      style={{
        background: card.alert
          ? 'hsl(38 92% 50% / 0.05)'
          : card.highlight
            ? 'hsl(160 84% 39% / 0.05)'
            : 'hsl(217 30% 11%)',
        border: card.alert
          ? '1px solid hsl(38 92% 50% / 0.3)'
          : card.highlight
            ? '1px solid hsl(160 84% 39% / 0.3)'
            : '1px solid hsl(217 25% 18%)',
        minHeight: '130px',
      }}
    >
      <div className="flex items-start justify-between mb-3">
        <p
          className="text-xs font-medium uppercase tracking-widest"
          style={{ color: 'hsl(215 20% 50%)' }}
        >
          {card.label}
        </p>
        <div className={`p-2 rounded-lg ${card.iconBg}`}>
          <Icon size={15} className={card.iconColor} />
        </div>
      </div>
      <div>
        <p className="text-3xl font-bold tabular-nums text-white leading-none mb-1">{card.value}</p>
        <p className="text-xs mb-2" style={{ color: 'hsl(215 20% 50%)' }}>
          {card.sub}
        </p>
        <span
          className={`text-xs font-medium ${card.trendPositive ? 'text-emerald-400' : 'text-amber-400'}`}
        >
          {card.trend}
        </span>
      </div>
    </div>
  );
}

export default function KPIBentoGrid() {
  const { results, volunteers, shortageAlerts } = useAllocation();
  const hasResults = results.length > 0;
  const matched = results.filter((r) => r.status !== 'unmatched').length;
  const unmatched = results.filter((r) => r.status === 'unmatched').length;

  const totalSeatsNeeded = results.reduce((acc, r) => acc + (r.volunteersNeeded || 1), 0);
  const totalSeatsFilled = results.reduce(
    (acc, r) =>
      acc + (r.teamMembers.length > 0 ? r.teamMembers.length : r.status === 'unmatched' ? 0 : 1),
    0
  );

  const avgConfidence =
    matched > 0
      ? (
          results
            .filter((r) => r.status !== 'unmatched')
            .reduce((s, r) => s + r.confidenceScore, 0) / matched
        ).toFixed(1)
      : '0';

  const uniqueAssignedVols = new Set<string>();
  results.forEach((r) => {
    if (r.teamMembers.length > 0) {
      r.teamMembers.forEach((m) => uniqueAssignedVols.add(m.volunteer_id));
    } else if (r.assignedVolunteerId && r.assignedVolunteerId !== 'unassigned') {
      uniqueAssignedVols.add(r.assignedVolunteerId);
    }
  });

  const availableVolCount = volunteers.filter(
    (v) =>
      !['on-leave', 'on leave', 'unavailable', 'no-show', 'busy'].includes(
        v.availability.toLowerCase()
      )
  ).length;

  const utilization =
    hasResults && availableVolCount > 0
      ? Math.min(100, Math.round((uniqueAssignedVols.size / availableVolCount) * 100))
      : 0;

  const KPI_CARDS: KPICardData[] = [
    {
      id: 'kpi-matches',
      label: 'Tasks & Seats Staffed',
      value: hasResults ? `${matched}/${results.length}` : '0',
      sub: hasResults
        ? `${totalSeatsFilled} of ${totalSeatsNeeded} volunteer slots filled`
        : 'Load data & run engine',
      icon: CheckCircle2,
      iconColor: 'text-emerald-400',
      iconBg: 'bg-emerald-950/60',
      trend: hasResults ? `${unmatched} unassigned task(s)` : 'Awaiting run',
      trendPositive: hasResults && unmatched === 0,
      highlight: false,
    },
    {
      id: 'kpi-confidence',
      label: 'Avg Match Confidence',
      value: hasResults ? `${avgConfidence}%` : '—',
      sub: hasResults ? `across ${matched} active matches` : 'Skill + zone + cert weighted',
      icon: TrendingUp,
      iconColor: 'text-emerald-400',
      iconBg: 'bg-emerald-950/60',
      trend: !hasResults
        ? 'No matches computed'
        : Number(avgConfidence) >= 80
          ? 'High alignment'
          : 'Moderate alignment',
      trendPositive: !hasResults || Number(avgConfidence) >= 80,
      highlight: true,
    },
    {
      id: 'kpi-unassigned',
      label: 'Shortage & Gap Alerts',
      value: String(shortageAlerts.length || unmatched),
      sub: 'critical gaps / partial teams',
      icon: AlertTriangle,
      iconColor: 'text-amber-400',
      iconBg: 'bg-amber-950/60',
      trend: !hasResults
        ? 'Run engine to inspect gaps'
        : shortageAlerts.length > 0 || unmatched > 0
          ? 'Manual escalation needed'
          : 'All slots fully staffed',
      trendPositive: hasResults && shortageAlerts.length === 0 && unmatched === 0,
      highlight: false,
      alert: hasResults && (shortageAlerts.length > 0 || unmatched > 0),
    },
    {
      id: 'kpi-utilization',
      label: 'Active Roster Utilization',
      value: `${utilization}%`,
      sub: `${uniqueAssignedVols.size} of ${availableVolCount || volunteers.length} available volunteers`,
      icon: Users,
      iconColor: 'text-sky-400',
      iconBg: 'bg-sky-950/60',
      trend: !hasResults
        ? `${volunteers.length} volunteers in roster`
        : utilization >= 60
          ? 'Balanced deployment'
          : 'Reserve pool on standby',
      trendPositive: !hasResults || utilization >= 50,
      highlight: false,
    },
  ];

  return (
    <div className="mb-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        {KPI_CARDS.map((card) => (
          <KPICard key={card.id} card={card} />
        ))}
      </div>
      <ConfidenceChart />
    </div>
  );
}
