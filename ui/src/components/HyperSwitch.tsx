import React from 'react';

interface HyperSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  isRtl?: boolean;
}

export const HyperSwitch: React.FC<HyperSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  label,
  isRtl = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[28px] w-[50px] shrink-0 cursor-pointer items-center rounded-full p-[3px] transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D6EFF] ${
        checked
          ? 'bg-[#0D6EFF]'
          : 'bg-[var(--switch-off)]'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`pointer-events-none block h-[22px] w-[22px] rounded-full bg-white shadow-sm ring-1 ring-black/5 transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          checked
            ? isRtl
              ? '-translate-x-[22px]'
              : 'translate-x-[22px]'
            : 'translate-x-0'
        }`}
      />
    </button>
  );
};
