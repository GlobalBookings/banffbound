import { addCalendarDays } from './trip';
import { calculateParkPassPlan, defaultParkPassInputs } from '../data/parkPass.generated';

export function admissionGuidance(
  start: string,
  duration: number,
  input: typeof defaultParkPassInputs,
  group: 'unknown' | 'all' | 'mixed' | 'none',
) {
  const dates = Array.from({ length: duration }, (_, i) => addCalendarDays(start, i));
  const included = dates.filter((date) => date >= '2027-06-18' && date <= '2027-09-06');
  const comparison = calculateParkPassPlan(input);
  const applies = included.length > 0 && ['visit', 'parkway'].includes(input.purpose);
  const note = !applies
    ? ''
    : '18 June – 6 September 2027 · Canada Strong Pass. Canadian citizens and permanent residents get free admission on qualifying dates. Other adults need regular coverage. Youth 17 and under enter free. Shuttles, parking and camping are separate.';
  let guidance = '';
  if (applies && group !== 'none') {
    if (group === 'unknown')
      guidance =
        'Choose eligibility to avoid counting admission twice. This choice stays on this screen.';
    if (group === 'mixed')
      guidance =
        'Split the party by eligibility. Confirm coverage with Parks Canada for paying adults and seniors, plus anyone visiting outside the free dates. A single group estimate could mislead.';
    if (group === 'all')
      guidance =
        included.length === dates.length
          ? 'CAD 0 admission for this visit. Check eligibility and carry any required evidence.'
          : 'Only part of your visit qualifies. Ask the seller how many daily passes cover the remaining dates before comparing costs.';
  }
  return { applies, note, guidance, comparison: guidance ? null : comparison, validDates: included };
}
