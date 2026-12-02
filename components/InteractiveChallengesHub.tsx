import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Crown,
  Flame,
  FlaskConical,
  Home,
  RotateCw,
  Swords,
} from 'lucide-react';
import {
  ClassGroup,
  GRADE_LEVEL_LABELS,
  Question,
} from '../types';
import { Button, Card } from './UI';
import { TugOfWarChallenge } from './challenges/TugOfWarChallenge';
import { PassTheTorchChallenge } from './challenges/PassTheTorchChallenge';
import { MillionaireChallenge } from './challenges/MillionaireChallenge';
import { SurpriseWheelChallenge } from './challenges/SurpriseWheelChallenge';
import { EquationBalancingChallenge } from './challenges/EquationBalancingChallenge';

export type InteractiveChallengeId =
  | 'menu'
  | 'two_team_arena'
  | 'pass_torch'
  | 'millionaire'
  | 'surprise_wheel'
  | 'balance_equations';

interface InteractiveChallengesHubProps {
  classes: ClassGroup[];
  activeClass: ClassGroup;
  questions: Question[];
  onSelectClass: (classId: string) => void;
  onBackHome: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const CHALLENGE_CARDS: {
  id: Exclude<InteractiveChallengeId, 'menu'>;
  title: string;
  subtitle: string;
  meta: string;
  accentBg: string;
  accentText: string;
  icon: React.FC<{ size?: number; className?: string }>;
}[] = [
  {
    id: 'two_team_arena',
    title: 'مواجهة فريقين (8 حلبات تفاعلية)',
    subtitle: 'تنافس متزامن بين فريقين مع 8 أشكال بصرية: شدّ الحبل، الصواريخ، الميزان، القوارب، البرج، الدارة، القمة، وركلات الترجيح.',
    meta: '8 حلبات بصرية · ذكور ضد إناث أو فرق مفتوحة',
    accentBg: 'bg-[#E8EAF6] dark:bg-[#252E52]',
    accentText: 'text-[#3949AB] dark:text-[#A4B7FF]',
    icon: Swords,
  },
  {
    id: 'pass_torch',
    title: 'تحدي تمرير الشعلة',
    subtitle: 'مؤقت عشوائي خفي يتسارع تدريجياً؛ يجيب التلميذ بسرعة لتمرير الشعلة لزميله قبل انطفائها.',
    meta: 'مؤقت خفي · سرعة بديهة وتنقل فوري بين التلاميذ',
    accentBg: 'bg-[#FFF3E0] dark:bg-[#332412]',
    accentText: 'text-[#E65100] dark:text-[#FFB74D]',
    icon: Flame,
  },
  {
    id: 'millionaire',
    title: 'من سيربح المليون الفيزيائي',
    subtitle: '10 مراحل تصاعدية حتى المليون نقطة مع محطّتي أمان و3 وسائل مساعدة صفية متكاملة.',
    meta: 'حذف إجابتين · استشارة زميل · تصويت القسم',
    accentBg: 'bg-[#EDE7F6] dark:bg-[#281E42]',
    accentText: 'text-[#5E35B1] dark:text-[#D1C4E9]',
    icon: Crown,
  },
  {
    id: 'surprise_wheel',
    title: 'عجلة التحديات المفاجئة',
    subtitle: 'عجلة دوّارة من 8 شروط مفاجئة تغيّر قواعد السؤال: نقاط مضاعفة، 15 ثانية، فرصة ثانية، هدية فورية.',
    meta: 'عجلة تفاعلية · 8 قواعد مفاجئة ولوحة متصدرين',
    accentBg: 'bg-[#FCE4EC] dark:bg-[#3B1829]',
    accentText: 'text-[#AD1457] dark:text-[#F8BBD0]',
    icon: RotateCw,
  },
  {
    id: 'balance_equations',
    title: 'تحدي موازنة المعادلات',
    subtitle: 'مختبر كيميائي حي لموازنة معادلات 3م و4م مع أزرار المعاملات وميزان ذرّات فوري للطرفين.',
    meta: '18 معادلة منهجية · ميزان ذرّات حيّ وتلميحات علمية',
    accentBg: 'bg-[#E0F2F1] dark:bg-[#0F2E28]',
    accentText: 'text-[#00695C] dark:text-[#6EE7B7]',
    icon: FlaskConical,
  },
];

export const InteractiveChallengesHub: React.FC<InteractiveChallengesHubProps> = ({
  classes,
  activeClass,
  questions,
  onSelectClass,
  onBackHome,
  onNotify,
}) => {
  const [activeChallenge, setActiveChallenge] = useState<InteractiveChallengeId>('menu');
  const [filterByLevel, setFilterByLevel] = useState<boolean>(true);

  const challengeQuestionPool = useMemo(() => {
    if (!filterByLevel) return questions;
    const matching = questions.filter((q) => q.level === activeClass.level);
    return matching.length > 0 ? matching : questions;
  }, [questions, filterByLevel, activeClass.level]);

  const activeMeta = CHALLENGE_CARDS.find((c) => c.id === activeChallenge);

  return (
    <div className="h-full min-h-0 w-full flex flex-col gap-1.5 sm:gap-3 overflow-hidden">
      {/* Shared Challenge Top Bar */}
      <div className="shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 bg-white dark:bg-[#171D29] px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-2xl sm:rounded-[20px] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {activeChallenge === 'menu' ? (
            <Button variant="ghost" size="sm" icon={Home} onClick={onBackHome}>
              الرئيسية
            </Button>
          ) : (
            <Button
              variant="tonal"
              size="sm"
              icon={ArrowRight}
              onClick={() => setActiveChallenge('menu')}
            >
              <span className="hidden sm:inline">كل التحديات</span>
              <span className="sm:hidden">رجوع</span>
            </Button>
          )}
          {activeMeta && (
            <h2 className="text-xs sm:text-sm md:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
              {activeMeta.title}
            </h2>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <select
            value={activeClass.id}
            onChange={(e) => onSelectClass(e.target.value)}
            className="text-[11px] sm:text-xs md:text-sm font-bold bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] rounded-xl px-2 py-1 sm:px-3 sm:py-1.5 text-[#1F1F1F] dark:text-[#E6EAF2] outline-none max-w-[110px] sm:max-w-none"
          >
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} — {GRADE_LEVEL_LABELS[cls.level]} ({cls.students.length})
              </option>
            ))}
          </select>

          {activeChallenge !== 'balance_equations' && (
            <button
              type="button"
              onClick={() => setFilterByLevel((v) => !v)}
              className={`text-[11px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-full border transition-colors whitespace-nowrap ${
                filterByLevel
                  ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#3949AB]/30'
                  : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#283144]'
              }`}
            >
              <span className="sm:hidden">
                {filterByLevel ? `${challengeQuestionPool.length} س` : `الكل (${questions.length})`}
              </span>
              <span className="hidden sm:inline">
                {filterByLevel
                  ? `أسئلة ${GRADE_LEVEL_LABELS[activeClass.level]} (${challengeQuestionPool.length})`
                  : `كل الأسئلة (${questions.length})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 min-h-0">
        {activeChallenge === 'menu' && (
          <div className="h-full overflow-y-auto custom-scroll pb-2">
            <div className="space-y-4">
              <div className="px-1">
                <h2 className="text-xl md:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  ساحة التحديات الفيزيائية التفاعلية
                </h2>
                <p className="text-xs md:text-sm text-[#444746] dark:text-[#B6C0D2] mt-0.5">
                  اختر التحدي المناسب للحصة الصفية — جميع الألعاب مربوطة تلقائياً بقسم {activeClass.name} وبنك الأسئلة ({challengeQuestionPool.length} سؤال)
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {CHALLENGE_CARDS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Card
                      key={item.id}
                      onClick={() => setActiveChallenge(item.id)}
                      className="cursor-pointer p-5 flex flex-col justify-between gap-4 hover:border-[#3949AB]/50 dark:hover:border-[#8FA4FF]/50 transition-all group"
                    >
                      <div className="space-y-3">
                        <div
                          className={`w-12 h-12 rounded-2xl ${item.accentBg} ${item.accentText} flex items-center justify-center group-hover:scale-105 transition-transform`}
                        >
                          <Icon size={25} />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                            {item.title}
                          </h3>
                          <p className="text-xs md:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#747775] dark:text-[#8F99AD]">
                          {item.meta}
                        </span>
                        <span className={`text-xs font-black shrink-0 ${item.accentText}`}>
                          ابدأ ←
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeChallenge === 'two_team_arena' && (
          <TugOfWarChallenge
            activeClass={activeClass}
            questionPool={challengeQuestionPool}
            onNotify={onNotify}
          />
        )}

        {activeChallenge === 'pass_torch' && (
          <PassTheTorchChallenge
            activeClass={activeClass}
            questionPool={challengeQuestionPool}
            onNotify={onNotify}
          />
        )}

        {activeChallenge === 'millionaire' && (
          <MillionaireChallenge
            activeClass={activeClass}
            questionPool={challengeQuestionPool}
            allQuestions={questions}
            onNotify={onNotify}
          />
        )}

        {activeChallenge === 'surprise_wheel' && (
          <SurpriseWheelChallenge
            activeClass={activeClass}
            questionPool={challengeQuestionPool}
            onNotify={onNotify}
          />
        )}

        {activeChallenge === 'balance_equations' && (
          <EquationBalancingChallenge onNotify={onNotify} />
        )}
      </div>
    </div>
  );
};
