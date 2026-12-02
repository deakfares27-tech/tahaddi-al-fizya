export type GradeLevel = '1am' | '2am' | '3am' | '4am';

export const GRADE_LEVEL_LABELS: Record<GradeLevel, string> = {
  '1am': 'سنة 1 متوسط',
  '2am': 'سنة 2 متوسط',
  '3am': 'سنة 3 متوسط',
  '4am': 'سنة 4 متوسط',
};

export const GRADE_LEVEL_LIST: { value: GradeLevel; label: string; short: string }[] = [
  { value: '1am', label: 'سنة 1 متوسط', short: '1م' },
  { value: '2am', label: 'سنة 2 متوسط', short: '2م' },
  { value: '3am', label: 'سنة 3 متوسط', short: '3م' },
  { value: '4am', label: 'سنة 4 متوسط', short: '4م' },
];

export interface Student {
  id: string;
  name: string;
  gender: 'male' | 'female';
  participating?: boolean;
}

export interface ClassGroup {
  id: string;
  name: string;
  level: GradeLevel;
  students: Student[];
}

export type QuestionType =
  | 'mcq'
  | 'true_false'
  | 'matching'
  | 'drag_fill'
  | 'drag_word'
  | 'classify'
  | 'ordering'
  | 'find_error';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'اختيار من متعدد',
  true_false: 'صح أم خطأ',
  matching: 'ربط بين العبارات',
  drag_fill: 'سحب لإكمال العبارة',
  drag_word: 'سحب الكلمات / الحروف',
  classify: 'تصنيف البطاقات',
  ordering: 'الترتيب التسلسلي',
  find_error: 'اكتشف الخطأ',
};

export const ALL_QUESTION_TYPES: QuestionType[] = [
  'mcq',
  'true_false',
  'matching',
  'drag_fill',
  'drag_word',
  'classify',
  'ordering',
  'find_error',
];

export interface MatchingPair {
  left: string;
  right: string;
}

export interface ClassifyItem {
  text: string;
  categoryIndex: number;
}

export interface Question {
  id: number;
  type?: QuestionType;
  question: string;
  options: string[];
  correctAnswer: number;
  pairs?: MatchingPair[];
  fillTemplate?: string;
  correctTokens?: string[];
  distractorTokens?: string[];
  ordered?: boolean;
  ltrTokens?: boolean;
  categories?: string[];
  classifyItems?: ClassifyItem[];
  orderItems?: string[];
  orderDirectionLabel?: string;
  errorSegments?: string[];
  errorIndex?: number;
  correctionOptions?: string[];
  correctCorrectionIndex?: number;
  level?: GradeLevel;
  topic?: string;
}

export type LiveSessionStatus = 'waiting' | 'countdown' | 'active' | 'finished';

export type LiveGameMode =
  | 'classic'
  | 'teams'
  | 'class_battle'
  | 'survival'
  | 'two_team_arena'
  | 'tug_of_war'
  | 'rocket_race'
  | 'balance_scale'
  | 'rowing_race'
  | 'tower_builder'
  | 'circuit_rush'
  | 'mountain_climb'
  | 'penalty_shootout'
  | 'pass_torch'
  | 'millionaire'
  | 'surprise_wheel'
  | 'equation_balance'
  | 'knockout_wheel'
  | 'point_heist'
  | 'territory_grid'
  | 'spot_bug'
  | 'speed_duel'
  | 'boss_raid'
  | 'relay_chain';

export type TwoTeamArenaMode =
  | 'tug_of_war'
  | 'rocket_race'
  | 'balance_scale'
  | 'rowing_race'
  | 'tower_builder'
  | 'circuit_rush'
  | 'mountain_climb'
  | 'penalty_shootout';

export type TwoTeamArenaTheme = TwoTeamArenaMode;

export const TWO_TEAM_ARENA_MODES: readonly TwoTeamArenaMode[] = [
  'tug_of_war',
  'rocket_race',
  'balance_scale',
  'rowing_race',
  'tower_builder',
  'circuit_rush',
  'mountain_climb',
  'penalty_shootout',
] as const;

export const TWO_TEAM_ARENA_THEMES = TWO_TEAM_ARENA_MODES;

export function isTwoTeamArenaTheme(value?: string | null): value is TwoTeamArenaMode {
  return !!value && (TWO_TEAM_ARENA_MODES as readonly string[]).includes(value);
}

export function isTwoTeamArenaMode(
  mode?: LiveGameMode
): mode is 'two_team_arena' | TwoTeamArenaMode {
  return mode === 'two_team_arena' || isTwoTeamArenaTheme(mode);
}

