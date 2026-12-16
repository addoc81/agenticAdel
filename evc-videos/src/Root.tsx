import { Composition } from "remotion";
import { QUIZ_DURATION, QuizVideo } from "./quiz/QuizVideo";

export const RemotionRoot: React.FC = () => (
  <Composition
    id="QuizEVC1"
    component={QuizVideo}
    durationInFrames={QUIZ_DURATION}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{ music: "music-lofi.wav" }}
  />
);
