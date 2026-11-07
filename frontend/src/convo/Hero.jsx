import RingMark from '../landing/RingMark'

// The feature section at the top of every role home (beta.21, the
// owner's design): the ring at the centre with the website's orbiting
// triangle, "ZeroTape." very large in Fraunces, and ONE live status
// sentence composed from real data. The signal colours live here at
// design scale — soft glows behind the mark — kept disciplined: lime
// leads, blue and amber warm the edges, rose appears only when the
// status itself is urgent (the caller's sentence carries that meaning,
// not the decoration).
export default function Hero({ status, sub }) {
  return (
    <section className="relative overflow-hidden pb-4 pt-10 sm:pt-14" aria-label="ZeroTape status">
      {/* glows */}
      <div
        className="cv-glow pointer-events-none absolute left-1/2 top-2 h-72 w-72 -translate-x-[78%] rounded-full bg-zt-teal/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="cv-glow-slow pointer-events-none absolute left-1/2 top-16 h-64 w-64 -translate-x-[8%] rounded-full bg-zt-cyan/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-44 h-52 w-52 -translate-x-[55%] rounded-full bg-zt-yellow/[0.07] blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex flex-col items-center text-center">
        <div className="cv-fade" style={{ animationDelay: '0ms' }}>
          <RingMark size={132} orbit />
        </div>
        <h1
          className="cv-fade mt-5 font-display text-[64px] font-medium leading-none tracking-tight text-paper sm:text-[88px]"
          style={{ animationDelay: '90ms' }}
        >
          ZeroTape<span className="text-[#FF4030]">.</span>
        </h1>
        <p
          className="cv-fade mt-6 max-w-[600px] text-[21px] font-medium leading-snug text-slate-100 sm:text-[25px]"
          style={{ animationDelay: '200ms' }}
        >
          {status}
        </p>
        {sub && (
          <p
            className="cv-fade mt-3 max-w-[560px] text-[15px] leading-relaxed text-slate-400"
            style={{ animationDelay: '300ms' }}
          >
            {sub}
          </p>
        )}
      </div>
    </section>
  )
}