export function resolveArenaTheme(
  gameMode?: LiveGameMode,
  arenaTheme?: TwoTeamArenaMode
): TwoTeamArenaMode {
  if (isTwoTeamArenaTheme(arenaTheme)) return arenaTheme;
  if (isTwoTeamArenaTheme(gameMode)) return gameMode;
  return 'tug_of_war';
}

export type TeamAssignmentMode = 'auto' | 'by_class';
export type TugMatchMode = 'open' | 'gender_battle';

export function isClassBattleSession(
  session?: { gameMode?: LiveGameMode; teamAssignment?: TeamAssignmentMode } | null
): boolean {
  return (
    session?.gameMode === 'class_battle' ||
    (session?.gameMode === 'teams' && session?.teamAssignment === 'by_class')
  );
}

export type EquationDifficultyFilter = 'all' | 'easy' | 'medium' | 'hard';

export const LIVE_GAME_MODE_LABELS: Record<LiveGameMode, string> = {
  classic: 'كلاسيكي (فردي)',
  teams: 'تحدي الفرق',
  class_battle: 'تحدي ما بين الأقسام',
  survival: 'تحدي البقاء (قلوب)',
  two_team_arena: 'مواجهة فريقين',
  tug_of_war: 'تحدي شدّ الحبل',
  rocket_race: 'سباق الصواريخ الفضائي',
  balance_scale: 'معركة الميزان الفيزيائي',
  rowing_race: 'سباق القوارب والتجديف',
  tower_builder: 'بناء البرج الفيزيائي',
  circuit_rush: 'شحن الدارة وإضاءة المدينة',
  mountain_climb: 'تسلّق القمة ورفع الراية',
  penalty_shootout: 'ركلات الترجيح الفيزيائية',
  pass_torch: 'تحدي تمرير الشعلة',
  millionaire: 'من سيربح المليون',
  surprise_wheel: 'عجلة التحديات المفاجئة',
  equation_balance: 'موازنة المعادلات',
  knockout_wheel: 'بطولة العجلة الإقصائية',
  point_heist: 'سطو الخزنة (انقلاب النقاط)',
  territory_grid: 'حرب الشبكة (احتلال 4×4)',
  spot_bug: 'صائد الخطأ الفيزيائي',
  speed_duel: 'المبارزة بالساعة السريعة',
  boss_raid: 'غارة الزعيم التعاوني',
  relay_chain: 'سباق التتابع المترابط',
};

export function getLiveGameModeDisplayLabel(
  gameMode?: LiveGameMode,
  arenaTheme?: TwoTeamArenaMode
): string {
  const mode = gameMode || 'classic';
  if (mode === 'two_team_arena') {
    const themeLabel = arenaTheme ? LIVE_GAME_MODE_LABELS[arenaTheme] : '';
    return themeLabel ? `مواجهة فريقين (${themeLabel})` : LIVE_GAME_MODE_LABELS.two_team_arena;
  }
  return LIVE_GAME_MODE_LABELS[mode] || LIVE_GAME_MODE_LABELS.classic;
}

export interface BattleClassOption {
  id: string;
  name: string;
}

export interface LiveTeamPreset {
  id: string;
  name: string;
  accent: string;
  darkAccent: string;
  bg: string;
  darkBg: string;
  border: string;
  darkBorder: string;
  text: string;
  darkText: string;
  bar: string;
}

