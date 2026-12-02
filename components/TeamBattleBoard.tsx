import React, { useMemo, useState } from 'react';
import { Award, Crown, Flame, Heart, ShieldAlert, Skull, Users } from 'lucide-react';
import { TeamStanding } from '../utils/teamStats';
import { useTheme } from '../utils/theme';

interface TeamBattleBoardProps {
  standings: TeamStanding[];
  isFinished: boolean;
  myTeamId?: string;
  compact?: boolean;
  mode?: 'teams' | 'class_battle';
}

export const TeamBattleBoard: React.FC<TeamBattleBoardProps> = ({
  standings,
  isFinished,
  myTeamId,
  compact = false,
  mode = 'teams',
}) => {
  const { isDark } = useTheme();
  const [rankBy, setRankBy] = useState<'total' | 'average'>('total');
  const isClassBattle = mode === 'class_battle';

  const orderedStandings = useMemo(() => {
    const copy = [...standings];
    if (isClassBattle && rankBy === 'average') {
      const maxAvg = Math.max(10, ...copy.map((c) => c.avgScore));
      return copy
        .sort((a, b) => {
          if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
          if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
          return b.totalCorrect - a.totalCorrect;
        })
        .map((c) => ({
          ...c,
          progressPct: Math.min(100, Math.round((c.avgScore / maxAvg) * 100)),
        }));
    }
    return copy;
  }, [standings, isClassBattle, rankBy]);

  if (orderedStandings.length === 0) return null;

  const leader = orderedStandings[0];
  const isTieAtTop =
    orderedStandings.length > 1 &&
    (isClassBattle && rankBy === 'average'
      ? orderedStandings[0].avgScore === orderedStandings[1].avgScore && orderedStandings[0].avgScore > 0
      : orderedStandings[0].totalScore === orderedStandings[1].totalScore && orderedStandings[0].totalScore > 0);

  return (
    <div className="shrink-0 rounded-2xl border border-[#C5CAE9] dark:border-[#3F4D82] bg-[#F8FAFD] dark:bg-[#131924] p-3 md:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#3949AB] dark:bg-[#4F63D2] text-white flex items-center justify-center shrink-0">
            {isFinished ? <Crown size={18} /> : <Flame size={18} />}
          </div>
          <div>
            <h3 className="text-sm md:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              {isClassBattle
                ? isFinished
                  ? 'نتائج تحدي ما بين الأقسام والترتيب العام'
                  : 'حلبة تحدي ما بين الأقسام المباشرة'
                : isFinished
                ? 'نتائج تحدي الفرق والترتيب الجماعي'
                : 'حلبة تنافس الفرق المباشرة'}
            </h3>
            <p className="text-[11px] font-semibold text-[#444746] dark:text-[#B6C0D2]">
              {isClassBattle
                ? 'نفس الأسئلة لكل الأقسام — تُجمع نقاط كل تلميذ لصالح قسمه لحظياً'
                : 'تُجمع نقاط كل تلميذ لصالح فريقه لحظياً'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isClassBattle && !compact && (
            <div className="inline-flex rounded-full bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] p-0.5 text-[11px] font-black">
              <button
                type="button"
                onClick={() => setRankBy('total')}
                className={`px-2.5 py-0.5 rounded-full transition-colors ${
                  rankBy === 'total'
                    ? 'bg-[#3949AB] text-white'
                    : 'text-[#444746] dark:text-[#B6C0D2]'
                }`}
              >
                بالمجموع
              </button>
              <button
                type="button"
                onClick={() => setRankBy('average')}
                className={`px-2.5 py-0.5 rounded-full transition-colors ${
                  rankBy === 'average'
                    ? 'bg-[#3949AB] text-white'
                    : 'text-[#444746] dark:text-[#B6C0D2]'
                }`}
              >
                بالمتوسط
              </button>
            </div>
          )}
          <span className="text-xs font-black px-3 py-1 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]">
            {orderedStandings.length} {isClassBattle ? 'أقسام متنافسة' : 'فرق متنافسة'}
          </span>
        </div>
      </div>

      {/* Winning Team / Class Banner when finished */}
      {isFinished && leader && leader.totalScore > 0 && (
        <div
          className="rounded-2xl p-3.5 border-2 flex flex-wrap items-center justify-between gap-3 md-elevation-1"
          style={{
            backgroundColor: isDark ? leader.palette.darkBg : leader.palette.bg,
            borderColor: isDark ? leader.palette.darkAccent : leader.palette.accent,
            color: isDark ? leader.palette.darkText : leader.palette.text,
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-2xl text-white flex items-center justify-center shrink-0"
              style={{ backgroundColor: isDark ? leader.palette.darkAccent : leader.palette.accent }}
            >
              <Crown size={22} />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-black uppercase tracking-wide block opacity-85">
                {isTieAtTop
                  ? 'تعادل في الصدارة!'
                  : isClassBattle
                  ? '🏆 القسم الفائز بالبطولة'
                  : '🏆 الفريق الفائز بالبطولة'}
              </span>
              <p className="text-lg md:text-xl font-black truncate">{leader.teamName}</p>
              {leader.mvp && (
                <p className="text-xs font-bold opacity-90 truncate">
                  ⭐ {isClassBattle ? 'أفضل تلميذ في القسم' : 'أفضل لاعب في الفريق'}:{' '}
                  {leader.mvp.fullName} ({leader.mvp.score} نقطة)
                </p>
              )}
            </div>
          </div>
          <div className="text-left shrink-0 tabular-nums">
            <span className="text-2xl font-black block">
              {isClassBattle && rankBy === 'average' ? leader.avgScore : leader.totalScore}
            </span>
            <span className="text-[11px] font-bold opacity-80">
              {isClassBattle && rankBy === 'average' ? 'متوسط النقاط' : 'نقطة جماعية'}
            </span>
          </div>
        </div>
      )}

      {/* Animated Progress Bars per Team / Class */}
      <div className="space-y-2.5">
        {orderedStandings.map((team, idx) => {
          const isMyTeam = Boolean(myTeamId && team.teamId === myTeamId);
          const accent = isDark ? team.palette.darkAccent : team.palette.accent;
          const chipBg = isDark ? team.palette.darkBg : team.palette.bg;
          const chipText = isDark ? team.palette.darkText : team.palette.text;
          return (
            <div
              key={team.teamId}
              className={`rounded-2xl p-2.5 md:p-3 border transition-all ${
                isMyTeam
                  ? 'bg-white dark:bg-[#171D29] border-2 shadow-sm'
                  : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548]'
              }`}
              style={isMyTeam ? { borderColor: accent } : undefined}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-lg text-white text-xs font-black flex items-center justify-center shrink-0"
                    style={{ backgroundColor: accent }}
                  >
                    {idx + 1}
                  </span>
                  <span className="font-black text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                    {team.teamName}
                  </span>
                  {isMyTeam && (
                    <span
                      className="text-[10px] font-black px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: chipBg,
                        color: chipText,
                      }}
                    >
                      {isClassBattle ? 'قسمك' : 'فريقك'}
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-[#747775] dark:text-[#8F99AD] flex items-center gap-1 tabular-nums">
                    <Users size={12} />
                    {team.memberCount}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                    متوسط: {team.avgScore}
                  </span>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-white font-black text-xs"
                    style={{ backgroundColor: accent }}
                  >
                    {team.totalScore} نقطة
                  </span>
                </div>
              </div>

              {/* Animated Progress Bar */}
              <div className="h-3 bg-[#E0E2EC] dark:bg-[#252E40] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(team.totalScore > 0 ? 6 : 0, team.progressPct)}%`,
                    backgroundColor: team.palette.bar,
                  }}
                />
              </div>

              {/* Team / Class MVP */}
              {!compact && team.mvp && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#444746] dark:text-[#B6C0D2] flex items-center gap-1 truncate">
                    <Award size={13} style={{ color: accent }} className="shrink-0" />
                    <span>
                      {isClassBattle ? 'أفضل تلميذ' : 'أفضل لاعب'}:{' '}
                      <strong className="text-[#1F1F1F] dark:text-[#E6EAF2]">{team.mvp.fullName}</strong> (
                      {team.mvp.score} نقطة)
                    </span>
                  </span>
                  <span className="text-[#747775] dark:text-[#8F99AD] font-semibold shrink-0 tabular-nums">
                    أنهى: {team.finishedCount}/{team.memberCount}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface SurvivalHeartsProps {
  livesLeft: number;
  maxLives: number;
  eliminated?: boolean;
  size?: number;
}

export const SurvivalHearts: React.FC<SurvivalHeartsProps> = ({
  livesLeft,
  maxLives,
  eliminated = false,
  size = 16,
}) => {
  const safeMax = Math.max(1, Math.min(5, maxLives || 3));
  const safeLives = Math.max(0, Math.min(safeMax, livesLeft));

  if (eliminated || safeLives === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-[11px] font-black">
        <Skull size={12} /> أُقصي
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-0.5" title={`القلوب المتبقية: ${safeLives}/${safeMax}`}>
      {Array.from({ length: safeMax }).map((_, i) => {
        const active = i < safeLives;
        return (
          <Heart
            key={i}
            size={size}
            className={
              active
                ? 'text-[#BA1A1A] dark:text-[#FF6B6B] fill-[#BA1A1A] dark:fill-[#FF6B6B] transition-transform'
                : 'text-[#C4C7C5] dark:text-[#445066] fill-[#E0E2EC] dark:fill-[#252E40]'
            }
          />
        );
      })}
    </span>
  );
};

interface SurvivalSummaryBarProps {
  totalCount: number;
  survivorsCount: number;
  eliminatedCount: number;
  maxLives: number;
  isFinished: boolean;
}

export const SurvivalSummaryBar: React.FC<SurvivalSummaryBarProps> = ({
  totalCount,
  survivorsCount,
  eliminatedCount,
  maxLives,
  isFinished,
}) => {
  return (
    <div className="shrink-0 rounded-2xl border border-[#F2B8B5] dark:border-[#692B31] bg-[#FFF5F4] dark:bg-[#2B1417] p-3 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl bg-[#BA1A1A] dark:bg-[#C62828] text-white flex items-center justify-center shrink-0">
          <ShieldAlert size={18} />
        </div>
        <div>
          <p className="text-xs md:text-sm font-black text-[#410002] dark:text-[#FFDAD6]">
            {isFinished
              ? 'ملخص تحدي البقاء (آخر الصامدين)'
              : `تحدي البقاء — ${maxLives} ${maxLives === 1 ? 'قلب واحد (موت مفاجئ)' : 'قلوب'}`}
          </p>
          <p className="text-[11px] font-semibold text-[#93000A] dark:text-[#FFB4AB]">
            كل إجابة خاطئة تنقص قلباً حتى نفاد المحاولات
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs font-black">
        <span className="px-2.5 py-1 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] border border-[#A8DAB5] dark:border-[#1E5641]">
          ❤️ صامدون: {survivorsCount} / {totalCount}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] border border-[#F2B8B5] dark:border-[#692B31]">
          💀 أُقصي: {eliminatedCount}
        </span>
      </div>
    </div>
  );
};
