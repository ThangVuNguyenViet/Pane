import { PaneError } from '../../../shared/paneError';
import type { TerminalAgentReportState } from '../../../shared/types/panels';
import { boundary, decodeOptionalBoundary, type JsonValue } from '../../../shared/validation/boundaryDecoder';

/** A line that opens a question for the owner: "Questions for you", "Open question", "Decision needed", after any heading, bullet or emphasis marks. */
const QUESTION_LINE = /^[\s>#*_\-•]*(questions? for you|open questions?|decisions? needed)\b/iu;
/** A line that opens a section of questions already settled; the lines under it are history, not asks. */
const RESOLVED_LINE = /^[\s>#*_\-•]*(resolved|answered|decided|closed)\b[^\n]*$/iu;
/** A block `needs_you` in a status file, when the file is cut short and no longer parses as JSON. */
const NEEDS_YOU_BLOCK = /"needs_you"\s*:\s*\{/u;

const statusSchema = boundary.object({ needs_you: boundary.optional(boundary.json) });
const questionsSchema = boundary.object({ questions: boundary.optional(boundary.array(boundary.json)) });

function hasNeedsYou(summary: string): boolean {
  let status: { needs_you?: JsonValue } | undefined;
  try {
    status = decodeOptionalBoundary(JSON.parse(summary), statusSchema);
  } catch {
    return NEEDS_YOU_BLOCK.test(summary);
  }
  const block = status?.needs_you;
  if (block === undefined) return false;
  const list = decodeOptionalBoundary(block, boundary.array(boundary.json));
  if (list) return list.length > 0;
  const fields = decodeOptionalBoundary(block, boundary.jsonObject);
  if (!fields) return false;
  const questions = decodeOptionalBoundary(fields, questionsSchema)?.questions;
  return questions ? questions.length > 0 : Object.keys(fields).length > 0;
}

function hasQuestionLine(summary: string): boolean {
  let settled = false;
  for (const line of summary.split(/\r?\n/u)) {
    // A blank line or a new heading ends a Resolved section.
    if (line.trim() === '' || /^\s*#/u.test(line)) settled = false;
    if (RESOLVED_LINE.test(line)) { settled = true; continue; }
    if (!settled && QUESTION_LINE.test(line)) return true;
  }
  return false;
}

/**
 * A ready or done report cannot also ask the owner something: a question there reaches no one,
 * because only a blocked report becomes an approval. Plain text and JSON inspection, no model.
 */
export function refuseReadyWithQuestion(state: TerminalAgentReportState, summary: string | undefined): void {
  if (state !== 'ready' && state !== 'done') return;
  if (!summary || (!hasQuestionLine(summary) && !hasNeedsYou(summary))) return;
  throw new PaneError(
    'ERR_REPORT_READY_WITH_QUESTION',
    'This report is ready but asks the owner a question, so nothing reached them. Nothing was recorded.',
    'Report it blocked with --question and --choices, or remove the question.',
  );
}