export const LIVE_TEAM_PRESETS: LiveTeamPreset[] = [
  {
    id: 'team-atom',
    name: 'فريق الذرة',
    accent: '#3949AB',
    darkAccent: '#5C70E0',
    bg: '#E8EAF6',
    darkBg: '#1F2747',
    border: '#9FA8DA',
    darkBorder: '#3F4D82',
    text: '#1A237E',
    darkText: '#DCE2FF',
    bar: '#5C70E0',
  },
  {
    id: 'team-energy',
    name: 'فريق الطاقة',
    accent: '#E65100',
    darkAccent: '#F57C00',
    bg: '#FFF3E0',
    darkBg: '#362312',
    border: '#FFCC80',
    darkBorder: '#734A1F',
    text: '#BF360C',
    darkText: '#FFCC80',
    bar: '#FB8C00',
  },
  {
    id: 'team-light',
    name: 'فريق الضوء',
    accent: '#006C4C',
    darkAccent: '#00897B',
    bg: '#E0F2F1',
    darkBg: '#0F2E28',
    border: '#80CBC4',
    darkBorder: '#1E5D50',
    text: '#004D40',
    darkText: '#80CBC4',
    bar: '#26A69A',
  },
  {
    id: 'team-nucleus',
    name: 'فريق النواة',
    accent: '#6A1B9A',
    darkAccent: '#9C27B0',
    bg: '#F3E5F5',
    darkBg: '#2F193E',
    border: '#CE93D8',
    darkBorder: '#63337A',
    text: '#4A148C',
    darkText: '#E1BEE7',
    bar: '#AB47BC',
  },
  {
    id: 'team-girls',
    name: 'فريق الإناث',
    accent: '#C2185B',
    darkAccent: '#EC407A',
    bg: '#FCE4EC',
    darkBg: '#3A1426',
    border: '#F48FB1',
    darkBorder: '#880E4F',
    text: '#880E4F',
    darkText: '#F8BBD0',
    bar: '#EC407A',
  },
  {
    id: 'team-sky',
    name: 'فريق المدار',
    accent: '#0277BD',
    darkAccent: '#29B6F6',
    bg: '#E1F5FE',
    darkBg: '#0D293B',
    border: '#81D4FA',
    darkBorder: '#155880',
    text: '#01579B',
    darkText: '#B3E5FC',
    bar: '#039BE5',
  },
  {
    id: 'team-amber',
    name: 'فريق الشمس',
    accent: '#B45309',
    darkAccent: '#F59E0B',
    bg: '#FEF3C7',
    darkBg: '#36260E',
    border: '#FCD34D',
    darkBorder: '#785716',
    text: '#78350F',
    darkText: '#FDE68A',
    bar: '#D97706',
  },
  {
    id: 'team-emerald',
    name: 'فريق الأفق',
    accent: '#15803D',
    darkAccent: '#22C55E',
    bg: '#DCFCE7',
    darkBg: '#0E2E1D',
    border: '#86EFAC',
    darkBorder: '#1B5E3A',
    text: '#14532D',
    darkText: '#BBF7D0',
    bar: '#16A34A',
  },
];

export interface RevealedQuestionSolution {
  correctAnswer?: number;
  pairs?: MatchingPair[];
  correctTokens?: string[];
  classifyItems?: ClassifyItem[];
  orderItems?: string[];
  errorIndex?: number;
  correctCorrectionIndex?: number;
}

export interface SealedAnswerSubmissionPayload {
  selectedOption?: number;
  matchingSelections?: Record<string, string>;
  fillSelectedTokens?: string[];
  classifyAssignments?: Record<string, number | string>;
  orderedItems?: string[];
  selectedErrorIndex?: number | null;
  selectedCorrectionIndex?: number | null;
}

export interface LiveSessionQuestion {
  id: number;
  type?: QuestionType | 'equation_balance';
  equationId?: string;
  question: string;
  options: string[];
  correctAnswer: number;
  pairs?: MatchingPair[];
  fillTemplate?: string;
  correctTokens?: string[];
  distractorTokens?: string[];
  ordered?: boolean;
  ltrTokens?: boolean;
  categories?: string[];
  classifyItems?: ClassifyItem[];
  orderItems?: string[];
  orderDirectionLabel?: string;
  errorSegments?: string[];
  errorIndex?: number;
  correctionOptions?: string[];
  correctCorrectionIndex?: number;
  topic?: string;
  isSealed?: boolean;
  sealedAnswer?: string;
  matchingLeftItems?: string[];
  matchingRightPool?: string[];
  fillTokenPool?: string[];
  blankCount?: number;
  classifyPool?: string[];
  orderPool?: string[];
}

export interface LiveSession {
  sessionId: string;
  supervisorId: string;
  supervisorName: string;
  title: string;
  className: string;
  level: GradeLevel;
  status: LiveSessionStatus;
  gameMode?: LiveGameMode;
  arenaTheme?: TwoTeamArenaMode;
  teamAssignment?: TeamAssignmentMode;
  teamCount?: number;
  battleClasses?: BattleClassOption[];
  tugMatchMode?: TugMatchMode;
  tugTeamAName?: string;
  tugTeamBName?: string;
  maxLives?: number;
  torchDurationSeconds?: number;
  equationDifficulty?: EquationDifficultyFilter;
  knockoutQuestionsPerDuel?: number;
  seriesId?: string;
  seriesRound?: number;
  seriesBestOf?: number;
  seriesWinsA?: number;
  seriesWinsB?: number;
  bossMaxHp?: number;
  bossDurationSeconds?: number;
  duelClockSeconds?: number;
  enableGoldenQuestion?: boolean;
  enableStreakCombo?: boolean;
  countdownSeconds: number;
  questionDurationSeconds: number;
  speedChallenge?: boolean;
  speedMinDurationSeconds?: number;
  autoLaunchAtMs?: number;
  syncBatchSize?: number;
  questions: LiveSessionQuestion[];
  createdAt?: unknown;
  countdownStartedAt?: unknown;
  startedAt?: unknown;
  finishedAt?: unknown;
  updatedAt?: unknown;
}

