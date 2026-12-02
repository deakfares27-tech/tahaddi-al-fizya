import React, { useMemo } from 'react';
import { Check, Crown, ShieldCheck, Star, Trophy } from 'lucide-react';
import { KnockoutMatch, KnockoutPlayer, KnockoutTournamentState } from '../../types';

// ============================================================================
// DETERMINISTIC BRACKET ORDERING & TREE BUILDER HELPERS
// ============================================================================

export function extractRound1GroupNumber(matchId: string, fallbackIndex: number): number {
  const m = /^r1-m(\d+)$/i.exec(matchId || '');
  if (m) {
    const parsed = parseInt(m[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return fallbackIndex;
}

export function getOrderedRound1Matches(
  r1Matches: KnockoutMatch[],
  bracketPairOrder?: string[]
): KnockoutMatch[] {
  if (!bracketPairOrder || bracketPairOrder.length === 0) {
    return r1Matches;
  }
  const byId = new Map<string, KnockoutMatch>();
  r1Matches.forEach((m) => byId.set(m.matchId, m));

  const ordered: KnockoutMatch[] = [];
  const used = new Set<string>();
  bracketPairOrder.forEach((id) => {
    const found = byId.get(id);
    if (found && !used.has(found.matchId)) {
      ordered.push(found);
      used.add(found.matchId);
    }
  });
  r1Matches.forEach((m) => {
    if (!used.has(m.matchId)) {
      ordered.push(m);
      used.add(m.matchId);
    }
  });
  return ordered;
}

interface BracketSlot {
  uid: string | null;
  name: string;
  score?: number;
  goldStars?: number;
  silverStars?: number;
  isWinner: boolean;
  isEliminated: boolean;
  isPlaceholder: boolean;
  isMe: boolean;
}

interface BracketNode {
  nodeId: string;
  roundIndex: number;
  tag: string;
  top: BracketSlot;
  bottom: BracketSlot | null;
  isBye: boolean;
  winner: KnockoutPlayer | null;
  status: 'upcoming' | 'live' | 'completed';
  leftChildIndex?: number;
  rightChildIndex?: number;
}

function makePlayerSlot(
  player: KnockoutPlayer,
  opts: {
    score?: number;
    showScore: boolean;
    winnerUid: string | null;
    myUid?: string;
  }
): BracketSlot {
  const isWinner = !!opts.winnerUid && opts.winnerUid === player.uid;
  const isEliminated = !!opts.winnerUid && opts.winnerUid !== player.uid;
  return {
    uid: player.uid,
    name: player.fullName,
    score: opts.showScore ? opts.score : undefined,
    goldStars: player.goldStars,
    silverStars: player.silverStars,
    isWinner,
    isEliminated,
    isPlaceholder: false,
    isMe: !!opts.myUid && player.uid === opts.myUid,
  };
}

function makePlaceholderSlot(label: string): BracketSlot {
  return {
    uid: null,
    name: label,
    isWinner: false,
    isEliminated: false,
    isPlaceholder: true,
    isMe: false,
  };
}

function getStageTag(roundIndex: number, nodesInRound: number, slotIndex: number): string {
  if (nodesInRound === 1) return 'النهائي';
  if (nodesInRound === 2) return `ن${slotIndex + 1}`;
  if (nodesInRound === 4) return `ر${slotIndex + 1}`;
  if (nodesInRound === 8) return `ث${slotIndex + 1}`;
  return `د${roundIndex + 1}-${slotIndex + 1}`;
}

function buildProjectedBracketRounds(
  tournament: KnockoutTournamentState,
  myUid?: string
): BracketNode[][] {
  const actualRounds: KnockoutMatch[][] = tournament.roundsHistory.map((h) => h.matches);
  if (tournament.matches.length > 0 && tournament.phase !== 'draw') {
    actualRounds.push(tournament.matches);
  }
  if (actualRounds.length === 0) return [];

  const r1Raw = actualRounds[0];
  if (!r1Raw || r1Raw.length === 0) return [];

  const orderedR1 = getOrderedRound1Matches(r1Raw, tournament.bracketPairOrder);
  const currentRoundIdx = actualRounds.length - 1;

  const rounds: BracketNode[][] = [];

  // Round 0 (Round 1 leaf matches in bracketPairOrder)
  const r0Nodes: BracketNode[] = orderedR1.map((m, idx) => {
    const groupNum = extractRound1GroupNumber(m.matchId, idx + 1);
    const isCompleted = !!m.winnerUid;
    const isLive =
      !isCompleted && currentRoundIdx === 0 && tournament.phase === 'dueling';
    const showScore =
      !m.isBye && (isCompleted || isLive || m.p1Score > 0 || m.p2Score > 0);
    const winner =
      m.winnerUid === m.p1.uid
        ? m.p1
        : m.p2 && m.winnerUid === m.p2.uid
        ? m.p2
        : null;

    return {
      nodeId: m.matchId,
      roundIndex: 0,
      tag: orderedR1.length === 1 ? 'النهائي' : `م${groupNum}`,
      top: makePlayerSlot(m.p1, {
        score: m.p1Score,
        showScore,
        winnerUid: m.winnerUid,
        myUid,
      }),
      bottom: m.p2
        ? makePlayerSlot(m.p2, {
            score: m.p2Score,
            showScore,
            winnerUid: m.winnerUid,
            myUid,
          })
        : null,
      isBye: !!m.isBye || !m.p2,
      winner,
      status: isCompleted ? 'completed' : isLive ? 'live' : 'upcoming',
    };
  });
  rounds.push(r0Nodes);

  // Subsequent rounds r = 1, 2, ... until we converge to 1 Grand Final node
  let r = 1;
  while (rounds[r - 1].length > 1 && r < 10) {
    const prev = rounds[r - 1];
    const nextCount = Math.ceil(prev.length / 2);
    const actualThisRound = actualRounds[r];
    const nextNodes: BracketNode[] = [];

    for (let i = 0; i < nextCount; i++) {
      const c1Idx = i * 2;
      const c2Idx = i * 2 + 1 < prev.length ? i * 2 + 1 : undefined;
      const c1 = prev[c1Idx];
      const c2 = c2Idx !== undefined ? prev[c2Idx] : undefined;
      const tag = getStageTag(r, nextCount, i);
      const actualM = actualThisRound?.[i];

      if (actualM) {
        const isCompleted = !!actualM.winnerUid;
        const isLive =
          !isCompleted && currentRoundIdx === r && tournament.phase === 'dueling';
        const showScore =
          !actualM.isBye &&
          (isCompleted || isLive || actualM.p1Score > 0 || actualM.p2Score > 0);
        const winner =
          actualM.winnerUid === actualM.p1.uid
            ? actualM.p1
            : actualM.p2 && actualM.winnerUid === actualM.p2.uid
            ? actualM.p2
            : null;

        nextNodes.push({
          nodeId: actualM.matchId,
          roundIndex: r,
          tag,
          top: makePlayerSlot(actualM.p1, {
            score: actualM.p1Score,
            showScore,
            winnerUid: actualM.winnerUid,
            myUid,
          }),
          bottom: actualM.p2
            ? makePlayerSlot(actualM.p2, {
                score: actualM.p2Score,
                showScore,
                winnerUid: actualM.winnerUid,
                myUid,
              })
            : null,
          isBye: !!actualM.isBye || !actualM.p2,
          winner,
          status: isCompleted ? 'completed' : isLive ? 'live' : 'upcoming',
          leftChildIndex: c1Idx,
          rightChildIndex: c2Idx,
        });
      } else {
        // Projected future round populated automatically with winners as soon as earlier rounds finish
        const topSlot = c1.winner
          ? makePlayerSlot(c1.winner, {
              showScore: false,
              winnerUid: null,
              myUid,
            })
          : makePlaceholderSlot(`فائز ${c1.tag}`);

        const bottomSlot = c2
          ? c2.winner
            ? makePlayerSlot(c2.winner, {
                showScore: false,
                winnerUid: null,
                myUid,
              })
            : makePlaceholderSlot(`فائز ${c2.tag}`)
          : null;

        const isProjectedBye = !c2;
        nextNodes.push({
          nodeId: `proj-r${r + 1}-m${i + 1}`,
          roundIndex: r,
          tag,
          top: topSlot,
          bottom: bottomSlot,
          isBye: isProjectedBye,
          winner: isProjectedBye ? c1.winner : null,
          status: 'upcoming',
          leftChildIndex: c1Idx,
          rightChildIndex: c2Idx,
        });
      }
    }

    rounds.push(nextNodes);
    r++;
  }

  return rounds;
}

// ============================================================================
// CHAMPIONS TROPHY SVG (IRIDESCENT METALLIC CUP LIKE REFERENCE BRACKET)
// ============================================================================

const ChampionsCenterTrophy: React.FC<{ isCrowned?: boolean }> = ({ isCrowned = false }) => (
  <svg viewBox="0 0 130 148" className="w-[92px] h-[104px] sm:w-[112px] sm:h-[126px] drop-shadow-[0_0_24px_rgba(56,189,248,0.45)]">
    <defs>
      <linearGradient id="uclCupBody" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={isCrowned ? '#FEF08A' : '#E2E8F0'} />
        <stop offset="35%" stopColor={isCrowned ? '#FACC15' : '#38BDF8'} />
        <stop offset="68%" stopColor={isCrowned ? '#F59E0B' : '#7C3AED'} />
        <stop offset="100%" stopColor={isCrowned ? '#B45309' : '#EC4899'} />
      </linearGradient>
      <linearGradient id="uclCupMetal" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#94A3B8" />
        <stop offset="45%" stopColor="#FFFFFF" />
        <stop offset="100%" stopColor="#64748B" />
      </linearGradient>
      <radialGradient id="uclCupGlow" cx="50%" cy="46%" r="50%">
        <stop offset="0%" stopColor={isCrowned ? 'rgba(250,204,21,0.55)' : 'rgba(56,189,248,0.42)'} />
        <stop offset="100%" stopColor="rgba(5,12,68,0)" />
      </radialGradient>
    </defs>

    <circle cx="65" cy="68" r="60" fill="url(#uclCupGlow)" />

    {/* Iconic Big Ears / Handles */}
    <path
      d="M42,26 C14,8 8,44 26,64 C34,72 44,74 47,76"
      fill="none"
      stroke="url(#uclCupMetal)"
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    <path
      d="M88,26 C116,8 122,44 104,64 C96,72 86,74 83,76"
      fill="none"
      stroke="url(#uclCupMetal)"
      strokeWidth="6.5"
      strokeLinecap="round"
    />

    {/* Cup Rim */}
    <ellipse cx="65" cy="24" rx="25" ry="6" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2" />

    {/* Cup Body */}
    <path
      d="M40,24 L90,24 L82,78 C79,95 51,95 48,78 Z"
      fill="url(#uclCupBody)"
      stroke="#E2E8F0"
      strokeWidth="2"
    />
    {/* Specular Highlight */}
    <path
      d="M50,32 L54,75"
      stroke="#FFFFFF"
      strokeWidth="4"
      strokeLinecap="round"
      opacity="0.7"
    />
    {/* Star Emblem */}
    <polygon
      points="65,40 68.5,48.5 77.5,49 70.5,54.8 72.8,63.5 65,58.5 57.2,63.5 59.5,54.8 52.5,49 61.5,48.5"
      fill="#FFFFFF"
      opacity="0.92"
    />

    {/* Stem & Pedestal */}
    <path d="M57,91 L73,91 L76,112 L54,112 Z" fill="url(#uclCupMetal)" />
    <rect
      x="43"
      y="112"
      width="44"
      height="12"
      rx="4"
      fill="#1E293B"
      stroke={isCrowned ? '#FACC15' : '#38BDF8'}
      strokeWidth="2"
    />
    <rect
      x="36"
      y="124"
      width="58"
      height="10"
      rx="4"
      fill="#0F172A"
      stroke="#94A3B8"
      strokeWidth="1.5"
    />
  </svg>
);

// ============================================================================
// SINGLE PLAYER BAR (OUTER ROUND 1 BAR — SILVER LEFT / CYAN RIGHT)
// ============================================================================

const LeafPlayerBar: React.FC<{
  slot: BracketSlot | null;
  side: 'left' | 'right';
  isByeEmpty?: boolean;
}> = ({ slot, side, isByeEmpty = false }) => {
  if (!slot || isByeEmpty) {
    return (
      <div
        dir="rtl"
        className={`h-[30px] px-2.5 rounded-md border flex items-center justify-between text-[11px] font-bold ${
          side === 'left'
            ? 'bg-[#B8C4D4]/25 border-[#CBD5E1]/35 text-slate-300'
            : 'bg-[#06B6D4]/15 border-[#22D3EE]/35 text-cyan-200'
        }`}
      >
        <span className="truncate opacity-80">عبور تلقائي</span>
        <ShieldCheck size={12} className="shrink-0 opacity-80" />
      </div>
    );
  }

  const baseTone =
    slot.isWinner
      ? 'bg-[#ECFDF5] border-[#34D399] text-[#064E3B] shadow-[0_0_12px_rgba(52,211,153,0.45)]'
      : slot.isEliminated
      ? side === 'left'
        ? 'bg-[#94A3B8]/55 border-[#94A3B8]/40 text-[#0F172A]/65'
        : 'bg-[#0891B2]/45 border-[#22D3EE]/35 text-cyan-100/65'
      : side === 'left'
      ? 'bg-[#D6DEE8] border-[#F1F5F9] text-[#0B132B]'
      : 'bg-[#18BCE6] border-[#67E8F9] text-[#041C2C]';

  const meRing = slot.isMe ? 'ring-2 ring-[#FACC15] ring-offset-1 ring-offset-[#07166B]' : '';

  return (
    <div
      dir="rtl"
      className={`h-[30px] px-2.5 rounded-md border flex items-center justify-between gap-1.5 transition-all ${baseTone} ${meRing}`}
    >
      <div className="min-w-0 flex items-center gap-1">
        {slot.isWinner && (
          <Check size={12} className="shrink-0 text-[#059669] stroke-[3]" />
        )}
        <span
          className={`text-[11px] font-black truncate ${
            slot.isEliminated ? 'line-through decoration-current/60' : ''
          }`}
        >
          {slot.name}
        </span>
        {(slot.goldStars ?? 0) > 0 && (
          <Star size={10} className="shrink-0 text-[#D97706] fill-[#FACC15]" />
        )}
      </div>
      {typeof slot.score === 'number' && (
        <span
          className={`shrink-0 px-1.5 py-0.2 rounded text-[10px] font-black tabular-nums ${
            slot.isWinner
              ? 'bg-[#059669] text-white'
              : 'bg-[#0F172A]/20 text-current'
          }`}
        >
          {slot.score}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// INNER ROUND MATCH CARD (QF / SF ADVANCING MATCHUP BOX)
// ============================================================================

const InnerMatchCard: React.FC<{
  node: BracketNode;
  side: 'left' | 'right';
}> = ({ node, side }) => {
  const borderClass =
    node.status === 'live'
      ? 'border-[#FACC15] shadow-[0_0_16px_rgba(250,204,21,0.35)]'
      : side === 'left'
      ? 'border-[#CBD5E1]/75'
      : 'border-[#22D3EE]/80';

  const renderRow = (slot: BracketSlot | null, idx: number) => {
    if (!slot) {
      return (
        <div
          key={idx}
          dir="rtl"
          className="h-[26px] px-2 flex items-center justify-between text-[10px] font-bold text-slate-300/75"
        >
          <span className="truncate">عبور مباشر</span>
          <ShieldCheck size={11} className="shrink-0 text-emerald-300" />
        </div>
      );
    }

    const rowBg = slot.isWinner
      ? 'bg-emerald-500/25 text-emerald-100'
      : slot.isEliminated
      ? 'opacity-50 text-slate-300'
      : slot.isPlaceholder
      ? 'text-slate-300/80'
      : side === 'left'
      ? 'bg-white/10 text-white'
      : 'bg-cyan-400/15 text-cyan-50';

    return (
      <div
        key={idx}
        dir="rtl"
        className={`h-[26px] px-2 flex items-center justify-between gap-1 text-[10.5px] font-black transition-colors ${rowBg} ${
          slot.isMe ? 'ring-1 ring-inset ring-[#FACC15]' : ''
        }`}
      >
        <span className="truncate inline-flex items-center gap-1 min-w-0">
          {slot.isWinner && <Check size={10} className="shrink-0 text-emerald-300 stroke-[3]" />}
          <span
            className={`truncate ${
              slot.isPlaceholder ? 'font-bold opacity-85' : ''
            } ${slot.isEliminated ? 'line-through' : ''}`}
          >
            {slot.name}
          </span>
        </span>
        {typeof slot.score === 'number' && (
          <span
            className={`shrink-0 px-1 rounded text-[9.5px] font-black tabular-nums ${
              slot.isWinner ? 'bg-emerald-500 text-white' : 'bg-white/15 text-white'
            }`}
          >
            {slot.score}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      className={`w-full rounded-lg border bg-[#0B174A]/95 overflow-hidden backdrop-blur-sm ${borderClass}`}
    >
      <div className="divide-y divide-white/15">
        {renderRow(node.top, 0)}
        {renderRow(node.bottom, 1)}
      </div>
    </div>
  );
};

// ============================================================================
// MAIN SYMMETRIC CHAMPIONS-LEAGUE-STYLE TOURNAMENT BRACKET VIEW
// ============================================================================

export const KnockoutBracketView: React.FC<{
  tournament: KnockoutTournamentState;
  sessionTitle: string;
  myUid?: string;
}> = ({ tournament, sessionTitle, myUid }) => {
  const treeRounds = useMemo(
    () => buildProjectedBracketRounds(tournament, myUid),
    [tournament, myUid]
  );

  if (treeRounds.length === 0) return null;

  const totalRounds = treeRounds.length;
  const finalNode = treeRounds[totalRounds - 1][0];

  // Special Compact Layout when only 2 players exist total (Direct Final)
  if (totalRounds === 1) {
    return (
      <div className="relative overflow-hidden rounded-[24px] border-2 border-[#2A4BD7]/80 bg-gradient-to-br from-[#040B3E] via-[#091D7D] to-[#040A38] text-white p-4 sm:p-6 shadow-xl">
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div className="text-center space-y-1">
            <p className="text-[11px] font-black tracking-widest text-cyan-300 uppercase">
              الطريق إلى الكأس · {sessionTitle}
            </p>
            <h4 className="text-base sm:text-lg font-black text-white">
              شبكة النهائي المباشر
            </h4>
          </div>

          <div
            dir="ltr"
            className="w-full max-w-xl grid grid-cols-1 sm:grid-cols-11 gap-3 items-center"
          >
            <div className="sm:col-span-4">
              <LeafPlayerBar slot={finalNode.top} side="left" />
            </div>
            <div className="sm:col-span-3 flex flex-col items-center">
              <ChampionsCenterTrophy isCrowned={!!tournament.champion} />
              <span className="mt-1 px-3 py-0.5 rounded-full bg-[#0B174A] border border-[#FACC15] text-[#FEF08A] text-[11px] font-black">
                النهائي الكبير
              </span>
            </div>
            <div className="sm:col-span-4">
              <LeafPlayerBar
                slot={finalNode.bottom}
                side="right"
                isByeEmpty={finalNode.isBye}
              />
            </div>
          </div>

          {tournament.champion && (
            <div className="px-4 py-2 rounded-full bg-[#FACC15]/20 border border-[#FACC15] text-[#FEF08A] text-xs sm:text-sm font-black inline-flex items-center gap-2">
              <Crown size={16} className="text-[#FACC15]" />
              <span>البطل المتوّج: {tournament.champion.fullName}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Split treeRounds[0 .. totalRounds - 2] cleanly into Left Wing (root = sf[0]) and Right Wing (root = sf[1])
  const wingDepth = totalRounds - 1; // number of columns per wing
  const leftIndicesByRound: number[][] = Array.from({ length: wingDepth }, () => []);
  const rightIndicesByRound: number[][] = Array.from({ length: wingDepth }, () => []);

  leftIndicesByRound[wingDepth - 1] = [0];
  rightIndicesByRound[wingDepth - 1] = treeRounds[wingDepth - 1].length > 1 ? [1] : [];

  for (let r = wingDepth - 1; r >= 1; r--) {
    const collectChildren = (parentIndices: number[]) => {
      const out: number[] = [];
      parentIndices.forEach((pIdx) => {
        const node = treeRounds[r][pIdx];
        if (!node) return;
        if (typeof node.leftChildIndex === 'number') out.push(node.leftChildIndex);
        if (typeof node.rightChildIndex === 'number') out.push(node.rightChildIndex);
      });
      return out;
    };
    leftIndicesByRound[r - 1] = collectChildren(leftIndicesByRound[r]);
    rightIndicesByRound[r - 1] = collectChildren(rightIndicesByRound[r]);
  }

  const leftWingRounds: BracketNode[][] = leftIndicesByRound.map((idxs, r) =>
    idxs.map((i) => treeRounds[r][i]).filter(Boolean)
  );
  const rightWingRounds: BracketNode[][] = rightIndicesByRound.map((idxs, r) =>
    idxs.map((i) => treeRounds[r][i]).filter(Boolean)
  );

  // Exact Pixel Layout Geometry
  const PAD_X = 16;
  const PAD_TOP = 24;
  const PAD_BOTTOM = 24;
  const SLOT_H = 92;
  const LEAF_W = 162;
  const FORK_GAP = 42;
  const INNER_W = 148;
  const INNER_GAP = 46;
  const CENTER_LEAD = 38;
  const CENTER_W = 188;

  const maxLeaves = Math.max(leftWingRounds[0].length, rightWingRounds[0].length, 1);
  const innerHeight = Math.max(200, maxLeaves * SLOT_H);
  const totalHeight = PAD_TOP + innerHeight + PAD_BOTTOM;

  const innerColsCount = Math.max(0, wingDepth - 1);
  const wingWidth =
    LEAF_W +
    FORK_GAP +
    innerColsCount * (INNER_W + INNER_GAP) +
    CENTER_LEAD;

  const xCenterStart = PAD_X + wingWidth;
  const xCenterMid = xCenterStart + CENTER_W / 2;
  const xCenterEnd = xCenterStart + CENTER_W;
  const totalWidth = xCenterEnd + wingWidth + PAD_X;

  const mirrorX = (x: number) => totalWidth - x;

  // Compute exact Y center for every node in a wing
  const computeWingY = (wingRounds: BracketNode[][]): number[][] => {
    const ys: number[][] = [];
    const leafCount = Math.max(1, wingRounds[0].length);
    const leafYs = wingRounds[0].map(
      (_, i) => PAD_TOP + ((i + 0.5) / leafCount) * innerHeight
    );
    ys.push(leafYs);

    for (let r = 1; r < wingRounds.length; r++) {
      const prevYs = ys[r - 1];
      const currYs = wingRounds[r].map((_, j) => {
        const y1 = prevYs[j * 2];
        const y2 = prevYs[j * 2 + 1];
        if (typeof y1 === 'number' && typeof y2 === 'number') return (y1 + y2) / 2;
        if (typeof y1 === 'number') return y1;
        return PAD_TOP + innerHeight / 2;
      });
      ys.push(currYs);
    }
    return ys;
  };

  const leftYs = computeWingY(leftWingRounds);
  const rightYs = computeWingY(rightWingRounds);

  // X coordinates for a wing in Left-coordinate space (mirrored for Right)
  const getColBoundsLeft = (r: number) => {
    if (r === 0) {
      const x1 = PAD_X;
      const x2 = PAD_X + LEAF_W;
      const forkX = x2 + 20;
      const outX = x2 + FORK_GAP;
      return { x1, x2, forkX, outX };
    }
    const x1 = PAD_X + LEAF_W + FORK_GAP + (r - 1) * (INNER_W + INNER_GAP);
    const x2 = x1 + INNER_W;
    const forkX = x2 + 20;
    const outX = r === wingDepth - 1 ? xCenterStart : x2 + INNER_GAP;
    return { x1, x2, forkX, outX };
  };

  interface ConnectorLine {
    key: string;
    d: string;
    color: string;
    highlighted: boolean;
  }

  interface PillBadgePos {
    key: string;
    x: number;
    y: number;
    label: string;
    side: 'left' | 'right';
    highlighted: boolean;
  }

  const lines: ConnectorLine[] = [];
  const badges: PillBadgePos[] = [];

  const buildWingGeometry = (
    side: 'left' | 'right',
    wingRounds: BracketNode[][],
    ys: number[][]
  ) => {
    const baseStroke = side === 'left' ? '#CBD5E1' : '#22D3EE';
    const tx = (x: number) => (side === 'left' ? x : mirrorX(x));

    // 1) Round 0 Leaf forks (joining top & bottom player bars into the R1 badge elbow)
    const c0 = getColBoundsLeft(0);
    wingRounds[0].forEach((node, idx) => {
      const yMid = ys[0][idx];
      const yTop = yMid - 18;
      const yBot = yMid + 18;
      const xEdge = tx(c0.x2);
      const xFork = tx(c0.forkX);
      const isDone = node.status === 'completed';

      lines.push({
        key: `${side}-r0-fork-${idx}`,
        d: `M ${xEdge} ${yTop} H ${xFork} V ${yBot} H ${xEdge}`,
        color: isDone ? '#FACC15' : baseStroke,
        highlighted: isDone,
      });

      // Badge on fork elbow (like R16-1 .. R16-8 in the reference image!)
      badges.push({
        key: `${side}-r0-badge-${idx}`,
        x: xFork,
        y: yMid,
        label: node.tag,
        side,
        highlighted: isDone,
      });

      // If wingDepth === 1 (e.g. 4 players: R1 connects straight to Center Trophy!)
      if (wingDepth === 1) {
        const xTarget = tx(xCenterStart);
        lines.push({
          key: `${side}-r0-to-center-${idx}`,
          d: `M ${xFork} ${yMid} H ${xTarget}`,
          color: isDone ? '#FACC15' : baseStroke,
          highlighted: isDone,
        });
      }
    });

    // 2) Connectors from Round r-1 -> Round r (for r = 1 .. wingDepth - 1)
    for (let r = 1; r < wingDepth; r++) {
      const prevCol = getColBoundsLeft(r - 1);
      const currCol = getColBoundsLeft(r);
      const prevNodes = wingRounds[r - 1];
      const currNodes = wingRounds[r];

      currNodes.forEach((node, j) => {
        const yMid = ys[r][j];
        const y1 = ys[r - 1][j * 2];
        const y2 = ys[r - 1][j * 2 + 1];
        const child1 = prevNodes[j * 2];
        const child2 = prevNodes[j * 2 + 1];

        const xPrevAnchor = tx(r === 1 ? prevCol.forkX : prevCol.x2);
        const xCurrIn = tx(currCol.x1);
        const xJoin = tx(
          r === 1
            ? (prevCol.forkX + currCol.x1) / 2
            : (prevCol.x2 + currCol.x1) / 2
        );

        if (typeof y1 === 'number' && typeof y2 === 'number') {
          const c1Done = child1?.status === 'completed';
          const c2Done = child2?.status === 'completed';
          lines.push({
            key: `${side}-r${r}-in1-${j}`,
            d: `M ${xPrevAnchor} ${y1} H ${xJoin} V ${yMid}`,
            color: c1Done ? '#FACC15' : baseStroke,
            highlighted: !!c1Done,
          });
          lines.push({
            key: `${side}-r${r}-in2-${j}`,
            d: `M ${xPrevAnchor} ${y2} H ${xJoin} V ${yMid}`,
            color: c2Done ? '#FACC15' : baseStroke,
            highlighted: !!c2Done,
          });
          lines.push({
            key: `${side}-r${r}-stem-${j}`,
            d: `M ${xJoin} ${yMid} H ${xCurrIn}`,
            color: c1Done && c2Done ? '#FACC15' : baseStroke,
            highlighted: !!(c1Done && c2Done),
          });
        } else if (typeof y1 === 'number') {
          const c1Done = child1?.status === 'completed';
          lines.push({
            key: `${side}-r${r}-single-${j}`,
            d: `M ${xPrevAnchor} ${y1} H ${xCurrIn}`,
            color: c1Done ? '#FACC15' : baseStroke,
            highlighted: !!c1Done,
          });
        }

        // Badge sits neatly on the inner side of the card (like QF1, SF1 in reference!)
        const isNodeDone = node.status === 'completed';
        if (r === wingDepth - 1) {
          const xOut = tx(currCol.x2);
          const xCenterEdge = tx(xCenterStart);
          const xBadge = (xOut + xCenterEdge) / 2;
          lines.push({
            key: `${side}-sf-to-center-${j}`,
            d: `M ${xOut} ${yMid} H ${xCenterEdge}`,
            color: isNodeDone ? '#FACC15' : baseStroke,
            highlighted: isNodeDone,
          });
          badges.push({
            key: `${side}-sf-badge-${j}`,
            x: xBadge,
            y: yMid,
            label: node.tag,
            side,
            highlighted: isNodeDone,
          });
        } else {
          badges.push({
            key: `${side}-r${r}-badge-${j}`,
            x: xJoin,
            y: yMid,
            label: node.tag,
            side,
            highlighted: isNodeDone,
          });
        }
      });
    }
  };

  buildWingGeometry('left', leftWingRounds, leftYs);
  buildWingGeometry('right', rightWingRounds, rightYs);

  const statusPillText =
    tournament.phase === 'coronation'
      ? '🏆 البطولة مكتملة'
      : tournament.phase === 'round_results'
      ? `شبكة محدثة بعد ${tournament.roundLabel}`
      : tournament.phase === 'dueling'
      ? `جارية الآن · ${tournament.roundLabel}`
      : `الشبكة الرسمية · ${tournament.roundLabel}`;

  return (
    <div className="relative overflow-hidden rounded-[24px] border-2 border-[#2948B8]/80 bg-gradient-to-br from-[#050C44] via-[#091C7A] to-[#040A38] text-white shadow-xl">
      {/* Subtle Champions-League Geometric Light Ribbons */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 500"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
      >
        <path
          d="M-60,420 Q220,140 520,540"
          fill="none"
          stroke="#38BDF8"
          strokeWidth="2.5"
        />
        <path
          d="M120,-40 Q460,260 980,80"
          fill="none"
          stroke="#6366F1"
          strokeWidth="3"
        />
        <path
          d="M660,-30 Q760,280 1060,460"
          fill="none"
          stroke="#22D3EE"
          strokeWidth="2"
        />
      </svg>

      {/* Top Header Strip */}
      <div className="relative z-10 px-4 pt-4 pb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/10 border border-cyan-300/40 flex items-center justify-center shrink-0">
            <Trophy size={16} className="text-[#FACC15]" />
          </div>
          <div className="min-w-0">
            <p className="text-[10.5px] font-black text-cyan-300 tracking-wide truncate">
              الطريق إلى الكأس · {sessionTitle}
            </p>
            <h4 className="text-sm sm:text-base font-black text-white truncate">
              الشبكة الإقصائية الكاملة للبطولة
            </h4>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-black">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-slate-200 border border-slate-300/40">
            <span className="w-2 h-2 rounded-full bg-[#D6DEE8]" />
            المسار الفضي
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-200 border border-cyan-400/45">
            <span className="w-2 h-2 rounded-full bg-[#18BCE6]" />
            المسار السماوي
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-[#FACC15]/20 border border-[#FACC15]/60 text-[#FEF08A]">
            {statusPillText}
          </span>
        </div>
      </div>

      {/* Scrollable Symmetric Bracket Canvas */}
      <div className="relative z-10 overflow-x-auto custom-scroll px-2 py-3">
        <div
          dir="ltr"
          className="relative mx-auto select-none"
          style={{ width: `${totalWidth}px`, height: `${totalHeight}px` }}
        >
          {/* Layer 1: Exact Orthogonal SVG Connector Lines */}
          <svg
            width={totalWidth}
            height={totalHeight}
            viewBox={`0 0 ${totalWidth} ${totalHeight}`}
            className="absolute inset-0 pointer-events-none"
          >
            {lines.map((line) => (
              <path
                key={line.key}
                d={line.d}
                fill="none"
                stroke={line.color}
                strokeWidth={line.highlighted ? 2.6 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={line.highlighted ? 0.98 : 0.78}
              />
            ))}
          </svg>

          {/* Layer 2: Left Wing Match Cards */}
          {leftWingRounds.map((roundNodes, r) => {
            const col = getColBoundsLeft(r);
            return roundNodes.map((node, idx) => {
              const yMid = leftYs[r][idx];
              if (r === 0) {
                return (
                  <div
                    key={`left-r0-${node.nodeId}`}
                    className="absolute flex flex-col justify-between"
                    style={{
                      left: `${col.x1}px`,
                      top: `${yMid - 33}px`,
                      width: `${LEAF_W}px`,
                      height: '66px',
                    }}
                  >
                    <LeafPlayerBar slot={node.top} side="left" />
                    <LeafPlayerBar
                      slot={node.bottom}
                      side="left"
                      isByeEmpty={node.isBye}
                    />
                  </div>
                );
              }
              return (
                <div
                  key={`left-r${r}-${node.nodeId}`}
                  className="absolute"
                  style={{
                    left: `${col.x1}px`,
                    top: `${yMid - 27}px`,
                    width: `${INNER_W}px`,
                  }}
                >
                  <InnerMatchCard node={node} side="left" />
                </div>
              );
            });
          })}

          {/* Layer 3: Right Wing Match Cards (Mirrored Symmetry) */}
          {rightWingRounds.map((roundNodes, r) => {
            const col = getColBoundsLeft(r);
            const mirroredLeft = mirrorX(col.x2);
            return roundNodes.map((node, idx) => {
              const yMid = rightYs[r][idx];
              if (r === 0) {
                return (
                  <div
                    key={`right-r0-${node.nodeId}`}
                    className="absolute flex flex-col justify-between"
                    style={{
                      left: `${mirroredLeft}px`,
                      top: `${yMid - 33}px`,
                      width: `${LEAF_W}px`,
                      height: '66px',
                    }}
                  >
                    <LeafPlayerBar slot={node.top} side="right" />
                    <LeafPlayerBar
                      slot={node.bottom}
                      side="right"
                      isByeEmpty={node.isBye}
                    />
                  </div>
                );
              }
              return (
                <div
                  key={`right-r${r}-${node.nodeId}`}
                  className="absolute"
                  style={{
                    left: `${mirroredLeft}px`,
                    top: `${yMid - 27}px`,
                    width: `${INNER_W}px`,
                  }}
                >
                  <InnerMatchCard node={node} side="right" />
                </div>
              );
            });
          })}

          {/* Layer 4: Junction Round Pills (م1..م8, ر1..ر4, ن1..ن2 — exactly like R16/QF/SF badges!) */}
          {badges.map((b) => (
            <div
              key={b.key}
              dir="rtl"
              className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[9.5px] font-black leading-none border shadow-sm whitespace-nowrap ${
                b.highlighted
                  ? 'bg-[#B45309] border-[#FDE047] text-[#FEF9C3]'
                  : b.side === 'left'
                  ? 'bg-[#0B174A] border-[#CBD5E1] text-white'
                  : 'bg-[#0B174A] border-[#22D3EE] text-cyan-200'
              }`}
              style={{ left: `${b.x}px`, top: `${b.y}px` }}
            >
              {b.label}
            </div>
          ))}

          {/* Layer 5: Center Champions Trophy + Grand Final Card */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center text-center"
            style={{
              left: `${xCenterMid}px`,
              top: `${totalHeight / 2}px`,
              width: `${CENTER_W - 12}px`,
            }}
          >
            <span
              dir="rtl"
              className="mb-1 px-2.5 py-0.5 rounded-full bg-[#FACC15]/20 border border-[#FACC15]/70 text-[#FEF08A] text-[10px] font-black"
            >
              النهائي الكبير
            </span>

            <ChampionsCenterTrophy isCrowned={!!tournament.champion} />

            {/* Final Matchup / Champion Card below the Trophy */}
            <div className="w-full mt-1">
              {tournament.champion ? (
                <div
                  dir="rtl"
                  className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#B45309] border border-[#FEF08A] text-white shadow-lg space-y-0.5"
                >
                  <p className="text-[9.5px] font-bold text-[#FEF08A] flex items-center justify-center gap-1">
                    <Crown size={11} /> بطل البطولة
                  </p>
                  <p className="text-xs font-black truncate">{tournament.champion.fullName}</p>
                </div>
              ) : (
                <div
                  dir="rtl"
                  className="rounded-xl border border-[#FACC15]/60 bg-[#08123D]/95 overflow-hidden divide-y divide-white/15"
                >
                  {[finalNode.top, finalNode.bottom].map((slot, idx) => (
                    <div
                      key={idx}
                      className={`px-2 py-1 flex items-center justify-between gap-1 text-[10.5px] font-black ${
                        slot?.isWinner
                          ? 'bg-emerald-500/25 text-emerald-100'
                          : slot?.isPlaceholder
                          ? 'text-slate-300/80'
                          : 'text-white'
                      }`}
                    >
                      <span className="truncate">
                        {slot ? slot.name : 'بانتظار المتأهل'}
                      </span>
                      {slot && typeof slot.score === 'number' && (
                        <span className="shrink-0 px-1 rounded bg-white/15 text-[9.5px] tabular-nums">
                          {slot.score}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Helpful mobile horizontal scroll hint */}
      <div className="relative z-10 px-4 pb-2.5 flex items-center justify-between text-[10.5px] font-semibold text-blue-200/75">
        <span>المواجهات محدّدة مسبقاً على الشبكة — لا حاجة لإعادة العجلة في الأدوار الموالية</span>
        <span className="sm:hidden">اسحب أفقياً لعرض كامل الشبكة ↔</span>
      </div>
    </div>
  );
};
