export interface LeaderboardImageRow {
  rank: number;
  fullName: string;
  className: string;
  score: number;
  correctCount?: number;
  answeredCount: number;
  totalQuestions: number;
  finished: boolean;
  isHighlighted?: boolean;
}

export interface LeaderboardImageOptions {
  title: string;
  subtitle?: string;
  rows: LeaderboardImageRow[];
  totalParticipants: number;
  finishedCount?: number;
  fileName?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let cut = clean;
  while (cut.length > 1 && ctx.measureText(`${cut}...`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

export async function downloadLeaderboardAsImage(options: LeaderboardImageOptions): Promise<void> {
  if (typeof document === 'undefined') {
    throw new Error('Image export is only supported in the browser.');
  }

  if (document.fonts && typeof document.fonts.ready !== 'undefined') {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading wait errors
    }
  }

  const width = 920;
  const paddingX = 36;
  const headerHeight = 168;
  const topGap = 24;
  const rowHeight = 76;
  const rowGap = 12;
  const footerHeight = 58;

  const rows = options.rows;
  const listHeight = rows.length > 0 ? rows.length * rowHeight + (rows.length - 1) * rowGap : 100;
  const logicalHeight = headerHeight + topGap + listHeight + footerHeight;

  // Keep canvas safely within browser max pixel dimensions for large 500-student rooms
  const scale = logicalHeight > 7000 ? 1 : 2;
  const maxSafeHeight = 15000;
  const finalHeight = Math.min(logicalHeight, maxSafeHeight);

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = finalHeight * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  ctx.scale(scale, scale);
  const isDark = document.documentElement.classList.contains('dark');
  const fontFamily = '"Cairo", "Segoe UI", Tahoma, sans-serif';

  // Background
  ctx.fillStyle = isDark ? '#0F141D' : '#F3F6FC';
  ctx.fillRect(0, 0, width, finalHeight);

  // Header Banner (Material Deep Indigo gradient)
  const headerGrad = ctx.createLinearGradient(0, 0, width, headerHeight);
  headerGrad.addColorStop(0, isDark ? '#141B38' : '#1A237E');
  headerGrad.addColorStop(1, isDark ? '#2B3A7A' : '#3949AB');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, width, headerHeight);

  // Subtle decorative circle on top-left
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(88, 44, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - 40, headerHeight - 10, 80, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Header RTL text
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';

  // Brand tag
  ctx.textAlign = 'right';
  ctx.font = `700 14px ${fontFamily}`;
  ctx.fillStyle = '#C5CAE9';
  ctx.fillText('استجوابي المفيد · قائمة النتائج النهائية', width - paddingX, 34);

  // Quiz Title
  ctx.font = `900 28px ${fontFamily}`;
  ctx.fillStyle = '#FFFFFF';
  const safeTitle = truncateText(ctx, options.title || 'نتائج المسابقة المباشرة', width - paddingX * 2);
  ctx.fillText(safeTitle, width - paddingX, 74);

  // Date & Stats pills
  const dateStr = new Date().toLocaleDateString('ar-DZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const statsParts = [
    options.subtitle || '',
    `المشاركون: ${options.totalParticipants}`,
    typeof options.finishedCount === 'number' ? `أنهوا الاختبار: ${options.finishedCount}` : '',
    `التاريخ: ${dateStr}`,
  ].filter(Boolean);

  ctx.font = `700 14px ${fontFamily}`;
  ctx.fillStyle = '#E8EAF6';
  ctx.fillText(statsParts.join('   •   '), width - paddingX, 122);

  // Rows (strict vertical list from rank 1 downwards)
  const cardWidth = width - paddingX * 2;
  let currentY = headerHeight + topGap;

  if (rows.length === 0) {
    drawRoundedRect(ctx, paddingX, currentY, cardWidth, 84, 18);
    ctx.fillStyle = isDark ? '#171D29' : '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = isDark ? '#2C3548' : '#E0E2EC';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `700 18px ${fontFamily}`;
    ctx.fillStyle = isDark ? '#8F99AD' : '#747775';
    ctx.fillText('لا توجد نتائج متاحة للعرض حالياً', width / 2, currentY + 42);
  } else {
    for (const row of rows) {
      if (currentY + rowHeight + footerHeight > maxSafeHeight) break;

      const isTop1 = row.rank === 1;
      const isTop2 = row.rank === 2;
      const isTop3 = row.rank === 3;

      drawRoundedRect(ctx, paddingX, currentY, cardWidth, rowHeight, 18);
      if (row.isHighlighted) {
        ctx.fillStyle = isDark ? '#252E52' : '#E8EAF6';
      } else if (isTop1) {
        ctx.fillStyle = isDark ? '#2A2214' : '#FFFDF5';
      } else {
        ctx.fillStyle = isDark ? '#171D29' : '#FFFFFF';
      }
      ctx.fill();

      ctx.strokeStyle = row.isHighlighted
        ? isDark
          ? '#7986CB'
          : '#3949AB'
        : isTop1
        ? isDark
          ? '#B8871B'
          : '#FFD54F'
        : isTop2
        ? isDark
          ? '#4D5C99'
          : '#C5CAE9'
        : isTop3
        ? isDark
          ? '#8A5620'
          : '#FFCC80'
        : isDark
        ? '#2C3548'
        : '#E0E2EC';
      ctx.lineWidth = row.isHighlighted || isTop1 ? 2 : 1.25;
      ctx.stroke();

      const centerY = currentY + rowHeight / 2;

      // Rank circle (right side in RTL)
      const rankCenterX = width - paddingX - 36;
      const rankRadius = 22;
      ctx.beginPath();
      ctx.arc(rankCenterX, centerY, rankRadius, 0, Math.PI * 2);
      ctx.fillStyle = isTop1
        ? isDark
          ? '#3D2A11'
          : '#FFF3E0'
        : isTop2
        ? isDark
          ? '#252E52'
          : '#E8EAF6'
        : isTop3
        ? isDark
          ? '#3B2613'
          : '#FFE0B2'
        : isDark
        ? '#1E2534'
        : '#F8FAFD';
      ctx.fill();
      ctx.strokeStyle = isTop1
        ? '#FFB300'
        : isTop2
        ? '#9FA8DA'
        : isTop3
        ? '#FF9800'
        : isDark
        ? '#39445C'
        : '#DADCE0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `900 ${isTop1 || isTop2 || isTop3 ? 20 : 16}px ${fontFamily}`;
      ctx.fillStyle = isTop1
        ? isDark
          ? '#FFCC80'
          : '#E65100'
        : isTop2
        ? isDark
          ? '#DCE2FF'
          : '#1A237E'
        : isTop3
        ? isDark
          ? '#FFB74D'
          : '#7A3800'
        : isDark
        ? '#B6C0D2'
        : '#444746';
      const rankLabel = isTop1 ? '🥇' : isTop2 ? '🥈' : isTop3 ? '🥉' : String(row.rank);
      ctx.fillText(rankLabel, rankCenterX, centerY + 1);

      // Score pill (left side in RTL)
      const pillW = 122;
      const pillH = 38;
      const pillX = paddingX + 16;
      const pillY = centerY - pillH / 2;
      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 19);
      ctx.fillStyle = isTop1 ? '#E65100' : isDark ? '#4F63D2' : '#3949AB';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.font = `900 16px ${fontFamily}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${row.score} نقطة`, pillX + pillW / 2, centerY + 1);

      // Progress / status badge next to score pill
      const statusPillW = 104;
      const statusPillH = 32;
      const statusPillX = pillX + pillW + 12;
      const statusPillY = centerY - statusPillH / 2;
      drawRoundedRect(ctx, statusPillX, statusPillY, statusPillW, statusPillH, 16);
      ctx.fillStyle = row.finished
        ? isDark
          ? '#0F2E24'
          : '#E6F4EA'
        : isDark
        ? '#1E2534'
        : '#EEF2FA';
      ctx.fill();

      ctx.font = `800 13px ${fontFamily}`;
      ctx.fillStyle = row.finished
        ? isDark
          ? '#86EFAC'
          : '#006C4C'
        : isDark
        ? '#B6C0D2'
        : '#444746';
      const statusText =
        typeof row.correctCount === 'number'
          ? `صح: ${row.correctCount}/${row.totalQuestions}`
          : row.finished
          ? `أنهى (${row.answeredCount}/${row.totalQuestions})`
          : `${row.answeredCount}/${row.totalQuestions}`;
      ctx.fillText(statusText, statusPillX + statusPillW / 2, centerY + 1);

      // Student fullName & className (no email shown)
      const nameRightX = rankCenterX - rankRadius - 18;
      const nameMaxWidth = nameRightX - (statusPillX + statusPillW + 18);

      ctx.textAlign = 'right';
      ctx.font = `800 18px ${fontFamily}`;
      ctx.fillStyle = isDark ? '#E6EAF2' : '#1F1F1F';
      const displayName = truncateText(
        ctx,
        row.isHighlighted ? `${row.fullName} (أنت)` : row.fullName,
        Math.max(120, nameMaxWidth)
      );
      ctx.fillText(displayName, nameRightX, centerY - 12);

      ctx.font = `600 13px ${fontFamily}`;
      ctx.fillStyle = isDark ? '#9BA6BC' : '#5F6368';
      const displayClass = truncateText(ctx, row.className || '—', Math.max(120, nameMaxWidth));
      ctx.fillText(displayClass, nameRightX, centerY + 14);

      currentY += rowHeight + rowGap;
    }
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.font = `700 13px ${fontFamily}`;
  ctx.fillStyle = isDark ? '#8F99AD' : '#747775';
  ctx.fillText(
    'تم إنشاء هذه الصورة من منصة استجوابي المفيد',
    width / 2,
    finalHeight - footerHeight / 2
  );

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });

  if (!blob) {
    throw new Error('Failed to generate PNG image blob.');
  }

  const cleanFileName = (options.fileName || 'قائمة_النتائج')
    .replace(/[^\w\u0600-\u06FF_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanFileName || 'قائمة_النتائج'}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