export interface SessionParticipant {
  participantId: string;
  uid?: string;
  email?: string;
  deviceId?: string;
  sessionId: string;
  fullName: string;
  className: string;
  gender?: 'male' | 'female';
  teamId?: string;
  teamName?: string;
  isBot?: boolean;
  livesLeft?: number;
  eliminated?: boolean;
  streakCount?: number;
  bestStreak?: number;
  score: number;
  correctCount: number;
  answeredCount: number;
  currentIndex: number;
  totalTimeMs: number;
  finished: boolean;
  joinedAt?: unknown;
  updatedAt?: unknown;
  finishedAt?: unknown;
}

export interface LeaderboardEntry {
  id: string;
  n: string;
  c: string;
  s: number;
  k: number;
  a: number;
  t: number;
  f: boolean;
  tid?: string;
  tm?: string;
  g?: 'm' | 'f';
  lv?: number;
  el?: boolean;
  gs?: number;
  ss?: number;
  bs?: number;
}

export interface SessionLeaderboardSummary {
  sessionId: string;
  totalCount: number;
  finishedCount: number;
  rankings: LeaderboardEntry[];
  updatedAt?: unknown;
}

export type KnockoutPhase = 'draw' | 'matchups' | 'dueling' | 'round_results' | 'coronation';

export interface KnockoutPlayer {
  uid: string;
  fullName: string;
  className: string;
  gender?: 'male' | 'female';
  goldStars?: number;
  silverStars?: number;
}

export interface KnockoutMatch {
  matchId: string;
  roundNumber: number;
  p1: KnockoutPlayer;
  p2: KnockoutPlayer | null;
  p1BaseScore: number;
  p2BaseScore: number;
  p1BaseCorrect: number;
  p2BaseCorrect: number;
  p1BaseAnswered: number;
  p2BaseAnswered: number;
  p1BaseTimeMs: number;
  p2BaseTimeMs: number;
  p1Score: number;
  p2Score: number;
  p1Correct: number;
  p2Correct: number;
  p1Answered: number;
  p2Answered: number;
  p1TimeMs: number;
  p2TimeMs: number;
  p1Done: boolean;
  p2Done: boolean;
  winnerUid: string | null;
  loserUid: string | null;
  isBye?: boolean;
}

export interface KnockoutRoundHistory {
  roundNumber: number;
  roundLabel: string;
  matches: KnockoutMatch[];
  qualifiedUids: string[];
}

export type KnockoutDrawStage = 'players' | 'bracket_pairs';

export interface KnockoutTournamentState {
  sessionId: string;
  phase: KnockoutPhase;
  drawStage?: KnockoutDrawStage;
  roundNumber: number;
  roundLabel: string;
  questionsPerDuel: number;
  questionStartIndex: number;
  questionEndIndex: number;
  currentQuestionStep?: number;
  questionOpenedAtMs?: number;
  pool: KnockoutPlayer[];
  pendingFirst: KnockoutPlayer | null;
  spinNonce: number;
  spinTargetUid: string | null;
  spinSlot: 1 | 2 | null;
  matches: KnockoutMatch[];
  bracketPairOrder?: string[];
  roundsHistory: KnockoutRoundHistory[];
  champion: KnockoutPlayer | null;
  runnerUp: KnockoutPlayer | null;
  roundStartedAtMs?: number;
  awardsGranted?: boolean;
  updatedAt?: unknown;
}

export interface StudentAchievement {
  uid: string;
  fullName: string;
  goldStars: number;
  goldCups: number;
  silverStars: number;
  silverCups: number;
  lastSessionId: string;
  lastTitle: string;
  lastAwardType: 'champion' | 'runner_up';
  updatedAt?: unknown;
}

export type OnlineExamStatus = 'open' | 'closed';
export type OnlineExamFileType = 'pdf' | 'docx';

export interface OnlineExamSection {
  id: string;
  title: string;
  maxPoints?: number;
}

