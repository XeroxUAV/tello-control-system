import React from "react";

interface Props {
  pitch: number | null;
  roll: number | null;
  yaw: number | null;
}

export const ArtificialHorizon: React.FC<Props> = ({ pitch, roll, yaw }) => {
  const p = pitch ?? 0;
  const r = roll ?? 0;
  const y = yaw ?? 0;

  return (
    <div className="gcs-panel p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-slate-400">
        <span>Attitude Indicator</span>
        <span className="text-cyan-300">HDG {yaw === null ? "N/A" : `${Math.round(y)}°`}</span>
      </div>

      <div className="relative mx-auto w-full max-w-[210px] aspect-square rounded-full overflow-hidden border border-cyan-500/30 bg-[#07101f] shadow-inner">
        <svg viewBox="0 0 200 200" className="w-full h-full">
          <defs>
            <clipPath id="horizon-clip">
              <circle cx="100" cy="100" r="96" />
            </clipPath>
          </defs>

          <g clipPath="url(#horizon-clip)">
            <g transform={`translate(100 100) rotate(${-r}) translate(0 ${p * 2.2})`}>
              {/* Sky */}
              <rect x="-200" y="-240" width="400" height="240" fill="#0d2542" />
              {/* Ground */}
              <rect x="-200" y="0" width="400" height="240" fill="#17202a" />
              {/* Horizon line */}
              <line x1="-200" y1="0" x2="200" y2="0" stroke="#22d3ee" strokeWidth="2" />
              {/* Pitch ladder */}
              {[-30, -20, -10, 10, 20, 30].map((deg) => (
                <g key={deg} transform={`translate(0 ${-deg * 2.2})`}>
                  <line
                    x1={deg % 20 === 0 ? -36 : -22}
                    y1="0"
                    x2={deg % 20 === 0 ? 36 : 22}
                    y2="0"
                    stroke="#67e8f9"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                  <text
                    x="42"
                    y="3"
                    fill="#94a3b8"
                    fontSize="8"
                    fontFamily="monospace"
                  >
                    {deg > 0 ? `+${deg}` : deg}
                  </text>
                </g>
              ))}
            </g>
          </g>

          {/* Fixed aircraft reference */}
          <g stroke="#f59e0b" strokeWidth="2" fill="none">
            <line x1="66" y1="100" x2="88" y2="100" />
            <line x1="112" y1="100" x2="134" y2="100" />
            <circle cx="100" cy="100" r="3" fill="#f59e0b" />
          </g>
          <circle cx="100" cy="100" r="97" fill="none" stroke="#1d3557" strokeWidth="2" />
        </svg>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
        <div className="rounded bg-slate-900/70 border border-slate-800 py-1">
          <div className="text-[9px] text-slate-500">PITCH</div>
          <div className="text-slate-200">{pitch === null ? "N/A" : `${pitch}°`}</div>
        </div>
        <div className="rounded bg-slate-900/70 border border-slate-800 py-1">
          <div className="text-[9px] text-slate-500">ROLL</div>
          <div className="text-slate-200">{roll === null ? "N/A" : `${roll}°`}</div>
        </div>
        <div className="rounded bg-slate-900/70 border border-slate-800 py-1">
          <div className="text-[9px] text-slate-500">YAW</div>
          <div className="text-slate-200">{yaw === null ? "N/A" : `${yaw}°`}</div>
        </div>
      </div>
    </div>
  );
};
