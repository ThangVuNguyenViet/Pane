import { describe, expect, it } from 'vitest';
import { refuseReadyWithQuestion } from './reportQuestionCheck';

const refused = { code: 'ERR_REPORT_READY_WITH_QUESTION', next: 'Report it blocked with --question and --choices, or remove the question.' };

describe('refuseReadyWithQuestion', () => {
  it.each(['Questions for you', 'Open question', 'Decision needed'])('refuses a ready or done report with a "%s" line', (heading) => {
    const summary = `Built the export.\n\n${heading}: use ids or numbers?`;
    expect(() => refuseReadyWithQuestion('ready', summary)).toThrow(expect.objectContaining(refused));
    expect(() => refuseReadyWithQuestion('done', summary)).toThrow(expect.objectContaining(refused));
  });

  it('says what happened in the message', () => {
    expect(() => refuseReadyWithQuestion('ready', '## Open questions\n- which one?')).toThrow('This report is ready but asks the owner a question, so nothing reached them.');
  });

  it('refuses a needs_you block in a status file, parsed or cut short', () => {
    const block = { state: 'ready', needs_you: { questions: [{ q: 'Id or number?' }] } };
    expect(() => refuseReadyWithQuestion('done', JSON.stringify(block))).toThrow(expect.objectContaining(refused));
    expect(() => refuseReadyWithQuestion('ready', `${JSON.stringify(block).slice(0, -8)}`)).toThrow(expect.objectContaining(refused));
  });

  it('accepts a needs_you block that holds nothing', () => {
    expect(() => refuseReadyWithQuestion('ready', JSON.stringify({ state: 'ready', needs_you: { questions: [] } }))).not.toThrow();
    expect(() => refuseReadyWithQuestion('ready', JSON.stringify({ state: 'ready' }))).not.toThrow();
  });

  it('accepts a report that quotes a past question under Resolved:', () => {
    const summary = 'Shipped the CSV export.\n\nResolved:\n- Open question: ids or numbers? The owner chose ids.\n- Decision needed: retry policy. Chose exponential.\n\nNothing else is open.';
    expect(() => refuseReadyWithQuestion('ready', summary)).not.toThrow();
    expect(() => refuseReadyWithQuestion('done', 'Resolved: Open question: ids or numbers? Chose ids.')).not.toThrow();
  });

  it('still refuses a question that comes after a Resolved section', () => {
    expect(() => refuseReadyWithQuestion('ready', 'Resolved:\n- Open question: ids? Chose ids.\n\nOpen question: dark mode too?')).toThrow(expect.objectContaining(refused));
  });

  it('accepts prose that only mentions questions, and leaves blocked and failed reports alone', () => {
    expect(() => refuseReadyWithQuestion('ready', 'There were no open questions left; the decision needed was made earlier.')).not.toThrow();
    expect(() => refuseReadyWithQuestion('blocked', 'Open question: ids or numbers?')).not.toThrow();
    expect(() => refuseReadyWithQuestion('failed', 'Decision needed: x')).not.toThrow();
  });
});
