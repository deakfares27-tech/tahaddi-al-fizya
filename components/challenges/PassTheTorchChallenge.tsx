import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Play,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ClassGroup, Question, QuestionType, Student } from '../../types';
import { pickRandomSingleBalanced } from '../../utils/questionSelection';
import { Button, Card } from '../UI';
import { TimeUrgencyGlow, TimeUrgencyLevel } from '../TimeUrgencyGlow';
import { QuestionInteractive, QuestionTypeBadge } from '../QuestionInteractive';
import {
  AnimatedTorchSvg,
  TorchRelayStrip,
} from './ChallengeMotionArenas';
import { playTorchFxSound, playTorchTickBeep } from '../../utils/soundEffects';

interface PassTheTorchChallengeProps {
  activeClass: ClassGroup;
  questionPool: Question[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type FusePreset = 'fast' | 'medium' | 'long';
type TorchPhase = 'setup' | 'playing' | 'exploded';

const FUSE_PRESETS: Record<FusePreset, { label: string; min: number; max: number }> = {
  fast: { label: 'سريع (20 – 35 ثا)', min: 20, max: 35 },
  medium: { label: 'متوسط (35 – 55 ثا)', min: 35, max: 55 },
  long: { label: 'طويل (50 – 80 ثا)', min: 50, max: 80 },
};

export const PassTheTorchChallenge: React.FC<PassTheTorchChallengeProps> = ({
  activeClass,
  questionPool,
  onNotify,
}) => {
  const [preset, setPreset] = useState<FusePreset>('medium');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [phase, setPhase] = useState<TorchPhase>('setup');

  const [queue, setQueue] = useState<Student[]>([]);
  const [queueIdx, setQueueIdx] = useState<number>(0);
  const [passCount, setPassCount] = useState<number>(0);
  const [bestPasses, setBestPasses] = useState<number>(0);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [questionNonce, setQuestionNonce] = useState<number>(0);
  const [passNonce, setPassNonce] = useState<number>(0);
  const [penaltyNonce, setPenaltyNonce] = useState<number>(0);
  const [wrongFlash, setWrongFlash] = useState<string>('');
  const [passedNames, setPassedNames] = useState<string[]>([]);

  // Hidden fuse timer (in tenths of a second for smooth intensity)
  const [totalFuseMs, setTotalFuseMs] = useState<number>(40000);
  const [remainingMs, setRemainingMs] = useState<number>(40000);
  const askedIdsRef = useRef<number[]>([]);
  const lastTypeRef = useRef<QuestionType | null>(null);
  const tickCounterRef = useRef<number>(0);

  const participatingStudents = activeClass.students.filter((s) => s.participating !== false);

  const quickQuestions = questionPool.filter(
    (q) => !q.type || q.type === 'mcq' || q.type === 'true_false'
  );
  const effectivePool = quickQuestions.length >= 4 ? quickQuestions : questionPool;

  const drawNextQuestion = () => {
    const { chosen, nextAskedIds } = pickRandomSingleBalanced(
      effectivePool,
      askedIdsRef.current,
      lastTypeRef.current
    );
    askedIdsRef.current = nextAskedIds;
    lastTypeRef.current = chosen.type || 'mcq';
    setCurrentQuestion(chosen);
    setQuestionNonce((n) => n + 1);
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    const interval = setInterval(() => {
      setRemainingMs((prev) => {
        const next = prev - 250;
        if (next <= 0) {
          clearInterval(interval);
          if (soundEnabled) playTorchTickBeep(true, true);
          setPhase('exploded');
          return 0;
        }
        tickCounterRef.current += 1;
        const ratio = next / Math.max(1, totalFuseMs);
        const tickEvery = ratio < 0.25 ? 2 : ratio < 0.55 ? 4 : 8;
        if (soundEnabled && tickCounterRef.current % tickEvery === 0) {
          playTorchTickBeep(ratio < 0.3, false);
        }
        return next;
      });
    }, 250);
    return () => clearInterval(interval);
  }, [phase, totalFuseMs, soundEnabled]);

  const startRound = () => {
    if (effectivePool.length === 0) {
      onNotify('لا توجد أسئلة متوفرة في البنك حالياً.', 'error');
      return;
    }
    const baseStudents: Student[] =
      participatingStudents.length > 0
        ? [...participatingStudents]
        : [
            { id: 'p1', name: 'التلميذ 1', gender: 'male' },
            { id: 'p2', name: 'التلميذ 2', gender: 'female' },
            { id: 'p3', name: 'التلميذ 3', gender: 'male' },
          ];
    // Fisher-Yates shuffle
    for (let i = baseStudents.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [baseStudents[i], baseStudents[j]] = [baseStudents[j], baseStudents[i]];
    }
    const { min, max } = FUSE_PRESETS[preset];
    const randomSec = min + Math.floor(Math.random() * (max - min + 1));
    const ms = randomSec * 1000;

    setQueue(baseStudents);
    setQueueIdx(0);
    setPassCount(0);
    setPassNonce(0);
    setPenaltyNonce(0);
    setPassedNames([]);
    setWrongFlash('');
    setTotalFuseMs(ms);
    setRemainingMs(ms);
    tickCounterRef.current = 0;
    drawNextQuestion();
    setPhase('playing');
  };

  const currentHolder = queue[queueIdx % Math.max(1, queue.length)] || null;
  const nextHolder = queue[(queueIdx + 1) % Math.max(1, queue.length)] || null;

  const handleSubmit = (index: number, isCorrectOverride?: boolean) => {
    if (phase !== 'playing' || !currentQuestion) return;
    const isCorrect =
      isCorrectOverride !== undefined
        ? isCorrectOverride
        : index === currentQuestion.correctAnswer;

    if (isCorrect) {
      const nextPasses = passCount + 1;
      setPassCount(nextPasses);
      setPassNonce((n) => n + 1);
      setBestPasses((b) => Math.max(b, nextPasses));
      if (soundEnabled) playTorchFxSound('pass');
      if (currentHolder) {
        setPassedNames((prev) => [currentHolder.name, ...prev].slice(0, 6));
      }
      setQueueIdx((idx) => (idx + 1) % Math.max(1, queue.length));
      setWrongFlash('');
      drawNextQuestion();
    } else {
      // Wrong answer keeps the torch on the same student and deducts 2 seconds!
      setRemainingMs((prev) => Math.max(500, prev - 2000));
      setPenaltyNonce((n) => n + 1);
      if (soundEnabled) playTorchFxSound('penalty');
      setWrongFlash('إجابة خاطئة! الشعلة ما زالت بيدك (-2 ثانية) — أجب على السؤال الجديد بسرعة!');
      drawNextQuestion();
    }
  };

  const fuseRatio = remainingMs / Math.max(1, totalFuseMs);
  const heatLevel: 'calm' | 'warm' | 'critical' =
    fuseRatio > 0.55 ? 'calm' : fuseRatio > 0.25 ? 'warm' : 'critical';

  const heatMeta = {
    calm: {
      label: 'الشعلة مستقرة',
      bg: 'bg-[#FFF3E0] dark:bg-[#2F2112]',
      text: 'text-[#B45309] dark:text-[#FCD34D]',
      bar: 'bg-[#F59E0B]',
    },
    warm: {
      label: 'الشعلة تتسارع!',
      bg: 'bg-[#FFEDD5] dark:bg-[#3A2210]',
      text: 'text-[#C2410C] dark:text-[#FB923C]',
      bar: 'bg-[#EA580C]',
    },
    critical: {
      label: 'خطر! الشعلة على وشك الانطفاء',
      bg: 'bg-[#FEE2E2] dark:bg-[#3B171B]',
      text: 'text-[#B91C1C] dark:text-[#FCA5A5]',
      bar: 'bg-[#DC2626]',
    },
  }[heatLevel];

  const torchUrgencyLevel: TimeUrgencyLevel =
    phase !== 'playing'
      ? 'none'
      : heatLevel === 'critical'
      ? fuseRatio <= 0.12
        ? 'final'
        : 'critical'
      : heatLevel === 'warm'
      ? 'warning'
      : 'none';

  return (
    <div
      className={`h-full min-h-0 flex flex-col gap-1.5 sm:gap-3 ${
        phase === 'playing' ? 'overflow-hidden' : 'overflow-y-auto custom-scroll pb-2'
      }`}
    >
      <TimeUrgencyGlow level={torchUrgencyLevel} />
      {phase === 'setup' && (
        <Card className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
          <div className="max-w-xl w-full space-y-4 sm:space-y-5 text-center">
            <div className="mx-auto flex items-center justify-center">
              <AnimatedTorchSvg stage="calm" size="md" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                تحدي تمرير الشعلة (المؤقت الخفي)
              </h2>
              <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                يبدأ مؤقت عشوائي غير ظاهر المدة. يجيب التلميذ بسرعة لتمرير الشعلة إلى زميله التالي قبل أن تنطفئ في يده!
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                اختر مدى مدة المؤقت الخفي:
              </p>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {(Object.keys(FUSE_PRESETS) as FusePreset[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    className={`py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs md:text-sm font-bold border transition-colors ${
                      preset === key
                        ? 'bg-[#E65100] text-white border-[#E65100]'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C]'
                    }`}
                  >
                    {FUSE_PRESETS[key].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#444746] dark:text-[#B6C0D2]">
              <span>تلاميذ القسم: {participatingStudents.length}</span>
              <span>·</span>
              <span>أعلى سلسلة تمريرات: {bestPasses}</span>
              <span>·</span>
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className="inline-flex items-center gap-1 font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
              >
                {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                {soundEnabled ? 'الصوت مفعّل' : 'الصوت مكتوم'}
              </button>
            </div>

            <Button fullWidth icon={Play} onClick={startRound}>
              أشعل الشعلة وابدأ التحدي
            </Button>
          </div>
        </Card>
      )}

      {phase === 'playing' && currentQuestion && (
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-3 gap-1.5 sm:gap-3 overflow-hidden">
          {/* Compact Mobile Horizontal Torch Strip (< lg) */}
          <Card className="lg:hidden shrink-0 p-2 bg-white dark:bg-[#171D29] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`p-1 rounded-xl shrink-0 ${heatMeta.bg}`}>
                  <AnimatedTorchSvg
                    stage={heatLevel}
                    fuseRatio={fuseRatio}
                    size="sm"
                    passNonce={passNonce}
                    penaltyNonce={penaltyNonce}
                    penaltyLabel="-2ث"
                  />
                </div>
                <div className="min-w-0 text-right">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                      🔥 {currentHolder?.name || 'التلميذ'}
                    </span>
                    <span className="text-[10px] font-black font-mono px-1.5 py-0.5 rounded-full bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D] shrink-0">
                      {passCount} تمريرة
                    </span>
                  </div>
                  <p className={`text-[10px] font-extrabold truncate ${heatMeta.text}`}>
                    {heatMeta.label}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[11px] font-black font-mono tabular-nums text-[#5F6368] dark:text-[#9AA5B8]">
                  {Math.max(1, Math.round(fuseRatio * 100))}%
                </span>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  className="p-1.5 rounded-xl bg-[#EEF2FA] dark:bg-[#252E40] text-[#444746] dark:text-[#B6C0D2]"
                  aria-label="تبديل الصوت"
                >
                  {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('setup')}
                  className="p-1.5 rounded-xl bg-[#FFDAD6] dark:bg-[#3B171B] text-[#8C1D18] dark:text-[#FFB4AB]"
                  aria-label="إيقاف الجولة"
                  title="إيقاف الجولة"
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-[#E0E2EC] dark:bg-[#252E40] overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-200 ease-linear relative ${heatMeta.bar}`}
                style={{ width: `${Math.max(3, Math.round(fuseRatio * 100))}%` }}
              >
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#FEF08A] shadow-sm" />
              </div>
            </div>
          </Card>

          {/* Desktop Torch & Holder Side Panel (>= lg) */}
          <Card className="hidden lg:flex lg:col-span-1 flex-col items-center justify-between text-center p-5 bg-white dark:bg-[#171D29]">
            <div className="w-full flex items-center justify-between text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              <span className="font-mono tabular-nums">تمريرات ناجحة: {passCount}</span>
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className="p-1.5 rounded-full hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]"
                aria-label="تبديل الصوت"
              >
                {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
            </div>

            <div className="my-2 w-full space-y-3 flex flex-col items-center">
              <div
                className={`p-3 rounded-full transition-colors duration-300 ${heatMeta.bg}`}
              >
                <AnimatedTorchSvg
                  stage={heatLevel}
                  fuseRatio={fuseRatio}
                  size="lg"
                  passNonce={passNonce}
                  penaltyNonce={penaltyNonce}
                  penaltyLabel="-2ث"
                />
              </div>

              <p className={`text-xs font-extrabold ${heatMeta.text}`}>{heatMeta.label}</p>

              {/* Visible Burning Fuse Progress Bar */}
              <div className="w-full space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6368] dark:text-[#9AA5B8]">
                  <span>فتيل الشعلة</span>
                  <span className="font-mono tabular-nums">{Math.max(1, Math.round(fuseRatio * 100))}%</span>
                </div>
                <div className="h-3 w-full rounded-full bg-[#E0E2EC] dark:bg-[#252E40] overflow-hidden p-0.5">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ease-linear relative ${heatMeta.bar}`}
                    style={{ width: `${Math.max(3, Math.round(fuseRatio * 100))}%` }}
                  >
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#FEF08A] shadow-sm" />
                  </div>
                </div>
              </div>

              <TorchRelayStrip
                previousName={passedNames[0]}
                currentName={currentHolder?.name || 'التلميذ'}
                nextName={nextHolder && nextHolder.id !== currentHolder?.id ? nextHolder.name : undefined}
                passNonce={passNonce}
                stage={heatLevel}
              />
            </div>

            <div className="w-full pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] space-y-2">
              {passedNames.length > 0 && (
                <p className="text-[11px] text-[#444746] dark:text-[#B6C0D2] truncate">
                  نجا مؤخراً: {passedNames.slice(0, 3).join(' · ')}
                </p>
              )}
              <Button variant="secondary" size="sm" fullWidth icon={RotateCcw} onClick={() => setPhase('setup')}>
                إيقاف الجولة
              </Button>
            </div>
          </Card>

          {/* Fast Question Card */}
          <Card className="flex-1 min-h-0 lg:col-span-2 flex flex-col justify-between p-2.5 sm:p-5 bg-white dark:bg-[#171D29] overflow-hidden">
            <div className="shrink-0 space-y-1.5 sm:space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <QuestionTypeBadge type={currentQuestion.type} />
                  <span className="text-[11px] sm:text-xs font-bold text-[#E65100] dark:text-[#FFB74D] flex items-center gap-1">
                    <Zap size={13} /> أجب بسرعة!
                  </span>
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  الوقت مخفي
                </span>
              </div>

              {wrongFlash && (
                <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] text-[#8C1D18] dark:text-[#FFB4AB] text-[11px] sm:text-xs font-bold flex items-center gap-1.5">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span className="truncate">{wrongFlash}</span>
                </div>
              )}

              <h2 className="text-sm sm:text-lg md:text-2xl font-bold text-[#1F1F1F] dark:text-[#E6EAF2] leading-snug">
                {currentQuestion.question}
              </h2>
            </div>

            <div className="mt-2 sm:mt-4 flex-1 min-h-0 flex flex-col justify-center overflow-y-auto custom-scroll">
              <QuestionInteractive
                key={`${currentQuestion.id}-${questionNonce}`}
                question={currentQuestion}
                isAnswered={false}
                selectedOption={null}
                onSubmitAnswer={handleSubmit}
              />
            </div>
          </Card>
        </div>
      )}

      {phase === 'exploded' && (
        <Card className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4 animate-pop-success">
          <div className="mx-auto flex items-center justify-center">
            <AnimatedTorchSvg stage="out" size="lg" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#BA1A1A] dark:text-[#FFB4AB]">
              انطفأت الشعلة! انتهى الوقت الخفي
            </p>
            <h2 className="text-2xl md:text-3xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              توقفت الشعلة عند: {currentHolder?.name}
            </h2>
            <p className="text-sm text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums">
              نجح القسم في تمرير الشعلة {passCount} مرات · الرقم القياسي: {bestPasses}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button icon={Play} onClick={startRound}>
              جولة جديدة بمدة عشوائية
            </Button>
            <Button variant="secondary" icon={RotateCcw} onClick={() => setPhase('setup')}>
              تغيير الإعدادات
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};
