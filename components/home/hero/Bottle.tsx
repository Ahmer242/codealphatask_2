import BottleSvg from '@/components/shared/BottleSvg';

export default function Bottle() {
  return (
    <div className="relative flex w-full items-center justify-center lg:justify-end">
      <div
        data-hero-bottle-box=""
        className="-rotate-3 w-[min(64vw,240px)] max-h-[55svh] sm:w-[270px] md:w-[300px] lg:w-[340px] lg:max-h-none lg:-translate-x-6 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      >
        <BottleSvg
          idPrefix="hero"
          mode="hero"
          className="h-auto w-full max-h-[52svh] lg:max-h-[70svh] drop-shadow-none"
        />
      </div>
    </div>
  );
}
