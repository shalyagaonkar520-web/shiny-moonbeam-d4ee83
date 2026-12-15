import type { ReactNode } from 'react';

export function Logo({ dark = false, size = 'md' }: { dark?: boolean; size?: 'md' | 'lg' }) {
  const lg = size === 'lg';
  return (
    <div className={`flex items-center select-none whitespace-nowrap ${lg ? 'gap-2.5' : 'gap-2'}`}>
      <span className={`grid place-items-center bg-ink ${lg ? 'w-11 h-11 sm:w-12 sm:h-12 rounded-2xl text-[24px] sm:text-[28px]' : 'w-9 h-9 rounded-xl text-xl'}`} aria-hidden>🚕</span>
      <span className={`font-black tracking-tight ${lg ? 'text-[22px] sm:text-[26px] leading-none' : 'text-lg'} ${dark ? 'text-white' : 'text-ink'}`}>
        YLP <span className={`bg-ylp text-ink rounded-lg ${lg ? 'px-2 py-0.5' : 'px-1.5'}`}>TAXI</span>
      </span>
    </div>
  );
}

export function Button({ children, onClick, disabled, kind = 'primary', className = '', type = 'button' }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; kind?: 'primary' | 'dark' | 'ghost' | 'danger' | 'success'; className?: string; type?: 'button' | 'submit';
}) {
  const k = {
    primary: 'bg-ylp text-ink hover:bg-ylp-dark',
    dark: 'bg-ink text-white hover:bg-black',
    ghost: 'bg-gray-100 text-ink hover:bg-gray-200',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    success: 'bg-green-600 text-white hover:bg-green-700',
  }[kind];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`w-full rounded-2xl px-5 py-4 font-black text-base tracking-wide transition active:scale-[.98] disabled:opacity-50 disabled:active:scale-100 cursor-pointer disabled:cursor-not-allowed ${k} ${className}`}>
      {children}
    </button>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`bg-white rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,.08)] border border-gray-100 ${className}`}>{children}</div>;
}

export function ErrorText({ msg }: { msg: string | null | undefined }) {
  if (!msg) return null;
  return <p role="alert" className="text-sm font-semibold text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{msg}</p>;
}

export function Field({ label, ...rest }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="block text-xs font-bold text-gray-500 mb-1">{label}</span>
      <input {...rest} className="w-full rounded-xl border border-gray-200 px-3 py-3 text-base outline-none focus:border-ink focus:ring-2 focus:ring-ylp/60" />
    </label>
  );
}

export const STATUS_LABEL: Record<string, string> = {
  BOOKING_CREATED: 'Booked', DRIVER_SEARCHING: 'Finding driver', DRIVER_ACCEPTED: 'Driver accepted',
  DRIVER_ARRIVING: 'Driver on the way', PICKUP_OTP_VERIFIED: 'Pickup verified', RIDE_IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed', CANCELLED: 'Cancelled', EXPIRED: 'Expired', NO_DRIVER_AVAILABLE: 'No driver',
};
export const STATUS_COLOR: Record<string, string> = {
  DRIVER_SEARCHING: 'bg-amber-100 text-amber-900', DRIVER_ACCEPTED: 'bg-blue-100 text-blue-900', DRIVER_ARRIVING: 'bg-blue-100 text-blue-900',
  RIDE_IN_PROGRESS: 'bg-violet-100 text-violet-900', PICKUP_OTP_VERIFIED: 'bg-violet-100 text-violet-900', COMPLETED: 'bg-green-100 text-green-900',
  CANCELLED: 'bg-gray-200 text-gray-700', EXPIRED: 'bg-gray-200 text-gray-700', NO_DRIVER_AVAILABLE: 'bg-gray-200 text-gray-700',
};
export function StatusBadge({ s }: { s: string }) {
  return <span className={`inline-block text-[11px] font-black uppercase tracking-wide rounded-full px-2 py-0.5 ${STATUS_COLOR[s] || 'bg-gray-100'}`}>{STATUS_LABEL[s] || s}</span>;
}