export interface OnlineExam {
  examId: string;
  supervisorId: string;
  supervisorName: string;
  title: string;
  level: GradeLevel;
  status: OnlineExamStatus;
  durationMinutes: number;
  fileName: string;
  fileType: OnlineExamFileType;
  totalChunks: number;
  sections: OnlineExamSection[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnlineExamAnswer {
  sectionId: string;
  sectionTitle: string;
  html: string;
  plainText: string;
}

export interface OnlineExamSubmission {
  submissionId: string;
  uid: string;
  email: string;
  examId: string;
  fullName: string;
  className: string;
  answers: OnlineExamAnswer[];
  status: 'submitted';
  autoSubmitted: boolean;
  timeSpentSeconds: number;
  hasPdf: boolean;
  pdfChunksCount: number;
  grade?: number;
  maxGrade?: number;
  teacherFeedback?: string;
  submittedAt?: unknown;
  updatedAt?: unknown;
}

export interface OnlineExamAttempt {
  attemptId: string;
  uid: string;
  email: string;
  examId: string;
  fullName: string;
  className: string;
  durationMinutes: number;
  startedAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentProfile {
  uid: string;
  email: string;
  fullName: string;
  level: GradeLevel;
  className: string;
  gender: 'male' | 'female';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChallengeInvite {
  inviteId: string;
  sessionId: string;
  supervisorId: string;
  supervisorName: string;
  title: string;
  className: string;
  level: GradeLevel;
  gameMode: LiveGameMode;
  arenaTheme?: TwoTeamArenaMode;
  status: LiveSessionStatus;
  pingNonce?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SuggestionCategory = 'new_challenge' | 'app_improvement' | 'questions' | 'bug';

export const SUGGESTION_CATEGORY_LABELS: Record<SuggestionCategory, string> = {
  new_challenge: 'فكرة تحدٍّ جديد',
  app_improvement: 'تحسين التطبيق',
  questions: 'اقتراح أسئلة ودروس',
  bug: 'ملاحظة أو مشكلة تقنية',
};

export interface StudentSuggestion {
  suggestionId: string;
  uid: string;
  email: string;
  fullName: string;
  level: GradeLevel;
  className: string;
  gender: 'male' | 'female';
  category: SuggestionCategory;
  message: string;
  status: 'new' | 'reviewed' | 'implemented';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentPushSubscription {
  uid: string;
  level: GradeLevel;
  className: string;
  platform?: 'web' | 'android';
  fcmToken?: string;
  endpoint?: string;
  p256dh?: string;
  auth?: string;
  userAgent?: string;
  updatedAt?: unknown;
}

export type StudentMessageTargetLevel = 'all' | GradeLevel | 'direct';

export interface StudentMessage {
  messageId: string;
  senderId: string;
  senderName: string;
  recipientType: 'direct' | 'broadcast';
  kind: 'message' | 'notification';
  targetUid: string;
  targetName?: string;
  targetLevel: StudentMessageTargetLevel;
  title: string;
  body: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StudentPollTargetLevel = 'all' | GradeLevel;

export interface StudentPoll {
  pollId: string;
  creatorId: string;
  creatorName: string;
  title: string;
  description?: string;
  targetLevel: StudentPollTargetLevel;
  options: string[];
  optionCounts?: number[];
  totalVotes?: number;
  status: 'open' | 'closed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentPollVote {
  pollId: string;
  uid: string;
  fullName: string;
  level: GradeLevel;
  className: string;
  optionIndex: number;
  votedAt?: unknown;
}

export type StudentDevicePlatform = 'android' | 'ios' | 'web';

export type StudentPresenceView = 'portal' | 'live_quiz' | 'online_exam';

export interface StudentPresence {
  uid: string;
  email: string;
  fullName: string;
  level: GradeLevel;
  className: string;
  gender: 'male' | 'female';
  deviceId: string;
  deviceLabel?: string;
  platform: StudentDevicePlatform;
  isOnline: boolean;
  currentView: StudentPresenceView;
  currentSessionId?: string;
  lastSeenAt?: unknown;
  updatedAt?: unknown;
}

export interface BannedUserRecord {
  uid: string;
  email?: string;
  fullName?: string;
  deviceId?: string;
  deviceLabel?: string;
  reason?: string;
  bannedByUid: string;
  bannedByEmail: string;
  bannedAt?: unknown;
}

export interface BannedDeviceRecord {
  deviceId: string;
  studentUid?: string;
  studentEmail?: string;
  studentName?: string;
  deviceLabel?: string;
  platform?: StudentDevicePlatform;
  reason?: string;
  bannedByUid: string;
  bannedByEmail: string;
  bannedAt?: unknown;
}

export interface AppReleaseInfo {
  available: boolean;
  source: 'uploaded' | 'builtin' | 'none';
  fileName: string;
  sizeBytes: number;
  versionName: string;
  notes?: string;
  uploadedAtMs: number;
  downloadPath: string;
}



