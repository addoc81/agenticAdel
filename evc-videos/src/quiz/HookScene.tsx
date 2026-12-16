import {
  AbsoluteFill,
  Audio,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Background } from "./Background";
import { Brand } from "./Brand";
import { theme } from "./theme";

export const HookScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (delay: number) =>
    spring({
      frame: frame - delay,
      fps,
      config: { damping: 12, stiffness: 160 },
    });

  return (
    <AbsoluteFill style={{ fontFamily: theme.font, color: theme.text }}>
      <Background tint={theme.bad} />
      <Audio src={staticFile("whoosh.wav")} />
      <AbsoluteFill
        style={{
          padding: "160px 90px",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 48,
        }}
      >
        <div
          style={{
            transform: `scale(${pop(0)})`,
            background: theme.bad,
            padding: "16px 34px",
            borderRadius: 999,
            fontWeight: 800,
            fontSize: 40,
            letterSpacing: 2,
          }}
        >
          NIVEAU EVC · ANESTHÉSIE-RÉA
        </div>
        <div
          style={{
            transform: `scale(${pop(6)})`,
            fontWeight: 900,
            fontSize: 118,
            lineHeight: 1.05,
          }}
        >
          3 urgences.
          <br />
          <span style={{ color: theme.gold }}>5 secondes</span>
          <br />
          chacune.
        </div>
        <div
          style={{
            opacity: interpolate(frame, [22, 34], [0, 1], {
              extrapolateRight: "clamp",
            }),
            fontWeight: 700,
            fontSize: 56,
            color: theme.muted,
          }}
        >
          Tu en as combien sur 3 ?
        </div>
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          top: 110,
          width: "100%",
          display: "flex",
          justifyContent: "center",
        }}
      >
        <Brand />
      </div>
    </AbsoluteFill>
  );
};
