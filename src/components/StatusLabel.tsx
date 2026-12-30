import React from 'react';
import { AlertTriangle, CheckCircle2, WifiOff, XCircle } from 'lucide-react';
import type { MetricStatusLevel } from '../lib/types';

interface StatusLabelProps {
  status: MetricStatusLevel;
  label: string;
  size?: 'sm' | 'md';
}

const STATUS_STYLE: Record<
  MetricStatusLevel,
  { color: string; Icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }> }
> = {
  optimal: { color: 'text-[#2EB872]', Icon: CheckCircle2 },
  warning: { color: 'text-[#E5A93B]', Icon: AlertTriangle },
  danger: { color: 'text-[#E05A47]', Icon: XCircle },
  offline: { color: 'text-[#B6C5BC]', Icon: WifiOff },
};

export const StatusLabel: React.FC<StatusLabelProps> = ({ status, label, size = 'sm' }) => {
  const { color, Icon } = STATUS_STYLE[status];
  const textSize = size === 'md' ? 'text-sm font-semibold' : 'text-xs font-medium';
  const iconSize = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${color} ${textSize}`}>
      <Icon className={iconSize} aria-hidden={true} />
      <span>{label}</span>
    </span>
  );
};
