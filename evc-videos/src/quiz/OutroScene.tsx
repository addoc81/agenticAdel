import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Background } from "./Background";
import { Brand } from "./Brand";
import { theme } from "./theme";

export const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (d: number) =>
    spring({ frame: frame - d, fps, config: { damping: 12 } });
  const bounce = Math.sin(frame / 5) * 14;

  return (
    <AbsoluteFill style={{ fontFamily: theme.font, color: theme.text }}>
      <Background />
      <AbsoluteFill
        style={{
          padding: "160px 90px",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 46,
        }}
      >
        <div
          style={{
            transform: `scale(${pop(0)})`,
            fontWeight: 900,
            fontSize: 130,
            lineHeight: 1,
          }}
        >
          Ton score ?
        </div>
        <div
          style={{ transform: `scale(${pop(6)})`, display: "flex", gap: 26 }}
        >
          {["0/3", "1/3", "2/3", "3/3"].map((s, i) => (
            <div
              key={s}
              style={{
                fontWeight: 900,
                fontSize: 56,
                padding: "18px 26px",
                borderRadius: 22,
                background: i === 3 ? theme.gold : theme.card,
                color: i === 3 ? theme.bg : theme.text,
                border: `3px solid ${i === 3 ? theme.gold : theme.cardBorder}`,
              }}
            >
              {s}
            </div>
          ))}
        </div>
        <div
          style={{
            opacity: pop(14),
            fontWeight: 700,
            fontSize: 54,
            color: theme.muted,
          }}
        >
          Écris-le en commentaire
        </div>
        <svg
          width={90}
          height={90}
          viewBox="0 0 24 24"
          style={{ transform: `translateY(${bounce}px)`, opacity: pop(14) }}
        >
          <path
            d="M12 4v14M5 12l7 7 7-7"
            stroke={theme.gold}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div
          style={{
            opacity: pop(24),
            marginTop: 30,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
          }}
        >
          <Brand size={64} />
          <div style={{ fontWeight: 600, fontSize: 40, color: theme.text }}>
            Abonne-toi : une question EVC chaque jour
          </div>
        </div>
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          bottom: 200,
          width: "100%",
          textAlign: "center",
          fontSize: 26,
          color: theme.muted,
          opacity: interpolate(frame, [30, 45], [0, 0.8], {
            extrapolateRight: "clamp",
          }),
        }}
      >
        Contenu pédagogique · vérifier les recommandations SFAR en vigueur
      </div>
    </AbsoluteFill>
  );
};
