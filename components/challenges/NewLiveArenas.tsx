import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Crown,
  Flame,
  Grid,
  Link2,
  Lock,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Target,
  Timer,
  Trophy,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  LeaderboardEntry,
  LiveSession,
  SessionParticipant,
} from '../../types';
import {
  ChallengeArenaSummary,
  MicroAwardItem,
  NEW_CHALLENGE_MODE_MAP,
  NewChallengeMode,
  RELAY_LINK_LABELS,
  RelayTeamState,
  RematchSummary,
  SpeedDuelPairState,
  TERRITORY_TILE_TOPICS,
  TERRITORY_WIN_LINES,
  TerritoryCellState,
  VIRTUAL_DUEL_BOT_UID,
} from '../../utils/challengeModes';
import { TeamStanding, getTeamPalette } from '../../utils/teamStats';
import { Button, Card } from '../UI';

// ============================================================================
// 1. MICRO-AWARDS STRIP (END OF ROUND)
// ============================================================================

export const MicroAwardsStrip: React.FC<{
  awards: MicroAwardItem[];
  currentUserId?: string;
}> = ({ awards, currentUserId }) => {
  if (awards.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
        <Sparkles size={14} className="text-[#D97706]" />
        <span>ألقاب وتكريمات الجولة</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {awards.map((award) => {
          const isMe = currentUserId && award.winnerId === currentUserId;
          return (
            <div
              key={award.awardId}
              className={`p-2.5 rounded-2xl border text-right transition-all ${
                isMe
                  ? 'bg-[#FFF8E1] dark:bg-[#332812] border-[#F59E0B] ring-1 ring-[#F59E0B]/40'
                  : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-base leading-none">{award.emoji}</span>
                <span
                  className="text-[10px] font-black px-2 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: award.accentColor }}
                >
                  {award.title}
                </span>
              </div>
              <p className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate mt-1.5">
                {award.winnerName} {isMe ? '(أنت)' : ''}
              </p>
              <p className="text-[11px] font-bold text-[#5F6368] dark:text-[#94A3B8] tabular-nums">
                {award.metricLabel}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 2. BEST-OF-3 SERIES & INSTANT REMATCH BANNER
// ============================================================================

export const SeriesBanner: React.FC<{
  session: LiveSession;
  teamAName?: string;
  teamBName?: string;
}> = ({ session, teamAName = 'الفريق أ', teamBName = 'الفريق ب' }) => {
  if (!session.seriesBestOf || session.seriesBestOf <= 1) return null;
  const round = session.seriesRound || 1;
  const bestOf = session.seriesBestOf;
  const winsA = session.seriesWinsA || 0;
  const winsB = session.seriesWinsB || 0;
  return (
    <div className="px-3 py-1.5 rounded-xl bg-[#EDE9FE] dark:bg-[#281C44] border border-[#C4B5FD] dark:border-[#5B21B6] text-[#4C1D95] dark:text-[#DDD6FE] text-xs font-black flex flex-wrap items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1.5">
        <Swords size={13} />
        <span>سلسلة التحدي: الجولة {round} من {bestOf}</span>
      </span>
      {(winsA > 0 || winsB > 0) && (
        <span className="tabular-nums">
          {teamAName}: {winsA} — {teamBName}: {winsB}
        </span>
      )}
    </div>
  );
};

export const StudentRematchBanner: React.FC<{
  rematch: RematchSummary | null;
  onJoinRematch: (nextSessionId: string) => void;
}> = ({ rematch, onJoinRematch }) => {
  if (!rematch || !rematch.nextSessionId) return null;
  return (
    <Card className="p-3.5 bg-gradient-to-l from-[#312E81] to-[#1E3A8A] text-white border-[#6366F1] shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-sm font-black">
            <RotateCcw size={16} className="animate-spin" style={{ animationDuration: '4s' }} />
            <span>جولة ثأر فورية جاهزة الآن! (الجولة {rematch.roundNumber} / {rematch.bestOf})</span>
          </div>
          <p className="text-xs text-white/85 font-semibold">
            اضغط للدخول مباشرة بنفس حسابك بدون مسح رمز QR من جديد — رمز القاعة: {rematch.nextSessionId}
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => onJoinRematch(rematch.nextSessionId)}
          className="bg-[#F59E0B] hover:bg-[#D97706] text-white border-0 font-black"
        >
          انضمام لجولة الثأر ⚔️
        </Button>
      </div>
    </Card>
  );
};

// ============================================================================
// 3. POINT HEIST (HOST FEED + STUDENT VAULT MODAL)
// ============================================================================

export const PointHeistHostBoard: React.FC<{
  arena: ChallengeArenaSummary | null;
  participants: SessionParticipant[];
}> = ({ arena, participants }) => {
  const heistScores = arena?.heistScores || {};
  const shields = arena?.heistShields || {};
  const feed = arena?.heistFeed || [];

  const topHeistPlayers = useMemo(() => {
    return [...participants]
      .map((p) => ({
        ...p,
        effectiveScore:
          typeof heistScores[p.participantId] === 'number'
            ? heistScores[p.participantId]
            : p.score,
        shieldCount: shields[p.participantId] || 0,
      }))
      .sort((a, b) => b.effectiveScore - a.effectiveScore)
      .slice(0, 6);
  }, [participants, heistScores, shields]);

  return (
    <div className="p-3.5 rounded-2xl bg-[#FEF2F2] dark:bg-[#2A1316] border border-[#FECACA] dark:border-[#6B212A] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-black text-[#991B1B] dark:text-[#FCA5A5]">
          <Crown size={16} />
          <span>حلبة سطو الخزنة — كل 3 إجابات صحيحة تفتح خزنة انقلاب!</span>
        </div>
        <span className="text-[11px] font-bold text-[#B91C1C] dark:text-[#FECACA]">
          {feed.length > 0 ? `${feed.length} عمليات مسجلة` : 'بانتظار أول عملية سطو...'}
        </span>
      </div>

      {topHeistPlayers.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {topHeistPlayers.map((p, idx) => (
            <div
              key={p.participantId}
              className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#FECACA] dark:border-[#4A1C22] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                  {idx === 0 ? '👑 ' : ''}{p.fullName}
                </p>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                  رصيد الخزنة {p.shieldCount > 0 ? `· 🛡️×${p.shieldCount}` : ''}
                </p>
              </div>
              <span className="text-sm font-black text-[#B91C1C] dark:text-[#FCA5A5] tabular-nums shrink-0">
                {p.effectiveScore}
              </span>
            </div>
          ))}
        </div>
      )}

      {feed.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {feed.slice(0, 5).map((item) => (
            <span
              key={item.id}
              className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-[#1C1214] border border-[#FCA5A5]/60 text-[#7F1D1D] dark:text-[#FECACA]"
            >
              {item.action === 'steal' && `🏴‍☠️ ${item.actorName} سطا +${item.amount} من ${item.targetName}`}
              {item.action === 'blocked' && `🛡️ درع ${item.targetName} صدّ هجوم ${item.actorName}!`}
              {item.action === 'shield' && `🛡️ ${item.actorName} فعّل درع حماية`}
              {item.action === 'bonus' && `💎 ${item.actorName} فتح خزنة +${item.amount}`}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export const PointHeistVaultModal: React.FC<{
  opponents: LeaderboardEntry[];
  onPickVault: (choice: {
    action: 'bonus' | 'shield' | 'steal';
    targetUid?: string;
    targetName?: string;
    amount: number;
  }) => void;
}> = ({ opponents, onPickVault }) => {
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const [revealedAction, setRevealedAction] = useState<'bonus' | 'shield' | 'steal' | null>(null);
  const [selectedTargetUid, setSelectedTargetUid] = useState<string>(opponents[0]?.id || '');

  const vaultCards: Array<{ action: 'bonus' | 'shield' | 'steal'; label: string; desc: string }> = useMemo(() => {
    const base: Array<{ action: 'bonus' | 'shield' | 'steal'; label: string; desc: string }> = [
      { action: 'steal', label: 'سطو نقاط 🏴‍☠️', desc: 'اسرق 15 نقطة من متصدر!' },
      { action: 'bonus', label: 'كنز مضاعف 💎', desc: '+15 نقطة فورية لرصيدك' },
      { action: 'shield', label: 'درع حديدي 🛡️', desc: 'يحميك من سطو المنافسين' },
    ];
    return [...base].sort(() => Math.random() - 0.5);
  }, []);

  const handleOpenBox = (idx: number) => {
    if (pickedIndex !== null) return;
    setPickedIndex(idx);
    const card = vaultCards[idx];
    setRevealedAction(card.action);
    if (card.action !== 'steal' || opponents.length === 0) {
      setTimeout(() => {
        onPickVault({
          action: card.action === 'steal' ? 'bonus' : card.action,
          amount: card.action === 'shield' ? 0 : 15,
        });
      }, 900);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
      <Card className="w-full max-w-md p-5 bg-[#1F1215] text-white border-[#DC2626] space-y-4">
        <div className="text-center space-y-1">
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#DC2626] text-xs font-black">
            <Crown size={14} /> سلسلة 3 إجابات صحيحة!
          </span>
          <h3 className="text-lg font-black">اختر خزنة من الثلاث خزائن السرية 🔐</h3>
          <p className="text-xs text-white/75">يمكنك الفوز بكنز إضافي، درع حماية، أو سطو نقاط من خصمك!</p>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {vaultCards.map((card, idx) => {
            const isPicked = pickedIndex === idx;
            const isRevealed = pickedIndex !== null;
            return (
              <button
                key={idx}
                type="button"
                disabled={pickedIndex !== null}
                onClick={() => handleOpenBox(idx)}
                className={`p-3 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                  isPicked
                    ? 'bg-[#B91C1C] border-[#FBBF24] scale-105'
                    : isRevealed
                    ? 'bg-white/5 border-white/15 opacity-55'
                    : 'bg-white/10 border-white/25 hover:border-[#FBBF24] hover:bg-white/15'
                }`}
              >
                <div className="text-2xl mb-1">{isRevealed ? (card.action === 'steal' ? '🏴‍☠️' : card.action === 'bonus' ? '💎' : '🛡️') : '🔐'}</div>
                <div className="text-xs font-black">
                  {isRevealed ? card.label : `خزنة ${idx + 1}`}
                </div>
                {isRevealed && <div className="text-[10px] text-white/80 mt-0.5">{card.desc}</div>}
              </button>
            );
          })}
        </div>

        {revealedAction === 'steal' && opponents.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-white/15">
            <p className="text-xs font-black text-[#FDE68A]">اختر المنافس الذي تريد السطو على 15 نقطة منه:</p>
            <div className="max-h-36 overflow-y-auto space-y-1.5">
              {opponents.slice(0, 6).map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => setSelectedTargetUid(opp.id)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between ${
                    selectedTargetUid === opp.id
                      ? 'bg-[#DC2626] border-[#FBBF24] text-white'
                      : 'bg-white/5 border-white/15 text-white/85'
                  }`}
                >
                  <span className="truncate">{opp.n}</span>
                  <span className="tabular-nums shrink-0">{opp.s} نقطة</span>
                </button>
              ))}
            </div>
            <Button
              variant="primary"
              className="w-full bg-[#F59E0B] hover:bg-[#D97706] border-0 font-black"
              onClick={() => {
                const chosen = opponents.find((o) => o.id === selectedTargetUid) || opponents[0];
                onPickVault({
                  action: 'steal',
                  targetUid: chosen.id,
                  targetName: chosen.n,
                  amount: 15,
                });
              }}
            >
              تنفيذ السطو الآن 🏴‍☠️
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
};

// ============================================================================
// 4. TERRITORY GRID 4x4 (HOST & STUDENT)
// ============================================================================

export const TerritoryGridBoard: React.FC<{
  arena: ChallengeArenaSummary | null;
  standings: TeamStanding[];
  myTeamId?: string;
  selectedCell?: number | null;
  onSelectCell?: (cellIndex: number) => void;
  compact?: boolean;
}> = ({ arena, standings, myTeamId, selectedCell, onSelectCell, compact }) => {
  const cells: Record<string, TerritoryCellState> = arena?.gridCells || {};
  const lineWinners = arena?.lineWinners || {};
  const winningCellSet = useMemo(() => {
    const set = new Set<number>();
    for (const line of TERRITORY_WIN_LINES) {
      const first = cells[String(line[0])];
      if (first && line.every((idx) => cells[String(idx)]?.teamId === first.teamId)) {
        for (const idx of line) set.add(idx);
      }
    }
    return set;
  }, [cells]);

  return (
    <div className="p-3 rounded-2xl bg-[#F0FDFA] dark:bg-[#0D2724] border border-[#99F6E4] dark:border-[#115E59] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-[#0F766E] dark:text-[#5EEAD4]">
          <Grid size={15} />
          <span>شبكة الاحتلال الفيزيائية (4×4) — كوّن صفًا أو عمودًا أو قطرًا من 4 مربعات!</span>
        </div>
        {standings.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
            {standings.slice(0, 2).map((t) => (
              <span
                key={t.teamId}
                className="px-2 py-0.5 rounded-full text-white tabular-nums"
                style={{ backgroundColor: t.palette.accent }}
              >
                {t.teamName}: {Object.values(cells).filter((c) => c.teamId === t.teamId).length} مربع
                {(lineWinners[t.teamId] || 0) > 0 ? ` · 🏆×${lineWinners[t.teamId]}` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={`grid grid-cols-4 gap-1.5 ${compact ? 'max-w-sm mx-auto' : 'max-w-lg mx-auto'}`}>
        {TERRITORY_TILE_TOPICS.map((tile, idx) => {
          const owner = cells[String(idx)];
          const palette = owner ? getTeamPalette(owner.teamId, owner.teamName) : null;
          const isWin = winningCellSet.has(idx);
          const isPicked = selectedCell === idx;
          const isMine = Boolean(myTeamId && owner?.teamId === myTeamId);

          return (
            <button
              key={idx}
              type="button"
              disabled={!onSelectCell}
              onClick={() => onSelectCell?.(idx)}
              className={`rounded-xl border-2 text-center transition-all flex flex-col items-center justify-center ${
                compact ? 'p-1.5 min-h-[52px]' : 'p-2 min-h-[64px]'
              } ${
                isPicked
                  ? 'ring-2 ring-[#F59E0B] border-[#F59E0B] scale-[1.03]'
                  : isWin
                  ? 'ring-2 ring-[#FBBF24] border-[#FBBF24]'
                  : 'border-[#CCFBF1] dark:border-[#134E4A]'
              } ${onSelectCell ? 'cursor-pointer hover:scale-[1.03]' : 'cursor-default'}`}
              style={
                palette
                  ? {
                      backgroundColor: palette.accent,
                      color: '#ffffff',
                      borderColor: isPicked || isWin ? '#FBBF24' : palette.accent,
                    }
                  : {
                      backgroundColor: 'rgba(255,255,255,0.8)',
                    }
              }
            >
              <span className="text-sm sm:text-base leading-none">{tile.icon}</span>
              <span
                className={`text-[10px] font-black mt-1 truncate max-w-full ${
                  palette ? 'text-white' : 'text-[#0F172A]'
                }`}
              >
                {owner ? (isMine ? 'فريقك ✓' : owner.ownerName.split(' ')[0]) : tile.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 5. SPOT THE BUG BANNER
// ============================================================================

export const SpotBugBanner: React.FC<{
  streakCount?: number;
  correctCount?: number;
}> = ({ streakCount = 0, correctCount = 0 }) => (
  <div className="px-3.5 py-2 rounded-2xl bg-[#EDE9FE] dark:bg-[#281C44] border border-[#C4B5FD] dark:border-[#5B21B6] text-[#4C1D95] dark:text-[#DDD6FE] text-xs font-black flex flex-wrap items-center justify-between gap-2">
    <span className="inline-flex items-center gap-1.5">
      <Bug size={15} />
      <span>مختبر صائد الخطأ الفيزيائي — حدّد الجزء الخاطئ ثم اختر التصحيح الدقيق!</span>
    </span>
    <span className="tabular-nums">
      إتقان: {correctCount} {streakCount >= 3 ? `· 🔥 سلسلة ×${streakCount}` : ''}
    </span>
  </div>
);

// ============================================================================
// 6. SPEED DUEL (CHESS CLOCK) HOST & STUDENT VIEWS
// ============================================================================

export const SpeedDuelHostBoard: React.FC<{
  arena: ChallengeArenaSummary | null;
}> = ({ arena }) => {
  const pairs = arena?.duelPairs || [];
  if (pairs.length === 0) {
    return (
      <div className="p-3 rounded-2xl bg-[#E0F2FE] dark:bg-[#112A3F] border border-[#7DD3FC] dark:border-[#0369A1] text-xs font-black text-[#0369A1] dark:text-[#BAE6FD]">
        جاري توزيع المبارزات الثنائية بالساعة السريعة (60 ثانية لكل متسابق)...
      </div>
    );
  }
  return (
    <div className="p-3.5 rounded-2xl bg-[#F0F9FF] dark:bg-[#0D1E2E] border border-[#BAE6FD] dark:border-[#075985] space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs font-black text-[#0369A1] dark:text-[#7DD3FC]">
        <span className="inline-flex items-center gap-1.5">
          <Timer size={15} />
          <span>مبارزات الساعة السريعة الحيّة ({pairs.length} حلبة)</span>
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {pairs.slice(0, 9).map((pair) => (
          <div
            key={pair.duelId}
            className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#BAE6FD] dark:border-[#1E3A5F] space-y-1.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2 font-black">
              <span className={`truncate ${pair.activeTurnUid === pair.p1Uid && !pair.winnerUid ? 'text-[#0284C7]' : ''}`}>
                {pair.activeTurnUid === pair.p1Uid && !pair.winnerUid ? '⚡ ' : ''}{pair.p1Name}
              </span>
              <span className="tabular-nums text-[#0284C7] shrink-0">
                {Math.ceil(pair.p1ClockMs / 1000)}ث
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-black">
              <span className={`truncate ${pair.activeTurnUid === pair.p2Uid && !pair.winnerUid ? 'text-[#DC2626]' : ''}`}>
                {pair.activeTurnUid === pair.p2Uid && !pair.winnerUid ? '⚡ ' : ''}{pair.p2Name}
              </span>
              <span className="tabular-nums text-[#DC2626] shrink-0">
                {Math.ceil(pair.p2ClockMs / 1000)}ث
              </span>
            </div>
            {pair.winnerName && (
              <div className="text-[11px] font-black text-[#059669] dark:text-[#34D399] pt-1 border-t border-[#E2E8F0] dark:border-[#2C3548]">
                🏆 الفائز: {pair.winnerName}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const SpeedDuelStudentClockBar: React.FC<{
  pair: SpeedDuelPairState | null;
  myUid: string;
  myLocalClockMs: number;
}> = ({ pair, myUid, myLocalClockMs }) => {
  const isP1 = pair?.p1Uid === myUid;
  const oppName = pair ? (isP1 ? pair.p2Name : pair.p1Name) : 'منافس مباشر';
  const oppClockSec = pair
    ? Math.ceil((isP1 ? pair.p2ClockMs : pair.p1ClockMs) / 1000)
    : 60;
  const myClockSec = Math.ceil(Math.max(0, myLocalClockMs) / 1000);
  const isMyTurn = !pair || pair.activeTurnUid === myUid || pair.p2Uid === VIRTUAL_DUEL_BOT_UID;

  return (
    <div className="px-3 py-2 rounded-2xl bg-[#F0F9FF] dark:bg-[#0D1E2E] border border-[#7DD3FC] dark:border-[#0369A1] flex items-center justify-between gap-2 text-xs font-black">
      <div className="flex items-center gap-2">
        <span className={`px-2 py-0.5 rounded-lg tabular-nums ${myClockSec <= 12 ? 'bg-[#DC2626] text-white animate-pulse' : 'bg-[#0284C7] text-white'}`}>
          ⏱️ ساعتك: {myClockSec}ث
        </span>
        <span className="text-[11px] text-[#0369A1] dark:text-[#7DD3FC]">
          {isMyTurn ? 'دورك الآن ⚡' : 'بانتظار خصمك...'}
        </span>
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
        <span>ضد {oppName}:</span>
        <span className="font-black tabular-nums">{oppClockSec}ث</span>
      </div>
    </div>
  );
};

// ============================================================================
// 7. BOSS RAID ARENA (HOST & STUDENT)
// ============================================================================

export const BossRaidArenaBoard: React.FC<{
  arena: ChallengeArenaSummary | null;
  bossMaxHp: number;
  compact?: boolean;
}> = ({ arena, bossMaxHp, compact }) => {
  const maxHp = arena?.bossMaxHp || bossMaxHp || 800;
  const currentHp = typeof arena?.bossHp === 'number' ? arena.bossHp : maxHp;
  const hpPct = Math.max(0, Math.min(100, Math.round((currentHp / Math.max(1, maxHp)) * 100)));
  const defeated = currentHp <= 0;
  const hits = arena?.bossHits || [];

  return (
    <div
      className={`rounded-2xl border ${
        defeated
          ? 'bg-[#ECFDF5] dark:bg-[#0F2E24] border-[#10B981]'
          : 'bg-[#FFFBEB] dark:bg-[#2C1D0B] border-[#F59E0B]'
      } ${compact ? 'p-2.5 space-y-2' : 'p-4 space-y-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`${compact ? 'w-9 h-9 text-lg' : 'w-12 h-12 text-2xl'} rounded-xl flex items-center justify-center shadow-sm ${
              defeated ? 'bg-[#10B981] text-white' : 'bg-[#D97706] text-white'
            }`}
          >
            {defeated ? '🏆' : '⚛️'}
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-black text-[#1F1F1F] dark:text-[#FEF3C7]">
              {defeated ? 'تم سحق مفاعل الطاقة الفائق بنجاح! 🎉' : 'الزعيم: مفاعل الطاقة الفائق ⚡'}
            </h4>
            <p className="text-[11px] font-bold text-[#92400E] dark:text-[#FCD34D] tabular-nums">
              طاقة الدرع المتبقية: {currentHp} / {maxHp} ({hpPct}%)
            </p>
          </div>
        </div>
        <span className="text-xs font-black px-2.5 py-1 rounded-full bg-[#D97706] text-white tabular-nums">
          إجمالي الضرر: {arena?.bossDamageTotal || 0}⚡
        </span>
      </div>

      <div className="h-3.5 bg-black/10 dark:bg-white/10 rounded-full overflow-hidden p-0.5">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            defeated ? 'bg-[#10B981]' : hpPct <= 25 ? 'bg-[#DC2626]' : 'bg-[#F59E0B]'
          }`}
          style={{ width: `${hpPct}%` }}
        />
      </div>

      {!compact && hits.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {hits.slice(0, 6).map((h) => (
            <span
              key={h.id}
              className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                h.critical
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-white dark:bg-[#171D29] text-[#92400E] dark:text-[#FDE68A] border border-[#F59E0B]/40'
              }`}
            >
              {h.critical ? '💥 ضربة حرجة!' : '⚡'} {h.playerName} (-{h.damage})
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 8. RELAY CHAIN (HOST & STUDENT)
// ============================================================================

export const RelayChainBoard: React.FC<{
  arena: ChallengeArenaSummary | null;
  myTeamId?: string;
  myRoleIndex?: number;
  compact?: boolean;
}> = ({ arena, myTeamId, myRoleIndex = 0, compact }) => {
  const relayTeams: RelayTeamState[] = Object.values(arena?.relayTeams || {});
  const currentLink = RELAY_LINK_LABELS[myRoleIndex % 3];

  return (
    <div className="p-3 rounded-2xl bg-[#EEF2FF] dark:bg-[#1B1D40] border border-[#A5B4FC] dark:border-[#4338CA] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-[#3730A3] dark:text-[#C7D2FE]">
        <span className="inline-flex items-center gap-1.5">
          <Link2 size={15} />
          <span>سباق التتابع المترابط — فكّ الأقفال الفيزيائية بالعمل الجماعي</span>
        </span>
        {compact && currentLink && (
          <span className="px-2 py-0.5 rounded-full bg-[#4338CA] text-white text-[10px]">
            دورك: {currentLink.role}
          </span>
        )}
      </div>

      {relayTeams.length > 0 && (
        <div className={`grid gap-2 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
          {relayTeams.map((team) => {
            const pal = getTeamPalette(team.teamId, team.teamName);
            const isMine = myTeamId && team.teamId === myTeamId;
            return (
              <div
                key={team.teamId}
                className={`p-2.5 rounded-xl bg-white dark:bg-[#171D29] border space-y-1.5 ${
                  isMine ? 'border-[#4F46E5] ring-1 ring-[#4F46E5]/40' : 'border-[#C7D2FE] dark:border-[#3730A3]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-black">
                  <span className="truncate" style={{ color: pal.accent }}>
                    {team.teamName} {isMine ? '(فريقك)' : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-[#059669]">
                    <Unlock size={12} /> {team.completedLocks} قفل مفتوح
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {[0, 1, 2].map((linkIdx) => {
                    const done = team.stageIndex > linkIdx;
                    const active = team.stageIndex === linkIdx;
                    return (
                      <div
                        key={linkIdx}
                        className={`px-1.5 py-1 rounded-lg text-center text-[10px] font-black border ${
                          done
                            ? 'bg-[#D1FAE5] dark:bg-[#0F2E24] border-[#10B981] text-[#065F46] dark:text-[#6EE7B7]'
                            : active
                            ? 'bg-[#EEF2FF] dark:bg-[#252E52] border-[#4F46E5] text-[#3730A3] dark:text-[#C7D2FE]'
                            : 'bg-[#F8FAFC] dark:bg-[#131924] border-[#E2E8F0] dark:border-[#2C3548] text-[#94A3B8]'
                        }`}
                      >
                        {done ? '✓' : active ? '⚡' : <Lock size={9} className="inline" />} حلقة {linkIdx + 1}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 9. HOST MODE BADGE HELPER
// ============================================================================

export function renderNewModeIcon(mode: NewChallengeMode, size = 14) {
  switch (mode) {
    case 'point_heist':
      return <Crown size={size} />;
    case 'territory_grid':
      return <Grid size={size} />;
    case 'spot_bug':
      return <Bug size={size} />;
    case 'speed_duel':
      return <Timer size={size} />;
    case 'boss_raid':
      return <Zap size={size} />;
    case 'relay_chain':
      return <Link2 size={size} />;
    default:
      return <Target size={size} />;
  }
}

export function getNewModeBadgeStyle(mode: NewChallengeMode) {
  return NEW_CHALLENGE_MODE_MAP[mode];
}
