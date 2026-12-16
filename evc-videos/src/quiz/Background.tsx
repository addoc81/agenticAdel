import { AbsoluteFill, useCurrentFrame } from "remotion";
import { theme } from "./theme";

// Repeating ECG trace that scrolls like a monitor
const beat =
  "M0 60 L60 60 L75 52 L90 60 L110 60 L120 70 L132 0 L146 100 L156 60 L190 60 L210 46 L235 60 L300 60";

export const Background: React.FC<{ tint?: string }> = ({
  tint = theme.accent,
}) => {
  const frame = useCurrentFrame();
  const offset = (frame * 6) % 300;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 30%, ${theme.bg2} 0%, ${theme.bg} 70%)`,
      }}
    >
      <svg
        width={1080}
        height={120}
        viewBox="0 0 1080 120"
        style={{ position: "absolute", bottom: 40, opacity: 0.35 }}
      >
        <g transform={`translate(${-offset} 10)`}>
          {new Array(6).fill(0).map((_, i) => (
            <path
              key={i}
              d={beat}
              transform={`translate(${i * 300} 0)`}
              fill="none"
              stroke={tint}
              strokeWidth={4}
              strokeLinejoin="round"
            />
          ))}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
