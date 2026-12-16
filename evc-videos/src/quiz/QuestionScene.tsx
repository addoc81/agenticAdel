import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Background } from "./Background";
import { Brand } from "./Brand";
import {
  COUNTDOWN_SECONDS,
  COUNTDOWN_START,
  Question,
  REVEAL_AT,
  nb,
  questions,
} from "./data";
import { theme } from "./theme";

const LETTERS = ["A", "B", "C", "D"];

const Countdown: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const total = COUNTDOWN_SECONDS * fps;
  const local = frame - COUNTDOWN_START;
  const progress = Math.min(1, Math.max(0, local / total));
  const remaining = Math.max(1, COUNTDOWN_SECONDS - Math.floor(local / fps));
  const r = 92;
  const c = 2 * Math.PI * r;
  const pulse = 1 + 0.08 * Math.exp(-((local % fps) / 6));
  const color = remaining <= 2 ? theme.bad : theme.gold;
  return (
    <div
      style={{
        position: "relative",
        width: 230,
        height: 230,
        transform: `scale(${pulse})`,
      }}
    >
      <svg width={230} height={230} style={{ transform: "rotate(-90deg)" }}>
        <circle
          cx={115}
          cy={115}
          r={r}
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={16}
          fill="none"
        />
        <circle
          cx={115}
          cy={115}
          r={r}
          stroke={color}
          strokeWidth={16}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * progress}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 900,
          fontSize: 110,
          color,
        }}
      >
        {remaining}
      </div>
    </div>
  );
};

const Option: React.FC<{ q: Question; i: number }> = ({ q, i }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame: frame - 28 - i * 6,
    fps,
    config: { damping: 14 },
  });
  const reveal = spring({
    frame: frame - REVEAL_AT,
    fps,
    config: { damping: 11, stiffness: 180 },
  });
  const revealed = frame >= REVEAL_AT;
  const correct = i === q.answer;

  const bg = revealed && correct ? theme.good : theme.card;
  const border = revealed && correct ? theme.good : theme.cardBorder;
  const opacity =
    revealed && !correct ? interpolate(reveal, [0, 1], [1, 0.35]) : 1;
  const scale = revealed && correct ? 1 + 0.05 * reveal : 1;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 30,
        height: 128,
        padding: "0 36px",
        borderRadius: 30,
        background: bg,
        border: `3px solid ${border}`,
        opacity: opacity * enter,
        transform: `translateX(${(1 - enter) * 140}px) scale(${scale})`,
      }}
    >
      <div
        style={{
          width: 76,
          height: 76,
          borderRadius: 999,
          background: revealed && correct ? "#fff" : "rgba(255,255,255,0.12)",
          color: revealed && correct ? theme.good : theme.text,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 900,
          fontSize: 42,
        }}
      >
        {revealed && correct ? "✓" : LETTERS[i]}
      </div>
      <div style={{ fontWeight: 800, fontSize: 56 }}>{q.options[i]}</div>
    </div>
  );
};

export const QuestionScene: React.FC<{ index: number }> = ({ index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const q = questions[index];
  const titleIn = spring({ frame, fps, config: { damping: 15 } });
  const explainIn = spring({
    frame: frame - REVEAL_AT - 18,
    fps,
    config: { damping: 14 },
  });
  const countdownOpacity = interpolate(
    frame,
    [COUNTDOWN_START - 8, COUNTDOWN_START, REVEAL_AT - 2, REVEAL_AT + 6],
    [0, 1, 1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );

  return (
    <AbsoluteFill style={{ fontFamily: theme.font, color: theme.text }}>
      <Background />
      {new Array(COUNTDOWN_SECONDS).fill(0).map((_, s) => (
        <Sequence
          key={s}
          from={COUNTDOWN_START + s * fps}
          durationInFrames={10}
          layout="none"
        >
          <Audio src={staticFile("tick.wav")} volume={0.3} />
        </Sequence>
      ))}
      <Sequence from={REVEAL_AT} durationInFrames={30} layout="none">
        <Audio src={staticFile("ding.wav")} />
      </Sequence>

      {/* Header */}
      <div
        style={{
          position: "absolute",
          top: 110,
          left: 90,
          right: 90,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Brand size={32} />
        <div style={{ display: "flex", gap: 12 }}>
          {questions.map((_, i) => (
            <div
              key={i}
              style={{
                width: 70,
                height: 14,
                borderRadius: 99,
                background:
                  i <= index ? theme.accent : "rgba(255,255,255,0.15)",
              }}
            />
          ))}
        </div>
      </div>

      {/* Question */}
      <div
        style={{
          position: "absolute",
          top: 210,
          left: 90,
          right: 90,
          opacity: titleIn,
          transform: `translateY(${(1 - titleIn) * 40}px)`,
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 18,
            alignItems: "center",
            marginBottom: 30,
          }}
        >
          <div
            style={{
              background: theme.accent,
              color: theme.bg,
              fontWeight: 900,
              fontSize: 36,
              padding: "10px 24px",
              borderRadius: 14,
            }}
          >
            Q{index + 1}/3
          </div>
          <div
            style={{
              fontWeight: 700,
              fontSize: 36,
              color: theme.muted,
              textTransform: "uppercase",
              letterSpacing: 2,
            }}
          >
            {q.topic}
          </div>
        </div>
        <div style={{ fontWeight: 800, fontSize: 58, lineHeight: 1.22 }}>
          {nb(q.question)}
        </div>
      </div>

      {/* Options */}
      <div
        style={{
          position: "absolute",
          top: 760,
          left: 90,
          right: 90,
          display: "flex",
          flexDirection: "column",
          gap: 26,
        }}
      >
        {q.options.map((_, i) => (
          <Option key={i} q={q} i={i} />
        ))}
      </div>

      {/* Countdown */}
      <div
        style={{
          position: "absolute",
          top: 1400,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          opacity: countdownOpacity,
        }}
      >
        <Countdown />
      </div>

      {/* Explanation */}
      <div
        style={{
          position: "absolute",
          top: 1390,
          left: 90,
          right: 90,
          padding: "34px 40px",
          borderRadius: 30,
          background: "rgba(25,195,177,0.12)",
          border: `3px solid ${theme.accent}`,
          opacity: explainIn,
          transform: `translateY(${(1 - explainIn) * 60}px)`,
        }}
      >
        <div
          style={{
            fontWeight: 900,
            fontSize: 50,
            color: theme.gold,
            marginBottom: 14,
          }}
        >
          Réponse {LETTERS[q.answer]} — {q.options[q.answer]}
        </div>
        {q.explanation.map((line) => (
          <div
            key={line}
            style={{ fontWeight: 600, fontSize: 42, lineHeight: 1.3 }}
          >
            {nb(line)}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
