import {
  BattleClassOption,
  LIVE_TEAM_PRESETS,
  LiveTeamPreset,
  TeamAssignmentMode,
} from '../types';

export interface AssignedTeam {
  teamId: string;
  teamName: string;
  palette: LiveTeamPreset;
}

export interface TeamMemberLike {
  id: string;
  fullName: string;
  className: string;
  score: number;
  correctCount: number;
  answeredCount: number;
  totalTimeMs: number;
  finished: boolean;
  gender?: 'male' | 'female';
  teamId?: string;
  teamName?: string;
  livesLeft?: number;
  eliminated?: boolean;
}

export interface TeamStanding {
  teamId: string;
  teamName: string;
  palette: LiveTeamPreset;
  totalScore: number;
  memberCount: number;
  maleCount: number;
  femaleCount: number;
  finishedCount: number;
  totalCorrect: number;
  avgScore: number;
  progressPct: number;
  mvp: {
    id: string;
    fullName: string;
    className: string;
    score: number;
    correctCount: number;
  } | null;
}

export interface TugTeamsConfig {
  mode: 'open' | 'gender_battle';
  teamA: { id: string; name: string; palette: LiveTeamPreset };
  teamB: { id: string; name: string; palette: LiveTeamPreset };
}

export function getTugTeamsConfig(session?: {
  tugMatchMode?: 'open' | 'gender_battle';
  tugTeamAName?: string;
  tugTeamBName?: string;
} | null): TugTeamsConfig {
  const mode = session?.tugMatchMode === 'gender_battle' ? 'gender_battle' : 'open';
  const teamAId = 'team-atom';
  const teamBId = mode === 'gender_battle' ? 'team-girls' : 'team-energy';
  const defaultA = mode === 'gender_battle' ? 'فريق الذكور' : 'فريق الذرة';
  const defaultB = mode === 'gender_battle' ? 'فريق الإناث' : 'فريق الطاقة';
  const teamAName = (session?.tugTeamAName || '').trim() || defaultA;
  const teamBName = (session?.tugTeamBName || '').trim() || defaultB;
  return {
    mode,
    teamA: { id: teamAId, name: teamAName, palette: getTeamPalette(teamAId, teamAName) },
    teamB: { id: teamBId, name: teamBName, palette: getTeamPalette(teamBId, teamBName) },
  };
}

export interface ResolvedBattleClass {
  id: string;
  name: string;
  palette: LiveTeamPreset;
}

export function getBattleClassesConfig(session?: {
  battleClasses?: BattleClassOption[];
  level?: string;
} | null): ResolvedBattleClass[] {
  const raw = Array.isArray(session?.battleClasses) ? session!.battleClasses : [];
  const valid = raw
    .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && c.name.trim().length > 0)
    .map((c, idx) => {
      const cleanId = c.id.trim().slice(0, 64) || `cls-${idx + 1}`;
      const cleanName = c.name.trim().slice(0, 60);
      return {
        id: cleanId,
        name: cleanName,
        palette: getTeamPalette(cleanId, cleanName),
      };
    });
  if (valid.length >= 2) return valid;

  const prefix =
    session?.level === '1am'
      ? '1م'
      : session?.level === '2am'
      ? '2م'
      : session?.level === '3am'
      ? '3م'
      : session?.level === '4am'
      ? '4م'
      : 'قسم ';
  return [
    { id: 'cls-1', name: `${prefix}1`, palette: getTeamPalette('cls-1', `${prefix}1`) },
    { id: 'cls-2', name: `${prefix}2`, palette: getTeamPalette('cls-2', `${prefix}2`) },
  ];
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getTeamPalette(teamId?: string, teamName?: string): LiveTeamPreset {
  if (teamId) {
    const preset = LIVE_TEAM_PRESETS.find((t) => t.id === teamId);
    if (preset) return preset;
    const clsMatch = teamId.match(/^cls-(\d+)$/);
    if (clsMatch) {
      const idx = Math.max(0, Number(clsMatch[1]) - 1) % LIVE_TEAM_PRESETS.length;
      return LIVE_TEAM_PRESETS[idx];
    }
  }
  const seed = teamId || teamName || 'team';
  const idx = stableHash(seed) % LIVE_TEAM_PRESETS.length;
  return LIVE_TEAM_PRESETS[idx];
}

/**
 * Assigns a student to a Physics team (`auto`).
 * Note: `by_class` is merged into `class_battle` and kept here only for legacy sessions.
 */
