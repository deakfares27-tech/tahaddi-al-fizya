import { Question } from '../../types';
import { QUESTIONS_4AM_MCQ } from './mcq';
import { QUESTIONS_4AM_TRUE_FALSE } from './trueFalse';
import { QUESTIONS_4AM_MATCHING } from './matching';
import { QUESTIONS_4AM_DRAG_FILL } from './dragFill';
import { QUESTIONS_4AM_DRAG_WORD } from './dragWord';
import { QUESTIONS_4AM_CLASSIFY } from './classify';
import { QUESTIONS_4AM_ORDERING } from './ordering';
import { QUESTIONS_4AM_FIND_ERROR } from './findError';

/**
 * بنك الأسئلة الإثرائي الشامل للسنة الرابعة متوسط — الميدان الأول: الظواهر الكهربائية
 * إجمالي الأسئلة المضافة: 417 سؤالاً، لتصبح إحصائيات السنة الرابعة متوسط بالضبط:
 * - اختيار من متعدد (mcq): 70 سؤالاً
 * - صح أم خطأ (true_false): 50 سؤالاً
 * - ربط بين العبارات (matching): 50 سؤالاً
 * - سحب لإكمال العبارة (drag_fill): 50 سؤالاً
 * - سحب الكلمات / الحروف (drag_word): 50 سؤالاً
 * - تصنيف البطاقات (classify): 50 سؤالاً (49 + 1 سابق)
 * - الترتيب التسلسلي (ordering): 50 سؤالاً (49 + 1 سابق)
 * - اكتشف الخطأ وصحّحه (find_error): 50 سؤالاً (49 + 1 سابق)
 */
export const QUESTIONS_4AM_ENRICHED: Question[] = [
  ...QUESTIONS_4AM_MCQ,
  ...QUESTIONS_4AM_TRUE_FALSE,
  ...QUESTIONS_4AM_MATCHING,
  ...QUESTIONS_4AM_DRAG_FILL,
  ...QUESTIONS_4AM_DRAG_WORD,
  ...QUESTIONS_4AM_CLASSIFY,
  ...QUESTIONS_4AM_ORDERING,
  ...QUESTIONS_4AM_FIND_ERROR,
];
