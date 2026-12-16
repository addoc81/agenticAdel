import { AbsoluteFill, Audio, Series, interpolate, staticFile } from "remotion";
import {
  HOOK_DURATION,
  OUTRO_DURATION,
  QUESTION_DURATION,
  questions,
} from "./data";
import { HookScene } from "./HookScene";
import { OutroScene } from "./OutroScene";
import { QuestionScene } from "./QuestionScene";

export const QUIZ_DURATION =
  HOOK_DURATION + questions.length * QUESTION_DURATION + OUTRO_DURATION;

// Original background track (public/music.wav), kept low so ticks and ding stay audible
const MUSIC_VOLUME = 0.32;

export const QuizVideo: React.FC = () => (
  <AbsoluteFill>
    <Audio
      src={staticFile("music.wav")}
      volume={(f) =>
        interpolate(
          f,
          [0, 20, QUIZ_DURATION - 45, QUIZ_DURATION],
          [0, MUSIC_VOLUME, MUSIC_VOLUME, 0],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        )
      }
    />
    <Series>
      <Series.Sequence name="Accroche" durationInFrames={90}>
        <HookScene />
      </Series.Sequence>
      {questions.map((_, i) => (
        <Series.Sequence
          key={i}
          name={`Question ${i + 1}`}
          durationInFrames={420}
        >
          <QuestionScene index={i} />
        </Series.Sequence>
      ))}
      <Series.Sequence name="Fin" durationInFrames={150}>
        <OutroScene />
      </Series.Sequence>
    </Series>
  </AbsoluteFill>
);
