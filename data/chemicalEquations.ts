import { GradeLevel } from '../types';

export interface ChemicalSpecies {
  formula: string;
  atoms: Record<string, number>;
  solution: number;
}

export interface ChemicalEquationItem {
  id: string;
  title: string;
  level: Extract<GradeLevel, '3am' | '4am'>;
  difficulty: 'easy' | 'medium' | 'hard';
  reactants: ChemicalSpecies[];
  products: ChemicalSpecies[];
  hint: string;
}

export const ELEMENT_ARABIC_NAMES: Record<string, string> = {
  H: 'هيدروجين',
  O: 'أكسجين',
  C: 'كربون',
  N: 'آزوت',
  Cl: 'كلور',
  Fe: 'حديد',
  Al: 'ألمنيوم',
  Zn: 'زنك',
  Cu: 'نحاس',
  Mg: 'مغنيسيوم',
  Ca: 'كالسيوم',
  S: 'كبريت',
  Na: 'صوديوم',
};

export const DIFFICULTY_LABELS: Record<ChemicalEquationItem['difficulty'], string> = {
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'متقدم',
};

export const CHEMICAL_EQUATIONS: ChemicalEquationItem[] = [
  {
    id: 'eq-water',
    title: 'تركيب الماء من غازي الهيدروجين والأكسجين',
    level: '3am',
    difficulty: 'easy',
    reactants: [
      { formula: 'H2', atoms: { H: 2 }, solution: 2 },
      { formula: 'O2', atoms: { O: 2 }, solution: 1 },
    ],
    products: [{ formula: 'H2O', atoms: { H: 2, O: 1 }, solution: 2 }],
    hint: 'ابدأ بموازنة ذرّات الأكسجين (O) بوضع المعامل 2 أمام H₂O، ثم اضبط الهيدروجين.',
  },
  {
    id: 'eq-hcl',
    title: 'تركيب غاز كلور الهيدروجين',
    level: '3am',
    difficulty: 'easy',
    reactants: [
      { formula: 'H2', atoms: { H: 2 }, solution: 1 },
      { formula: 'Cl2', atoms: { Cl: 2 }, solution: 1 },
    ],
    products: [{ formula: 'HCl', atoms: { H: 1, Cl: 1 }, solution: 2 }],
    hint: 'في المتفاعلات ذرّتان من الهيدروجين وذرّتان من الكلور؛ كم جزيئاً من HCl يلزم؟',
  },
  {
    id: 'eq-mgo',
    title: 'احتراق شريط المغنيسيوم في الأكسجين',
    level: '3am',
    difficulty: 'easy',
    reactants: [
      { formula: 'Mg', atoms: { Mg: 1 }, solution: 2 },
      { formula: 'O2', atoms: { O: 2 }, solution: 1 },
    ],
    products: [{ formula: 'MgO', atoms: { Mg: 1, O: 1 }, solution: 2 }],
    hint: 'جزيء O₂ يحتوي على ذرّتي أكسجين، لذا ضاعف MgO ثم وازن Mg.',
  },
  {
    id: 'eq-cuo',
    title: 'أكسدة معدن النحاس بالتسخين',
    level: '3am',
    difficulty: 'easy',
    reactants: [
      { formula: 'Cu', atoms: { Cu: 1 }, solution: 2 },
      { formula: 'O2', atoms: { O: 2 }, solution: 1 },
    ],
    products: [{ formula: 'CuO', atoms: { Cu: 1, O: 1 }, solution: 2 }],
    hint: 'وازن الأكسجين أولاً بوضع 2 أمام CuO، ثم اضبط عدد ذرّات النحاس.',
  },
  {
    id: 'eq-co',
    title: 'الاحتراق غير التام للكربون (تشكّل CO)',
    level: '3am',
    difficulty: 'easy',
    reactants: [
      { formula: 'C', atoms: { C: 1 }, solution: 2 },
      { formula: 'O2', atoms: { O: 2 }, solution: 1 },
    ],
    products: [{ formula: 'CO', atoms: { C: 1, O: 1 }, solution: 2 }],
    hint: 'جزيء واحد من O₂ يعطي ذرّتي أكسجين، فيتشكّل جزيئان من CO.',
  },
  {
    id: 'eq-methane',
    title: 'الاحتراق التام لغاز الميثان (غاز المدينة)',
    level: '3am',
    difficulty: 'easy',
    reactants: [
      { formula: 'CH4', atoms: { C: 1, H: 4 }, solution: 1 },
      { formula: 'O2', atoms: { O: 2 }, solution: 2 },
    ],
    products: [
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 1 },
      { formula: 'H2O', atoms: { H: 2, O: 1 }, solution: 2 },
    ],
    hint: 'وازن الكربون (1)، ثم الهيدروجين (2 أمام H₂O)، وأخيراً احسب مجموع ذرّات الأكسجين في النواتج (4).',
  },
  {
    id: 'eq-ammonia',
    title: 'تركيب غاز النشادر (الأمونياك)',
    level: '3am',
    difficulty: 'medium',
    reactants: [
      { formula: 'N2', atoms: { N: 2 }, solution: 1 },
      { formula: 'H2', atoms: { H: 2 }, solution: 3 },
    ],
    products: [{ formula: 'NH3', atoms: { N: 1, H: 3 }, solution: 2 }],
    hint: 'ضع 2 أمام NH₃ لموازنة الآزوت (N)، فيصبح لديك 6 ذرّات هيدروجين.',
  },
  {
    id: 'eq-fe-hcl',
    title: 'تفاعل الحديد مع حمض كلور الماء',
    level: '4am',
    difficulty: 'medium',
    reactants: [
      { formula: 'Fe', atoms: { Fe: 1 }, solution: 1 },
      { formula: 'HCl', atoms: { H: 1, Cl: 1 }, solution: 2 },
    ],
    products: [
      { formula: 'FeCl2', atoms: { Fe: 1, Cl: 2 }, solution: 1 },
      { formula: 'H2', atoms: { H: 2 }, solution: 1 },
    ],
    hint: 'تحتاج النواتج إلى ذرّتي كلور وذرّتي هيدروجين، لذا ضع المعامل 2 أمام HCl.',
  },
  {
    id: 'eq-zn-hcl',
    title: 'تفاعل الزنك مع حمض كلور الماء',
    level: '4am',
    difficulty: 'medium',
    reactants: [
      { formula: 'Zn', atoms: { Zn: 1 }, solution: 1 },
      { formula: 'HCl', atoms: { H: 1, Cl: 1 }, solution: 2 },
    ],
    products: [
      { formula: 'ZnCl2', atoms: { Zn: 1, Cl: 2 }, solution: 1 },
      { formula: 'H2', atoms: { H: 2 }, solution: 1 },
    ],
    hint: 'لاحظ عدد ذرّات الكلور في ZnCl₂ وذرّات الهيدروجين في H₂.',
  },
  {
    id: 'eq-fe3o4',
    title: 'احتراق صوف الحديد في ثنائي الأكسجين',
    level: '3am',
    difficulty: 'medium',
    reactants: [
      { formula: 'Fe', atoms: { Fe: 1 }, solution: 3 },
      { formula: 'O2', atoms: { O: 2 }, solution: 2 },
    ],
    products: [{ formula: 'Fe3O4', atoms: { Fe: 3, O: 4 }, solution: 1 }],
    hint: 'أكسيد الحديد المغناطيسي Fe₃O₄ يحتوي على 3 ذرّات حديد و4 ذرّات أكسجين.',
  },
  {
    id: 'eq-cuo-c',
    title: 'إرجاع أكسيد النحاس بواسطة الكربون',
    level: '3am',
    difficulty: 'medium',
    reactants: [
      { formula: 'CuO', atoms: { Cu: 1, O: 1 }, solution: 2 },
      { formula: 'C', atoms: { C: 1 }, solution: 1 },
    ],
    products: [
      { formula: 'Cu', atoms: { Cu: 1 }, solution: 2 },
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 1 },
    ],
    hint: 'للحصول على ذرّتي أكسجين في CO₂ نحتاج إلى 2 من CuO، فينتج 2 من Cu.',
  },
  {
    id: 'eq-propane',
    title: 'الاحتراق التام لغاز البروبان',
    level: '3am',
    difficulty: 'medium',
    reactants: [
      { formula: 'C3H8', atoms: { C: 3, H: 8 }, solution: 1 },
      { formula: 'O2', atoms: { O: 2 }, solution: 5 },
    ],
    products: [
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 3 },
      { formula: 'H2O', atoms: { H: 2, O: 1 }, solution: 4 },
    ],
    hint: 'ابدأ بالكربون (3 أمام CO₂)، ثم الهيدروجين (4 أمام H₂O)، فيصبح مجموع O في النواتج 10.',
  },
  {
    id: 'eq-caco3-hcl',
    title: 'تفاعل الكلس (كربونات الكالسيوم) مع حمض كلور الماء',
    level: '4am',
    difficulty: 'medium',
    reactants: [
      { formula: 'CaCO3', atoms: { Ca: 1, C: 1, O: 3 }, solution: 1 },
      { formula: 'HCl', atoms: { H: 1, Cl: 1 }, solution: 2 },
    ],
    products: [
      { formula: 'CaCl2', atoms: { Ca: 1, Cl: 2 }, solution: 1 },
      { formula: 'H2O', atoms: { H: 2, O: 1 }, solution: 1 },
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 1 },
    ],
    hint: 'كل العناصر متوازنة باستثناء H و Cl؛ يكفي تعديل معامل HCl إلى 2.',
  },
  {
    id: 'eq-al2o3',
    title: 'أكسدة معدن الألمنيوم في الهواء',
    level: '3am',
    difficulty: 'hard',
    reactants: [
      { formula: 'Al', atoms: { Al: 1 }, solution: 4 },
      { formula: 'O2', atoms: { O: 2 }, solution: 3 },
    ],
    products: [{ formula: 'Al2O3', atoms: { Al: 2, O: 3 }, solution: 2 }],
    hint: 'المضاعف المشترك الأصغر لذرّات الأكسجين (2 و 3) هو 6: ضع 3 أمام O₂ و 2 أمام Al₂O₃.',
  },
  {
    id: 'eq-al-hcl',
    title: 'تفاعل الألمنيوم مع حمض كلور الماء',
    level: '4am',
    difficulty: 'hard',
    reactants: [
      { formula: 'Al', atoms: { Al: 1 }, solution: 2 },
      { formula: 'HCl', atoms: { H: 1, Cl: 1 }, solution: 6 },
    ],
    products: [
      { formula: 'AlCl3', atoms: { Al: 1, Cl: 3 }, solution: 2 },
      { formula: 'H2', atoms: { H: 2 }, solution: 3 },
    ],
    hint: 'في AlCl₃ ثلاث ذرّات كلور وفي H₂ ذرّتا هيدروجين؛ المضاعف المشترك هو 6، لذا ضع 6 أمام HCl.',
  },
  {
    id: 'eq-ethane',
    title: 'الاحتراق التام لغاز الإيثان',
    level: '3am',
    difficulty: 'hard',
    reactants: [
      { formula: 'C2H6', atoms: { C: 2, H: 6 }, solution: 2 },
      { formula: 'O2', atoms: { O: 2 }, solution: 7 },
    ],
    products: [
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 4 },
      { formula: 'H2O', atoms: { H: 2, O: 1 }, solution: 6 },
    ],
    hint: 'إذا بقي عدد ذرّات الأكسجين فردياً (7) لجزيء واحد من C₂H₆، ضاعف جميع المعاملات لتحصل على أعداد صحيحة.',
  },
  {
    id: 'eq-butane',
    title: 'الاحتراق التام لغاز البوتان (قارورة الغاز)',
    level: '3am',
    difficulty: 'hard',
    reactants: [
      { formula: 'C4H10', atoms: { C: 4, H: 10 }, solution: 2 },
      { formula: 'O2', atoms: { O: 2 }, solution: 13 },
    ],
    products: [
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 8 },
      { formula: 'H2O', atoms: { H: 2, O: 1 }, solution: 10 },
    ],
    hint: 'جزيء واحد من البوتان يحتاج 6.5 من O₂، لذا نضاعف المعاملات كلها ليصبح لدينا 2 من C₄H₁₀ و 13 من O₂.',
  },
  {
    id: 'eq-fe2o3-c',
    title: 'إرجاع أكسيد الحديد الثلاثي بالكربون',
    level: '4am',
    difficulty: 'hard',
    reactants: [
      { formula: 'Fe2O3', atoms: { Fe: 2, O: 3 }, solution: 2 },
      { formula: 'C', atoms: { C: 1 }, solution: 3 },
    ],
    products: [
      { formula: 'Fe', atoms: { Fe: 1 }, solution: 4 },
      { formula: 'CO2', atoms: { C: 1, O: 2 }, solution: 3 },
    ],
    hint: 'وازن الأكسجين أولاً بين Fe₂O₃ (3) و CO₂ (2) بوضع 2 أمام Fe₂O₃ و 3 أمام CO₂.',
  },
];

