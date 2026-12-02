import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Crown,
  LogOut,
  Play,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Timer,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { ClassGroup, Question, Student } from '../../types';
import { Button, Card } from '../UI';
import { TimeUrgencyGlow, getTimeUrgencyLevel } from '../TimeUrgencyGlow';

interface MillionaireChallengeProps {
  activeClass: ClassGroup;
  questionPool: Question[];
  allQuestions: Question[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const PRIZE_LADDER = [
  { step: 1, amount: 100, safe: false },
  { step: 2, amount: 500, safe: false },
  { step: 3, amount: 1000, safe: true },
  { step: 4, amount: 2500, safe: false },
  { step: 5, amount: 5000, safe: false },
  { step: 6, amount: 10000, safe: true },
  { step: 7, amount: 25000, safe: false },
  { step: 8, amount: 100000, safe: false },
  { step: 9, amount: 500000, safe: false },
  { step: 10, amount: 1000000, safe: true },
];

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];

type MilPhase = 'setup' | 'playing' | 'revealed' | 'ended';

export const MillionaireChallenge: React.FC<MillionaireChallengeProps> = ({
  activeClass,
  questionPool,
  allQuestions,
  onNotify,
}) => {
  const [phase, setPhase] = useState<MilPhase>('setup');
  const [contestant, setContestant] = useState<Student | null>(null);
  const [stepIdx, setStepIdx] = useState<number>(0); // 0..9
  const [deck, setDeck] = useState<Question[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean>(false);
  const [timer, setTimer] = useState<number>(35);
  const [endReason, setEndReason] = useState<'won' | 'walked' | 'lost'>('won');
  const [finalPrize, setFinalPrize] = useState<number>(0);

  // Lifelines
  const [used5050, setUsed5050] = useState(false);
  const [usedFriend, setUsedFriend] = useState(false);
  const [usedAudience, setUsedAudience] = useState(false);
  const [hiddenOptions, setHiddenOptions] = useState<number[]>([]);
  const [friendHelperName, setFriendHelperName] = useState<string>('');
  const [audiencePoll, setAudiencePoll] = useState<number[] | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const participatingStudents = activeClass.students.filter((s) => s.participating !== false);

  const mcqPool = useMemo(() => {
    const levelMcq = questionPool.filter(
      (q) => (!q.type || q.type === 'mcq') && Array.isArray(q.options) && q.options.length >= 4
    );
    if (levelMcq.length >= 10) return levelMcq;
    const allMcq = allQuestions.filter(
      (q) => (!q.type || q.type === 'mcq') && Array.isArray(q.options) && q.options.length >= 4
    );
    const seen = new Set(levelMcq.map((q) => q.id));
    return [...levelMcq, ...allMcq.filter((q) => !seen.has(q.id))];
  }, [questionPool, allQuestions]);

  useEffect(() => {
    if (phase !== 'playing') return;
    if (timer <= 0) {
      finalizeAnswer(-1);
      return;
    }
    timerRef.current = setTimeout(() => setTimer((t) => t - 1), 1000);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [phase, timer]);

  const currentQuestion = deck[stepIdx] || null;

  const getGuaranteedPrize = (completedSteps: number) => {
    if (completedSteps >= 10) return 1000000;
    if (completedSteps >= 6) return 10000;
    if (completedSteps >= 3) return 1000;
    return 0;
  };

  const startNewGame = (chosenStudent?: Student | null) => {
    if (mcqPool.length < 4) {
      onNotify('يلزم توفر 4 أسئلة اختيار من متعدد على الأقل لبدء هذا التحدي.', 'error');
      return;
    }
    const shuffled = [...mcqPool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const chosenContestant =
      chosenStudent ||
      (participatingStudents.length > 0
        ? participatingStudents[Math.floor(Math.random() * participatingStudents.length)]
        : { id: 'guest', name: 'متسابق القسم', gender: 'male' as const });

    setContestant(chosenContestant);
    setDeck(shuffled.slice(0, Math.min(10, shuffled.length)));
    setStepIdx(0);
    setSelectedIdx(null);
    setIsCorrect(false);
    setUsed5050(false);
    setUsedFriend(false);
    setUsedAudience(false);
    setHiddenOptions([]);
    setFriendHelperName('');
    setAudiencePoll(null);
    setTimer(35);
    setFinalPrize(0);
    setPhase('playing');
  };

  const finalizeAnswer = (optionIndex: number) => {
    if (phase !== 'playing' || !currentQuestion) return;
    const correct = optionIndex === currentQuestion.correctAnswer;
    setSelectedIdx(optionIndex);
    setIsCorrect(correct);

    if (correct) {
      if (stepIdx + 1 >= deck.length) {
        setFinalPrize(PRIZE_LADDER[stepIdx]?.amount || 1000000);
        setEndReason('won');
        setPhase('ended');
      } else {
        setPhase('revealed');
      }
    } else {
      setFinalPrize(getGuaranteedPrize(stepIdx));
      setEndReason('lost');
      setPhase('revealed');
    }
  };

  const goNextStep = () => {
    if (!isCorrect) {
      setPhase('ended');
      return;
    }
    setStepIdx((s) => s + 1);
    setSelectedIdx(null);
    setHiddenOptions([]);
    setFriendHelperName('');
    setAudiencePoll(null);
    setTimer(35);
    setPhase('playing');
  };

  const handleWalkAway = () => {
    const earned = stepIdx > 0 ? PRIZE_LADDER[stepIdx - 1].amount : 0;
    setFinalPrize(earned);
    setEndReason('walked');
    setPhase('ended');
  };

  const activate5050 = () => {
    if (used5050 || !currentQuestion || phase !== 'playing') return;
    const wrongIndices = currentQuestion.options
      .map((_, i) => i)
      .filter((i) => i !== currentQuestion.correctAnswer);
    for (let i = wrongIndices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [wrongIndices[i], wrongIndices[j]] = [wrongIndices[j], wrongIndices[i]];
    }
    setHiddenOptions(wrongIndices.slice(0, 2));
    setUsed5050(true);
  };

  const activateFriend = () => {
    if (usedFriend || phase !== 'playing') return;
    const others = participatingStudents.filter((s) => s.id !== contestant?.id);
    const friend =
      others.length > 0
        ? others[Math.floor(Math.random() * others.length)].name
        : 'أحد زملاء القسم';
    setFriendHelperName(friend);
    setTimer((t) => t + 15);
    setUsedFriend(true);
    onNotify(`تم استدعاء ${friend} للمساعدة (+15 ثانية إضافية)!`);
  };

  const activateAudience = () => {
    if (usedAudience || !currentQuestion || phase !== 'playing') return;
    const n = currentQuestion.options.length;
    const visible = currentQuestion.options
      .map((_, i) => i)
      .filter((i) => !hiddenOptions.includes(i));
    const weights = Array(n).fill(0);
    // Give the correct option a realistic classroom lead (52% - 74%)
    const correctShare = 52 + Math.floor(Math.random() * 22);
    weights[currentQuestion.correctAnswer] = correctShare;
    let remaining = 100 - correctShare;
    const otherVisible = visible.filter((i) => i !== currentQuestion.correctAnswer);
    otherVisible.forEach((idx, pos) => {
      if (pos === otherVisible.length - 1) {
        weights[idx] = remaining;
      } else {
        const piece = Math.floor(Math.random() * (remaining + 1));
        weights[idx] = piece;
        remaining -= piece;
      }
    });
    setAudiencePoll(weights);
    setUsedAudience(true);
  };

  return (
    <div
      className={`h-full min-h-0 flex flex-col gap-1.5 sm:gap-3 ${
        phase === 'playing' || phase === 'revealed'
          ? 'overflow-hidden'
          : 'overflow-y-auto custom-scroll pb-2'
      }`}
    >
      <TimeUrgencyGlow
        level={getTimeUrgencyLevel(timer, 35, {
          active: phase === 'playing',
          warningAt: 10,
          criticalAt: 5,
          finalAt: 3,
        })}
      />
      {phase === 'setup' && (
        <Card className="flex-1 flex flex-col items-center justify-center p-6">
          <div className="max-w-xl w-full space-y-5 text-center">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-[#EDE7F6] dark:bg-[#281E42] text-[#5E35B1] dark:text-[#D1C4E9] flex items-center justify-center">
              <Crown size={42} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                من سيربح المليون الفيزيائي
              </h2>
              <p className="text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                10 أسئلة متدرجة حتى المليون نقطة، مع محطّتي أمان (عند السؤال 3 و 6) و3 وسائل مساعدة صفية: حذف إجابتين، استشارة زميل، وتصويت القسم.
              </p>
            </div>

            {participatingStudents.length > 0 && (
              <div className="text-right space-y-1.5">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                  اختر متسابقاً أو اتركه عشوائياً:
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scroll p-2 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548]">
                  <button
                    type="button"
                    onClick={() => setContestant(null)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                      contestant === null
                        ? 'bg-[#5E35B1] text-white border-[#5E35B1]'
                        : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                    }`}
                  >
                    اختيار عشوائي
                  </button>
                  {participatingStudents.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setContestant(st)}
                      className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                        contestant?.id === st.id
                          ? 'bg-[#5E35B1] text-white border-[#5E35B1]'
                          : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C]'
                      }`}
                    >
                      {st.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Button fullWidth icon={Play} onClick={() => startNewGame(contestant)}>
              انطلاق نحو المليون ({Math.min(10, mcqPool.length)} أسئلة)
            </Button>
          </div>
        </Card>
      )}

      {(phase === 'playing' || phase === 'revealed') && currentQuestion && (
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-1.5 sm:gap-3 overflow-hidden">
          {/* Compact Mobile Horizontal Prize Progress Strip (< lg) */}
          <div className="lg:hidden shrink-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#1A237E] dark:bg-[#1E2650] text-white text-[11px] font-black tabular-nums">
            <span className="flex items-center gap-1 truncate">
              <Crown size={13} className="text-[#FCD34D] shrink-0" />
              <span>س {stepIdx + 1}/{deck.length}</span>
              <span className="text-[#FCD34D]">· {PRIZE_LADDER[stepIdx]?.amount.toLocaleString()} ن</span>
            </span>
            <span className="flex items-center gap-1 text-[10px] opacity-90 shrink-0">
              <ShieldCheck size={12} className="text-[#86EFAC]" />
              <span>مضمون: {getGuaranteedPrize(stepIdx).toLocaleString()}</span>
            </span>
          </div>

          {/* Main Stage (8 cols on desktop, flex-1 on mobile) */}
          <Card className="flex-1 min-h-0 lg:col-span-8 flex flex-col justify-between p-2.5 sm:p-5 bg-white dark:bg-[#171D29] overflow-hidden">
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 sm:gap-4 overflow-y-auto custom-scroll">
              <div className="space-y-2 sm:space-y-3 shrink-0">
                {/* Top Info & Timer */}
                <div className="flex items-center justify-between gap-1.5 pb-1.5 sm:pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                  <div className="flex items-center gap-1.5 text-xs md:text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2] min-w-0">
                    <UserCheck size={15} className="text-[#5E35B1] dark:text-[#D1C4E9] shrink-0" />
                    <span className="truncate">{contestant?.name}</span>
                    <span className="hidden lg:inline text-[#747775] dark:text-[#8F99AD]">·</span>
                    <span className="hidden lg:inline text-[#5E35B1] dark:text-[#D1C4E9] font-mono tabular-nums">
                      السؤال {stepIdx + 1}/{deck.length} ({PRIZE_LADDER[stepIdx]?.amount.toLocaleString()} نقطة)
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <span
                      className={`text-xs sm:text-sm font-black font-mono tabular-nums flex items-center gap-1 ${
                        timer <= 8
                          ? 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                          : 'text-[#1F1F1F] dark:text-[#E6EAF2]'
                      }`}
                    >
                      <Timer size={14} /> {timer}s
                    </span>
                    {stepIdx > 0 && phase === 'playing' && (
                      <button
                        type="button"
                        onClick={handleWalkAway}
                        className="text-[11px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-full border border-[#DADCE0] dark:border-[#39445C] text-[#444746] dark:text-[#B6C0D2] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] inline-flex items-center gap-1"
                      >
                        <LogOut size={12} /> انسحاب
                      </button>
                    )}
                  </div>
                </div>

                {/* Lifelines Toolbar */}
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={used5050 || phase !== 'playing'}
                    onClick={activate5050}
                    className="py-1.5 px-2 sm:py-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-colors bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#5E35B1] disabled:opacity-40 disabled:line-through"
                  >
                    <Scissors size={13} className="text-[#5E35B1] dark:text-[#D1C4E9] shrink-0" />
                    <span className="truncate">50:50</span>
                  </button>
                  <button
                    type="button"
                    disabled={usedFriend || phase !== 'playing'}
                    onClick={activateFriend}
                    className="py-1.5 px-2 sm:py-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-colors bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#5E35B1] disabled:opacity-40 disabled:line-through"
                  >
                    <Users size={13} className="text-[#00695C] dark:text-[#6EE7B7] shrink-0" />
                    <span className="truncate">زميل</span>
                  </button>
                  <button
                    type="button"
                    disabled={usedAudience || phase !== 'playing'}
                    onClick={activateAudience}
                    className="py-1.5 px-2 sm:py-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-colors bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#5E35B1] disabled:opacity-40 disabled:line-through"
                  >
                    <BarChart3 size={13} className="text-[#E65100] dark:text-[#FFB74D] shrink-0" />
                    <span className="truncate">الجمهور</span>
                  </button>
                </div>

                {friendHelperName && (
                  <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#E0F2F1] dark:bg-[#0F2E28] border border-[#80CBC4] dark:border-[#1E5641] text-[11px] sm:text-xs font-bold text-[#004D40] dark:text-[#86EFAC]">
                    استشارة: {friendHelperName} يساعد المتسابق الآن (+15ث).
                  </div>
                )}

                {audiencePoll && (
                  <div className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-1">
                    <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                      {audiencePoll.map((pct, i) => (
                        <div key={i} className="space-y-0.5 text-center">
                          <div className="h-8 sm:h-14 bg-[#E0E2EC] dark:bg-[#252E40] rounded-md sm:rounded-lg flex items-end overflow-hidden p-0.5">
                            <div
                              className="w-full bg-[#5E35B1] dark:bg-[#9575CD] rounded-sm sm:rounded-md transition-all duration-500"
                              style={{ height: `${Math.max(6, pct)}%` }}
                            />
                          </div>
                          <p className="text-[10px] sm:text-xs font-black font-mono tabular-nums text-[#1F1F1F] dark:text-[#E6EAF2]">
                            {OPTION_LETTERS[i]}: {pct}%
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Question Box */}
                <div className="p-2.5 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl bg-[#1A237E] dark:bg-[#1E2650] text-white text-center">
                  <h2 className="text-sm sm:text-lg md:text-2xl font-black leading-snug sm:leading-relaxed">
                    {currentQuestion.question}
                  </h2>
                </div>
              </div>

              {/* 4 Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2.5 my-auto">
                {currentQuestion.options.slice(0, 4).map((opt, idx) => {
                  const isHidden = hiddenOptions.includes(idx);
                  const isRightOpt = idx === currentQuestion.correctAnswer;
                  const isPicked = idx === selectedIdx;
                  let btnStyle =
                    'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#5E35B1] hover:bg-[#EDE7F6]/50 dark:hover:bg-[#281E42]/50';
                  if (phase === 'revealed') {
                    if (isRightOpt) {
                      btnStyle =
                        'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] dark:border-[#4FD8B9] text-[#00553B] dark:text-[#86EFAC]';
                    } else if (isPicked) {
                      btnStyle =
                        'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] dark:border-[#FFB4AB] text-[#8C1D18] dark:text-[#FFB4AB]';
                    } else {
                      btnStyle =
                        'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#252E40] opacity-55';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isHidden || phase !== 'playing'}
                      onClick={() => finalizeAnswer(idx)}
                      className={`min-h-[42px] sm:min-h-[54px] px-3 py-2 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl border-2 text-right font-bold text-xs sm:text-sm md:text-base transition-all flex items-center gap-2 sm:gap-3 ${
                        isHidden ? 'opacity-15 pointer-events-none' : btnStyle
                      }`}
                    >
                      <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#5E35B1]/15 dark:bg-[#D1C4E9]/15 text-[#5E35B1] dark:text-[#D1C4E9] text-[11px] sm:text-xs font-black flex items-center justify-center shrink-0">
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className="flex-1 leading-snug">{isHidden ? '—' : opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {phase === 'revealed' && (
              <div className="shrink-0 mt-2 pt-2 sm:mt-4 sm:pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between gap-2 animate-pop-success">
                <div
                  className={`flex items-center gap-1.5 text-xs sm:text-sm font-black min-w-0 ${
                    isCorrect
                      ? 'text-[#006C4C] dark:text-[#86EFAC]'
                      : 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                  }`}
                >
                  {isCorrect ? <CheckCircle2 size={17} className="shrink-0" /> : <XCircle size={17} className="shrink-0" />}
                  <span className="truncate">
                    {isCorrect
                      ? `ممتاز! ${PRIZE_LADDER[stepIdx]?.amount.toLocaleString()} نقطة`
                      : `المضمون: ${getGuaranteedPrize(stepIdx).toLocaleString()} نقطة`}
                  </span>
                </div>
                <Button size="sm" icon={ArrowRight} onClick={goNextStep}>
                  {isCorrect ? 'التالي' : 'النتيجة'}
                </Button>
              </div>
            )}
          </Card>

          {/* Desktop Prize Ladder Sidebar (4 cols) */}
          <Card className="hidden lg:flex lg:col-span-4 p-4 bg-white dark:bg-[#171D29] flex-col justify-between">
            <div className="space-y-1.5">
              <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2] pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between">
                <span>سلّم الجوائز الفيزيائية</span>
                <span className="text-xs font-bold text-[#5E35B1] dark:text-[#D1C4E9]">10 مراحل</span>
              </h3>
              <div className="space-y-1">
                {[...PRIZE_LADDER].reverse().map((tier) => {
                  const idx = tier.step - 1;
                  const isCurrent = idx === stepIdx;
                  const isPassed = idx < stepIdx;
                  return (
                    <div
                      key={tier.step}
                      className={`px-3 py-1.5 rounded-xl flex items-center justify-between text-xs md:text-sm font-mono tabular-nums transition-colors ${
                        isCurrent
                          ? 'bg-[#5E35B1] text-white font-black'
                          : isPassed
                          ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] font-bold'
                          : tier.safe
                          ? 'bg-[#FFF3E0] dark:bg-[#2F2112] text-[#9A3412] dark:text-[#FCD34D] font-bold'
                          : 'text-[#444746] dark:text-[#B6C0D2]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="w-5 text-center">{tier.step}</span>
                        {tier.safe && <ShieldCheck size={13} />}
                      </span>
                      <span>{tier.amount.toLocaleString()} نقطة</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="text-[11px] text-[#747775] dark:text-[#8F99AD] pt-2 text-center">
              محطّتا الأمان المضمونتان: السؤال 3 (1,000) والسؤال 6 (10,000)
            </p>
          </Card>
        </div>
      )}

      {phase === 'ended' && (
        <Card className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4 animate-pop-success">
          <div className="w-20 h-20 rounded-3xl bg-[#EDE7F6] dark:bg-[#281E42] text-[#5E35B1] dark:text-[#D1C4E9] flex items-center justify-center">
            <Crown size={42} />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#5E35B1] dark:text-[#D1C4E9]">
              {endReason === 'won'
                ? 'إنجاز أسطوري! أتممت جميع المراحل العشر!'
                : endReason === 'walked'
                ? 'انسحاب ذكي مع الاحتفاظ بالرصيد'
                : 'نهاية الرحلة'}
            </p>
            <h2 className="text-2xl md:text-3xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              {contestant?.name}: {finalPrize.toLocaleString()} نقطة فيزيائية
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button icon={Play} onClick={() => startNewGame(null)}>
              متسابق جديد عشوائياً
            </Button>
            <Button variant="secondary" icon={RotateCcw} onClick={() => setPhase('setup')}>
              اختيار متسابق
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};