export function assignParticipantTeam(
  uid: string,
  className: string,
  assignment: TeamAssignmentMode = 'auto',
  teamCount = 3
): AssignedTeam {
  if (assignment === 'by_class') {
    const normalizedClass = className.trim().replace(/\s+/g, ' ');
    const displayName = normalizedClass ? `فريق ${normalizedClass}` : 'فريق القسم';
    const id = `cls_${stableHash(normalizedClass.toLowerCase()).toString(36)}`;
    return {
      teamId: id.slice(0, 48),
      teamName: displayName.slice(0, 56),
      palette: getTeamPalette(id, displayName),
    };
  }

  const autoPool = LIVE_TEAM_PRESETS.slice(0, 4);
  const clampedCount = Math.max(2, Math.min(autoPool.length, Math.floor(teamCount) || 3));
  const idx = stableHash(uid || className || 'student') % clampedCount;
  const preset = autoPool[idx];
  return {
    teamId: preset.id,
    teamName: preset.name,
    palette: preset,
  };
}

export function computeTeamStandings(
  members: TeamMemberLike[],
  questionCount: number,
  presetClasses?: BattleClassOption[]
): TeamStanding[] {
  const map = new Map<string, {
    teamId: string;
    teamName: string;
    totalScore: number;
    memberCount: number;
    maleCount: number;
    femaleCount: number;
    finishedCount: number;
    totalCorrect: number;
    mvp: TeamMemberLike | null;
  }>();

  if (Array.isArray(presetClasses)) {
    presetClasses.forEach((cls) => {
      if (!cls?.id || !cls?.name?.trim()) return;
      map.set(cls.id, {
        teamId: cls.id,
        teamName: cls.name.trim(),
        totalScore: 0,
        memberCount: 0,
        maleCount: 0,
        femaleCount: 0,
        finishedCount: 0,
        totalCorrect: 0,
        mvp: null,
      });
    });
  }

  members.forEach((m) => {
    const tid = (m.teamId || '').trim() || `cls_${stableHash((m.className || 'عام').toLowerCase()).toString(36)}`;
    const tname = (m.teamName || '').trim() || (m.className ? `فريق ${m.className}` : 'فريق بدون اسم');
    const isFemale = m.gender === 'female';
    const isMale = m.gender === 'male';
    const existing = map.get(tid);
    if (!existing) {
      map.set(tid, {
        teamId: tid,
        teamName: tname,
        totalScore: m.score || 0,
        memberCount: 1,
        maleCount: isMale ? 1 : 0,
        femaleCount: isFemale ? 1 : 0,
        finishedCount: m.finished ? 1 : 0,
        totalCorrect: m.correctCount || 0,
        mvp: m,
      });
    } else {
      existing.totalScore += m.score || 0;
      existing.memberCount += 1;
      if (isMale) existing.maleCount += 1;
      if (isFemale) existing.femaleCount += 1;
      if (m.finished) existing.finishedCount += 1;
      existing.totalCorrect += m.correctCount || 0;
      if (
        !existing.mvp ||
        m.score > existing.mvp.score ||
        (m.score === existing.mvp.score && m.correctCount > existing.mvp.correctCount) ||
        (m.score === existing.mvp.score &&
          m.correctCount === existing.mvp.correctCount &&
          (m.totalTimeMs || 0) < (existing.mvp.totalTimeMs || 0))
      ) {
        existing.mvp = m;
      }
    }
  });

  const maxScoreAcrossTeams = Math.max(
    10,
    ...Array.from(map.values()).map((t) => t.totalScore),
    Math.max(1, questionCount) * 10
  );

  const standings: TeamStanding[] = Array.from(map.values()).map((entry) => {
    const palette = getTeamPalette(entry.teamId, entry.teamName);
    const avgScore = entry.memberCount > 0 ? Math.round((entry.totalScore / entry.memberCount) * 10) / 10 : 0;
    const progressPct = Math.min(100, Math.round((entry.totalScore / maxScoreAcrossTeams) * 100));
    return {
      teamId: entry.teamId,
      teamName: entry.teamName,
      palette,
      totalScore: entry.totalScore,
      memberCount: entry.memberCount,
      maleCount: entry.maleCount,
      femaleCount: entry.femaleCount,
      finishedCount: entry.finishedCount,
      totalCorrect: entry.totalCorrect,
      avgScore,
      progressPct,
      mvp: entry.mvp
        ? {
            id: entry.mvp.id,
            fullName: entry.mvp.fullName,
            className: entry.mvp.className,
            score: entry.mvp.score,
            correctCount: entry.mvp.correctCount,
          }
        : null,
    };
  });

  return standings.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.totalCorrect !== a.totalCorrect) return b.totalCorrect - a.totalCorrect;
    return b.avgScore - a.avgScore;
  });
}