export interface AtomBalanceRow {
  symbol: string;
  nameAr: string;
  left: number;
  right: number;
  balanced: boolean;
}

export function computeEquationBalance(
  eq: ChemicalEquationItem,
  reactantCoeffs: number[],
  productCoeffs: number[]
) {
  const left: Record<string, number> = {};
  const right: Record<string, number> = {};
  const elementOrder: string[] = [];

  eq.reactants.forEach((sp, i) => {
    const coeff = Math.max(1, reactantCoeffs[i] || 1);
    Object.entries(sp.atoms).forEach(([el, count]) => {
      if (!elementOrder.includes(el)) elementOrder.push(el);
      left[el] = (left[el] || 0) + count * coeff;
    });
  });

  eq.products.forEach((sp, i) => {
    const coeff = Math.max(1, productCoeffs[i] || 1);
    Object.entries(sp.atoms).forEach(([el, count]) => {
      if (!elementOrder.includes(el)) elementOrder.push(el);
      right[el] = (right[el] || 0) + count * coeff;
    });
  });

  const rows = elementOrder.map((el) => {
    const l = left[el] || 0;
    const r = right[el] || 0;
    return {
      symbol: el,
      nameAr: ELEMENT_ARABIC_NAMES[el] || el,
      left: l,
      right: r,
      balanced: l === r && l > 0,
    };
  });

  const isBalanced = rows.length > 0 && rows.every((row) => row.balanced);

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const allCoeffs = [...reactantCoeffs, ...productCoeffs].map((c) => Math.max(1, c || 1));
  const commonDivisor = allCoeffs.reduce((acc, val) => gcd(acc, val), allCoeffs[0] || 1);
  const isSimplest = isBalanced && commonDivisor === 1;

  return { rows, isBalanced, isSimplest, commonDivisor };
}

export function splitFormulaTokens(formula: string): { text: string; isSub: boolean }[] {
  const tokens: { text: string; isSub: boolean }[] = [];
  const regex = /(\d+|[^\d]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(formula)) !== null) {
    tokens.push({
      text: match[0],
      isSub: /^\d+$/.test(match[0]),
    });
  }
  return tokens;
}
