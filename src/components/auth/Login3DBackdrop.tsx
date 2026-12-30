import React from 'react';

const GOLD_MOTES = [
  { left: '7%', top: '76%', size: 6, blur: 1, dur: '11s', delay: '0s', drift: '20px', alpha: 0.7 },
  { left: '14%', top: '42%', size: 4, blur: 0, dur: '14s', delay: '-3s', drift: '-16px', alpha: 0.6 },
  { left: '22%', top: '86%', size: 9, blur: 2, dur: '16s', delay: '-5s', drift: '24px', alpha: 0.45 },
  { left: '28%', top: '24%', size: 5, blur: 1, dur: '13s', delay: '-2s', drift: '14px', alpha: 0.6 },
  { left: '36%', top: '68%', size: 4, blur: 0, dur: '15s', delay: '-7s', drift: '-22px', alpha: 0.5 },
  { left: '44%', top: '18%', size: 7, blur: 2, dur: '17s', delay: '-4s', drift: '18px', alpha: 0.4 },
  { left: '54%', top: '82%', size: 5, blur: 1, dur: '12s', delay: '-1s', drift: '-14px', alpha: 0.65 },
  { left: '62%', top: '30%', size: 6, blur: 1, dur: '15s', delay: '-8s', drift: '20px', alpha: 0.5 },
  { left: '70%', top: '72%', size: 10, blur: 3, dur: '18s', delay: '-6s', drift: '-18px', alpha: 0.35 },
  { left: '78%', top: '48%', size: 4, blur: 0, dur: '11s', delay: '-3.5s', drift: '16px', alpha: 0.7 },
  { left: '84%', top: '22%', size: 7, blur: 2, dur: '14s', delay: '-9s', drift: '-20px', alpha: 0.55 },
  { left: '91%', top: '64%', size: 5, blur: 1, dur: '13s', delay: '-2.5s', drift: '12px', alpha: 0.6 },
  { left: '11%', top: '18%', size: 4, blur: 0, dur: '12s', delay: '-6s', drift: '15px', alpha: 0.55 },
  { left: '88%', top: '84%', size: 8, blur: 2, dur: '16s', delay: '-4.5s', drift: '-15px', alpha: 0.45 },
];

export const Login3DBackdrop: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="login-3d-stage min-h-dvh w-full relative overflow-hidden bg-[#080A0C] flex items-center justify-center px-4 py-10">
      {/* Layer 1: Photorealistic 3D beauty salon scene with continuous dolly parallax */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="login-3d-camera absolute -inset-[6%]">
          <img
            src="/src/assets/images/login_salon_3d_bg_1798604773617.jpg"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center opacity-85 select-none"
          />
        </div>

        {/* Layer 2: Soft volumetric champagne-gold light rays */}
        <div
          aria-hidden="true"
          className="login-3d-rays absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 45% at 22% 18%, rgba(226,198,117,0.22), transparent 62%), radial-gradient(ellipse 60% 45% at 80% 78%, rgba(201,164,73,0.18), transparent 60%)',
          }}
        />

        {/* Layer 3: Subtle 3D orbital gold rings framing depth */}
        <div
          aria-hidden="true"
          className="login-3d-ring-a hidden sm:block absolute left-1/2 top-1/2 w-[780px] h-[780px] rounded-full border border-[#E2C675]/18 shadow-[0_0_40px_rgba(201,164,73,0.08)]"
        />
        <div
          aria-hidden="true"
          className="login-3d-ring-b hidden sm:block absolute left-1/2 top-1/2 w-[620px] h-[620px] rounded-full border border-dashed border-[#C9A449]/22"
        />

        {/* Layer 4: Drifting golden bokeh particles in continuous loop */}
        {GOLD_MOTES.map((m, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="login-3d-mote absolute rounded-full"
            style={
              {
                left: m.left,
                top: m.top,
                width: `${m.size}px`,
                height: `${m.size}px`,
                filter: m.blur ? `blur(${m.blur}px)` : undefined,
                background: 'radial-gradient(circle, #FFF1C2 0%, #C9A449 55%, rgba(201,164,73,0) 100%)',
                boxShadow: '0 0 10px rgba(226, 198, 117, 0.5)',
                '--mote-dur': m.dur,
                '--mote-delay': m.delay,
                '--mote-drift': m.drift,
                '--mote-alpha': m.alpha,
              } as React.CSSProperties
            }
          />
        ))}

        {/* Layer 5: Dark vignette for crisp readability of centered login card */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(8,10,12,0.58) 0%, rgba(8,10,12,0.42) 48%, rgba(5,6,8,0.82) 100%)',
          }}
        />
      </div>

      {/* Centered legible translucent login card slot */}
      <div className="w-full max-w-md relative z-10">{children}</div>
    </div>
  );
};
