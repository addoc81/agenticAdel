import {Series} from 'remotion';
import {HOOK_DURATION, OUTRO_DURATION, QUESTION_DURATION, questions} from './data';
import {HookScene} from './HookScene';
import {OutroScene} from './OutroScene';
import {QuestionScene} from './QuestionScene';

export const QUIZ_DURATION = HOOK_DURATION + questions.length * QUESTION_DURATION + OUTRO_DURATION;

export const QuizVideo: React.FC = () => (
  <Series>
    <Series.Sequence name="Accroche" durationInFrames={90}>
      <HookScene />
    </Series.Sequence>
    {questions.map((_, i) => (
      <Series.Sequence key={i} name={`Question ${i + 1}`} durationInFrames={420}>
        <QuestionScene index={i} />
      </Series.Sequence>
    ))}
    <Series.Sequence name="Fin" durationInFrames={150}>
      <OutroScene />
    </Series.Sequence>
  </Series>
);
