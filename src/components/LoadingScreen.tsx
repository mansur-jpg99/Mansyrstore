import { BrandMark } from './BrandMark.tsx';

export function LoadingScreen() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#FFFFFF] dark:bg-[#111111] px-6">
      <div className="flex flex-col items-center text-center">
        <BrandMark className="w-12 h-12 transition-transform duration-300" />
        <p className="mt-5 font-display text-xl font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
          MansyrStoree
        </p>
        <p className="mt-1.5 text-xs font-semibold tracking-wider text-[#1E45FB] dark:text-[#CDF22B]">
          YOUR DIGITAL NEEDS, ONE SMART STORE.
        </p>
        <div className="mt-6 w-48 h-1.5 bg-[#F4F4F4] dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-zinc-800 overflow-hidden rounded-full">
          <div className="h-full w-2/5 bg-gradient-to-r from-[#1E45FB] to-[#CDF22B] animate-[mansyr-slide_1.2s_ease-in-out_infinite] rounded-full" />
        </div>
      </div>
    </div>
  );
}
