import React from 'react';
import {
  Compass,
  Code2,
  Cpu,
  Gamepad2,
  Globe,
  MessageCircle,
  Music,
  Terminal,
} from 'lucide-react';

interface AppIconProps {
  iconKey: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-11 w-11 rounded-[14px]',
  lg: 'h-14 w-14 rounded-[18px]',
};

export const AppIcon: React.FC<AppIconProps> = ({ iconKey, size = 'md' }) => {
  const cls = SIZE_CLASSES[size];
  const iconSize = size === 'lg' ? 26 : size === 'md' ? 20 : 17;

  if (iconKey === 'antigravity') {
    return (
      <div
        className={`${cls} flex shrink-0 items-center justify-center bg-[#0D1117] shadow-sm ring-1 ring-black/10 dark:ring-white/10`}
      >
        <svg viewBox="0 0 32 32" className={size === 'lg' ? 'h-9 w-9' : 'h-6 w-6'}>
          <defs>
            <linearGradient id="agy-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="50%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
          </defs>
          <path
            d="M16 5C13.5 5 11.4 9.2 8.2 18.8C6.9 22.8 5.6 25.5 7.5 26.3C9.2 27 11.4 23.4 16 23.4C20.6 23.4 22.8 27 24.5 26.3C26.4 25.5 25.1 22.8 23.8 18.8C20.6 9.2 18.5 5 16 5Z"
            fill="url(#agy-grad)"
          />
        </svg>
      </div>
    );
  }

  const palette: Record<string, { bg: string; icon: React.ReactNode }> = {
    chrome: {
      bg: 'bg-gradient-to-br from-blue-500 via-emerald-500 to-amber-400 text-white',
      icon: <Globe size={iconSize} />,
    },
    firefox: {
      bg: 'bg-gradient-to-br from-orange-500 to-rose-600 text-white',
      icon: <Compass size={iconSize} />,
    },
    edge: {
      bg: 'bg-gradient-to-br from-sky-500 to-teal-500 text-white',
      icon: <Globe size={iconSize} />,
    },
    vscode: {
      bg: 'bg-gradient-to-br from-[#007ACC] to-[#005A9E] text-white',
      icon: <Code2 size={iconSize} />,
    },
    telegram: {
      bg: 'bg-gradient-to-br from-sky-400 to-blue-600 text-white',
      icon: <MessageCircle size={iconSize} />,
    },
    discord: {
      bg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white',
      icon: <MessageCircle size={iconSize} />,
    },
    spotify: {
      bg: 'bg-gradient-to-br from-emerald-500 to-green-600 text-white',
      icon: <Music size={iconSize} />,
    },
    steam: {
      bg: 'bg-gradient-to-br from-slate-700 to-slate-900 text-white',
      icon: <Gamepad2 size={iconSize} />,
    },
    terminal: {
      bg: 'bg-gradient-to-br from-zinc-700 to-zinc-900 text-emerald-400',
      icon: <Terminal size={iconSize} />,
    },
  };

  const entry = palette[iconKey] ?? {
    bg: 'bg-gradient-to-br from-slate-500 to-slate-700 text-white',
    icon: <Cpu size={iconSize} />,
  };

  return (
    <div
      className={`${cls} ${entry.bg} flex shrink-0 items-center justify-center shadow-sm`}
    >
      {entry.icon}
    </div>
  );
};
