import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Gift,
  Play,
  RefreshCw,
  RotateCw,
  Shield,
  Timer,
  Trophy,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { ClassGroup, Question, QuestionType, Student } from '../../types';
import { pickRandomSingleBalanced } from '../../utils/questionSelection';
import { Button, Card } from '../UI';
import { TimeUrgencyGlow, getTimeUrgencyLevel } from '../TimeUrgencyGlow';
import { QuestionInteractive, QuestionTypeBadge } from '../QuestionInteractive';
import { SpinWheelSvg, computeTargetWheelRotation } from './SpinWheelSvg';

interface SurpriseWheelChallengeProps {
  activeClass: ClassGroup;
  questionPool: Question[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

interface WheelSegment {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  points: number;
  timeSec: number;
  secondChance?: boolean;
  instantBonus?: number;
  swapStudent?: boolean;
  easyMode?: boolean;
  friendHelp?: boolean;
}

const WHEEL_SEGMENTS: WheelSegment[] = [
  {
    id: 'double',
    label: 'نقاط مضاعفة ×2',
    shortLabel: 'نقاط ×2',
    description: 'سؤال بنقاط مضاعفة: +20 نقطة عند الإجابة الصحيحة!',
    color: '#3949AB',
    points: 20,
    timeSec: 30,
  },
  {
    id: 'speed15',
    label: 'تحدي السرعة (15 ثا)',
    shortLabel: '15 ثانية!',
    description: 'أجب خلال 15 ثانية فقط واكسب +25 نقطة!',
    color: '#E65100',
    points: 25,
    timeSec: 15,
  },
  {
    id: 'triple',
    label: 'الجائزة الذهبية ×3',
    shortLabel: 'ذهبي ×3',
    description: 'فرصة كبرى: +30 نقطة كاملة للإجابة الصحيحة!',
    color: '#5E35B1',
    points: 30,
    timeSec: 30,
  },
  {
    id: 'shield',
    label: 'فرصة ثانية (درع)',
    shortLabel: 'فرصة ثانية',
    description: 'إذا أخطأت في المحاولة الأولى تحصل تلقائياً على محاولة ثانية!',
    color: '#00695C',
    points: 15,
    timeSec: 35,
    secondChance: true,
  },
  {
    id: 'bonus',
    label: 'هدية فورية +10',
    shortLabel: 'هدية +10',
    description: 'تُضاف +10 نقاط فورية قبل بدء السؤال +10 عند الإجابة الصحيحة!',
    color: '#0277BD',
    points: 10,
    timeSec: 30,
    instantBonus: 10,
  },
  {
    id: 'swap',
    label: 'تبديل التلميذ',
    shortLabel: 'تبديل الدور',
    description: 'تختار العجلة تلميذاً آخر عشوائياً من القسم للإجابة مقابل +20 نقطة!',
    color: '#AD1457',
    points: 20,
    timeSec: 30,
    swapStudent: true,
  },
  {
    id: 'rescue',
    label: 'سؤال إنقاذ سريع',
    shortLabel: 'سؤال إنقاذ',
    description: 'سؤال مباشر وواضح بوقت مريح (40 ثانية) مقابل +15 نقطة!',
    color: '#2E7D32',
    points: 15,
    timeSec: 40,
    easyMode: true,
  },
  {
    id: 'friend',
    label: 'مساعدة زميل',
    shortLabel: 'استشارة زميل',
    description: 'يحق للتلميذ الاستعانة بزميل من اختياره للإجابة مقابل +15 نقطة!',
    color: '#D84315',
    points: 15,
    timeSec: 35,
    friendHelp: true,
  },
];

type WheelPhase = 'idle' | 'spinning' | 'ready' | 'question' | 'result';

export const SurpriseWheelChallenge: React.FC<SurpriseWheelChallengeProps> = ({
  activeClass,
  questionPool,
  onNotify,
}) => {
  const [phase, setPhase] = useState<WheelPhase>('idle');
  const [rotation, setRotation] = useState<number>(0);
  const [activeSegment, setActiveSegment] = useState<WheelSegment | null>(null);
  const [currentStudent, setCurrentStudent] = useState<Student | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [lastCorrect, setLastCorrect] = useState<boolean>(false);
  const [secondChanceUsed, setSecondChanceUsed] = useState<boolean>(false);
  const [eliminatedOptions, setEliminatedOptions] = useState<number[]>([]);
  const [questionNonce, setQuestionNonce] = useState<number>(0);
  const [timer, setTimer] = useState<number>(30);
  const [duration, setDuration] = useState<number>(30);
  const [totalScore, setTotalScore] = useState<number>(0);
  const [studentScores, setStudentScores] = useState<Record<string, { name: string; score: number }>>({});

  const askedIdsRef = useRef<number[]>([]);
  const lastTypeRef = useRef<QuestionType | null>(null);
  const spinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const participatingStudents = activeClass.students.filter((s) => s.participating !== false);

  const pickRandomStudent = (excludeId?: string): Student => {
    if (participatingStudents.length === 0) {
      return { id: 'class-player', name: 'متحدي القسم', gender: 'male' };
    }
    const candidates =
      excludeId && participatingStudents.length > 1
        ? participatingStudents.filter((s) => s.id !== excludeId)
        : participatingStudents;
    return candidates[Math.floor(Math.random() * candidates.length)];
  };

  useEffect(() => {
    return () => {
      if (spinTimeoutRef.current) clearTimeout(spinTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'question') return;
    if (timer <= 0) {
      handleAnswer(-1, false, true);
      return;
    }
    const id = setTimeout(() => setTimer((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [phase, timer]);

  const awardPoints = (student: Student | null, pts: number) => {
    if (pts <= 0) return;
    setTotalScore((s) => s + pts);
    if (student) {
      setStudentScores((prev) => ({
        ...prev,
        [student.id]: {
          name: student.name,
          score: (prev[student.id]?.score || 0) + pts,
        },
      }));
    }
  };

  const spinWheel = () => {
    if (phase !== 'idle') return;
    if (questionPool.length === 0) {
      onNotify('الرجاء إضافة أسئلة أولاً قبل تدوير العجلة.', 'error');
      return;
    }

    const baseStudent = currentStudent || pickRandomStudent();
    setCurrentStudent(baseStudent);
    setPhase('spinning');
    setActiveSegment(null);

    const chosenIdx = Math.floor(Math.random() * WHEEL_SEGMENTS.length);
    const chosenSeg = WHEEL_SEGMENTS[chosenIdx];
    const nextRotation = computeTargetWheelRotation(rotation, chosenIdx, WHEEL_SEGMENTS.length, 5);
    setRotation(nextRotation);

    if (spinTimeoutRef.current) clearTimeout(spinTimeoutRef.current);
    spinTimeoutRef.current = setTimeout(() => {
      let assignedStudent = baseStudent;
      if (chosenSeg.swapStudent) {
        assignedStudent = pickRandomStudent(baseStudent.id);
        setCurrentStudent(assignedStudent);
        onNotify(`تبديل الدور! التلميذ المختار الآن: ${assignedStudent.name}`);
      }
      if (chosenSeg.instantBonus) {
        awardPoints(assignedStudent, chosenSeg.instantBonus);
        onNotify(`هدية فورية! +${chosenSeg.instantBonus} نقاط لـ ${assignedStudent.name}`);
      }
      setActiveSegment(chosenSeg);
      setPhase('ready');
    }, 3600);
  };

  const launchQuestionWithModifier = () => {
    if (phase !== 'ready' || !activeSegment || questionPool.length === 0) return;
    const pool = activeSegment.easyMode
      ? questionPool.filter((q) => !q.type || q.type === 'true_false' || q.type === 'mcq')
      : questionPool;
    const effectivePool = pool.length > 0 ? pool : questionPool;
    const { chosen, nextAskedIds } = pickRandomSingleBalanced(
      effectivePool,
      askedIdsRef.current,
      lastTypeRef.current
    );
    askedIdsRef.current = nextAskedIds;
    lastTypeRef.current = chosen.type || 'mcq';

    setCurrentQuestion(chosen);
    setSelectedOption(null);
    setLastCorrect(false);
    setSecondChanceUsed(false);
    setEliminatedOptions([]);
    setQuestionNonce((n) => n + 1);
    setDuration(activeSegment.timeSec);
    setTimer(activeSegment.timeSec);
    setPhase('question');
  };

  const handleAnswer = (index: number, isCorrectOverride?: boolean, isTimeout = false) => {
    if (phase !== 'question' || !currentQuestion || !activeSegment) return;
    const isCorrect = isTimeout
      ? false
      : isCorrectOverride !== undefined
      ? isCorrectOverride
      : index === currentQuestion.correctAnswer;

    if (!isCorrect && !isTimeout && activeSegment.secondChance && !secondChanceUsed) {
      setSecondChanceUsed(true);
      if (index >= 0) {
        setEliminatedOptions((prev) => (prev.includes(index) ? prev : [...prev, index]));
      }
      setQuestionNonce((n) => n + 1);
      onNotify('تفعيل درع الفرصة الثانية! حاول مرة أخرى في نفس السؤال.');
      return;
    }

    setSelectedOption(index);
    setLastCorrect(isCorrect);
    if (isCorrect) {
      awardPoints(currentStudent, activeSegment.points);
    }
    setPhase('result');
  };

  const leaderboard = (Object.values(studentScores) as Array<{ name: string; score: number }>)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return (
    <div className="h-full min-h-0 flex flex-col gap-1.5 sm:gap-3 overflow-hidden">
      {phase === 'idle' || phase === 'spinning' || phase === 'ready' ? (
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-1.5 sm:gap-3 overflow-hidden">
          {/* Wheel Stage */}
          <Card className="lg:col-span-7 flex flex-col items-center justify-center p-2.5 sm:p-5 bg-white dark:bg-[#171D29] shrink-0 lg:shrink">
            <SpinWheelSvg
              slices={WHEEL_SEGMENTS.map((seg) => ({
                id: seg.id,
                label: seg.shortLabel,
                color: seg.color,
              }))}
              rotationDeg={rotation}
              isSpinning={phase === 'spinning'}
              spinDurationSec={3.6}
              transitionTiming="cubic-bezier(0.12, 0.86, 0.18, 1)"
              wrapperClassName="relative w-44 h-44 sm:w-64 lg:w-80 lg:h-80 flex items-center justify-center"
              fontSize="12"
              ariaLabel="عجلة التحديات المفاجئة"
              hubContent={<circle cx="180" cy="180" r="32" fill="#FFFFFF" stroke="#1F2937" strokeWidth="4" />}
              centerOverlay={
                <button
                  type="button"
                  disabled={phase !== 'idle'}
                  onClick={spinWheel}
                  className="absolute z-10 w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-[#3949AB] hover:bg-[#303F9F] text-white font-black text-xs flex items-center justify-center md-elevation-2 active:scale-95 transition-transform disabled:opacity-60"
                  aria-label="أدِر العجلة"
                >
                  <RotateCw size={20} className={phase === 'spinning' ? 'animate-spin' : ''} />
                </button>
              }
            />

            <div className="mt-2 sm:mt-4 flex items-center justify-center gap-1.5 sm:gap-2">
              <Button size="sm" icon={RotateCw} disabled={phase !== 'idle'} onClick={spinWheel}>
                {phase === 'spinning' ? 'جاري التدوير...' : 'أدِر العجلة'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                disabled={phase !== 'idle'}
                onClick={() => {
                  if (phase !== 'idle') return;
                  setCurrentStudent(pickRandomStudent(currentStudent?.id));
                }}
              >
                تلميذ عشوائي
              </Button>
            </div>
          </Card>

          {/* Active Modifier + Scoreboard */}
          <Card className="flex-1 min-h-0 lg:col-span-5 flex flex-col justify-between p-2.5 sm:p-5 bg-white dark:bg-[#171D29] gap-2 sm:gap-4 overflow-hidden">
            <div className="space-y-2 sm:space-y-4">
              <div className="pb-1.5 sm:pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-xs text-[#444746] dark:text-[#B6C0D2]">التلميذ الحالي</p>
                  <h3 className="text-sm sm:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5 truncate">
                    <UserCheck size={16} className="text-[#3949AB] dark:text-[#A4B7FF] shrink-0" />
                    <span className="truncate">{currentStudent?.name || 'سيُختار عند التدوير'}</span>
                  </h3>
                </div>
                <div className="text-left font-mono tabular-nums shrink-0">
                  <p className="text-[10px] sm:text-[11px] text-[#747775] dark:text-[#8F99AD]">المجموع</p>
                  <p className="text-sm sm:text-lg font-black text-[#3949AB] dark:text-[#A4B7FF]">
                    {totalScore} ن
                  </p>
                </div>
              </div>

              {activeSegment ? (
                <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] space-y-1.5 sm:space-y-3 animate-pop-success">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: activeSegment.color }}
                    >
                      <Gift size={16} />
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                        {activeSegment.label}
                      </h4>
                      <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums">
                        +{activeSegment.points} نقطة · {activeSegment.timeSec}ث
                      </div>
                    </div>
                  </div>
                  <p className="hidden sm:block text-xs md:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                    {activeSegment.description}
                  </p>
                  <Button fullWidth size="sm" icon={Play} onClick={launchQuestionWithModifier}>
                    اعرض سؤال التحدي الآن
                  </Button>
                </div>
              ) : (
                <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-dashed border-[#C4C7C5] dark:border-[#39445C] text-center space-y-1">
                  <p className="text-xs sm:text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                    اضغط «أدِر العجلة»
                  </p>
                  <p className="text-[11px] sm:text-xs text-[#444746] dark:text-[#B6C0D2]">
                    اكشف شرط الجولة (×2، 15 ثانية، فرصة ثانية، هدية...) قبل عرض السؤال!
                  </p>
                </div>
              )}
            </div>

            {leaderboard.length > 0 && (
              <div className="hidden lg:block pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] space-y-1.5">
                <p className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                  <Trophy size={14} className="text-[#E65100] dark:text-[#FFB74D]" />
                  <span>المتصدرون في عجلة التحديات</span>
                </p>
                <div className="space-y-1">
                  {leaderboard.map((row, idx) => (
                    <div
                      key={row.name + idx}
                      className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924]"
                    >
                      <span className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                        {idx + 1}. {row.name}
                      </span>
                      <span className="font-black font-mono tabular-nums text-[#3949AB] dark:text-[#A4B7FF]">
                        {row.score} نقطة
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      ) : (
        currentQuestion &&
        activeSegment && (
          <Card className="flex-1 min-h-0 flex flex-col justify-between p-2.5 sm:p-5 relative overflow-hidden">
            <TimeUrgencyGlow
              level={getTimeUrgencyLevel(timer, duration, {
                active: phase === 'question' && selectedOption === null,
                warningAt: Math.min(10, Math.max(7, Math.ceil(duration * 0.35))),
                criticalAt: 5,
                finalAt: 3,
              })}
            />
            <div className="absolute top-0 left-0 right-0 h-1 sm:h-1.5 bg-[#E0E2EC] dark:bg-[#252E40]">
              <div
                className="h-full transition-all duration-1000 ease-linear"
                style={{
                  backgroundColor: activeSegment.color,
                  width: `${(timer / Math.max(1, duration)) * 100}%`,
                }}
              />
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-between mt-1 sm:mt-2 gap-1.5 sm:gap-3">
              <div className="shrink-0 space-y-1.5 sm:space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs md:text-sm font-bold min-w-0">
                    <span
                      className="px-2 py-0.5 sm:px-3 sm:py-1 rounded-full text-white shrink-0"
                      style={{ backgroundColor: activeSegment.color }}
                    >
                      {activeSegment.shortLabel} (+{activeSegment.points})
                    </span>
                    <span className="text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                      {currentStudent?.name}
                    </span>
                    <span className="hidden sm:inline-flex shrink-0">
                      <QuestionTypeBadge type={currentQuestion.type} />
                    </span>
                    {activeSegment.secondChance && !secondChanceUsed && (
                      <span className="hidden sm:inline-flex text-xs font-bold text-[#00695C] dark:text-[#6EE7B7] items-center gap-1 shrink-0">
                        <Shield size={13} /> فرصة ثانية
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-xs sm:text-sm font-black font-mono tabular-nums flex items-center gap-1 shrink-0 ${
                      timer <= 6
                        ? 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                        : 'text-[#1F1F1F] dark:text-[#E6EAF2]'
                    }`}
                  >
                    <Timer size={14} /> {timer}s
                  </span>
                </div>

                <h2 className="text-sm sm:text-lg md:text-2xl font-bold text-[#1F1F1F] dark:text-[#E6EAF2] leading-snug">
                  {currentQuestion.question}
                </h2>
              </div>

              <div className="flex-1 min-h-0 flex flex-col justify-center overflow-y-auto custom-scroll">
                <QuestionInteractive
                  key={`${currentQuestion.id}-${questionNonce}`}
                  question={currentQuestion}
                  isAnswered={phase === 'result'}
                  selectedOption={selectedOption}
                  hiddenOptions={eliminatedOptions}
                  onSubmitAnswer={(idx, ov) => handleAnswer(idx, ov, false)}
                />
              </div>

              {phase === 'result' && (
                <div className="shrink-0 pt-1.5 sm:pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between gap-2 animate-pop-success">
                  <div
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-xl sm:rounded-2xl border text-xs sm:text-sm font-bold min-w-0 ${
                      lastCorrect
                        ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC]'
                        : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#F2B8B5] dark:border-[#692B31] text-[#8C1D18] dark:text-[#FFB4AB]'
                    }`}
                  >
                    {lastCorrect ? <CheckCircle2 size={16} className="shrink-0" /> : <XCircle size={16} className="shrink-0" />}
                    <span className="truncate">
                      {lastCorrect
                        ? `رائع يا ${currentStudent?.name}! (+${activeSegment.points} ن)`
                        : 'حاول في الجولة القادمة!'}
                    </span>
                  </div>

                  <Button
                    size="sm"
                    icon={ArrowRight}
                    onClick={() => {
                      setCurrentStudent(pickRandomStudent(currentStudent?.id));
                      setActiveSegment(null);
                      setPhase('idle');
                    }}
                  >
                    العجلة
                  </Button>
                </div>
              )}
            </div>
          </Card>
        )
      )}
    </div>
  );
};
