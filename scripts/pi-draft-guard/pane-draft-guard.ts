/**
 * Pane Draft Guard
 *
 * Active only in a Pi tab that Pane runs (PANE_PANEL_ID set) in the interactive TUI.
 *
 * Pane can't see Pi's composer yet (agentScreenSignature.ts reports no composer for Pi),
 * so it types its own lines ("[From Pane, To-dos] …", "answer: Q-…", Autopilot, …) into
 * the tab even while the person has a half-typed draft. Without this guard the line is
 * inserted into the draft at the cursor and the Enter after it sends both.
 *
 * How it tells Pane's input from the person's keys:
 * - Pane writes a line to a Pi tab as one PTY write: the text, then "\r".
 * - Pi splits each stdin chunk into single key events and hands them to terminal input
 *   listeners synchronously, so Pane's line arrives as many events in the same tick.
 * - The person's keys arrive one per event, tens of ms apart, and their pastes arrive as
 *   one bracketed-paste event. A person never produces several printable characters and
 *   Enter within a few milliseconds.
 *
 * So: an Enter that ends a burst (characters with gaps under BURST_GAP_MS that start like a
 * Pane line or run ≥ MIN_UNPREFIXED_CHARS) is injected. If the editor held a draft when the burst started, the guard swallows the
 * Enter, puts the draft back exactly as it was, and hands the line to the agent with
 * sendUserMessage (steer when the agent is working, as Enter would). With an empty
 * editor it does nothing, so Pane's normal path is untouched.
 *
 * Limits: Pane text staged without Enter (bracketed paste, e.g. resource monitor
 * staging) is indistinguishable from the person's own paste and is not touched.
 * The cursor goes back to the end of the restored draft. Set PANE_DRAFT_GUARD_LOG to
 * a file path to log burst decisions.
 */

import { appendFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

/** Two events this close together belong to one write. A person's keys are ≥ ~30 ms apart. */
const BURST_GAP_MS = 8;
/** A long burst whose Enter got split into a later PTY read still counts within this window. */
const LATE_ENTER_MS = 60;
const LATE_ENTER_MIN_CHARS = 16;
/**
 * A stalled Pi can receive a few of the person's keys and their Enter in one read. A burst counts
 * as Pane's only when it starts like a Pane line, or is longer than anyone types during a stall.
 */
const PANE_LINE = /^(?:\[From |(?:answer|reply|closed|correction): |Read and follow )/;
const MIN_UNPREFIXED_CHARS = 20;

const LOG = process.env.PANE_DRAFT_GUARD_LOG;
function log(line: string): void {
	if (!LOG) return;
	try {
		appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
	} catch {
		// logging is best effort
	}
}

function isEnter(data: string): boolean {
	return data === "\r" || data === "\x1b[13u" || data === "\x1b[13;1u";
}

/** Text an event adds to the editor, or undefined for keys that aren't text. */
function textOf(data: string): string | undefined {
	if (data === "\n") return "\n";
	if (data.startsWith("\x1b")) return undefined;
	if (data.length === 0) return undefined;
	const code = data.codePointAt(0) ?? 0;
	if (code < 0x20 || code === 0x7f) return undefined;
	return data;
}

export default function paneDraftGuard(pi: ExtensionAPI) {
	if (!process.env.PANE_PANEL_ID) return;

	let unsubscribe: (() => void) | undefined;

	function install(ctx: ExtensionContext): void {
		unsubscribe?.();
		unsubscribe = undefined;
		if (ctx.mode !== "tui") return;

		let lastAt = 0;
		let burst = "";
		let burstOther = false;
		let draftAtStart = "";

		unsubscribe = ctx.ui.onTerminalInput((data) => {
			const now = performance.now();
			const gap = now - lastAt;
			const inBurst = gap < BURST_GAP_MS;

			if (isEnter(data)) {
				const lateEnter = !inBurst && gap < LATE_ENTER_MS && burst.length >= LATE_ENTER_MIN_CHARS;
				const looksLikePane = PANE_LINE.test(burst) || burst.length >= MIN_UNPREFIXED_CHARS;
				const injected = (inBurst || lateEnter) && burst.length >= 2 && !burstOther && looksLikePane;
				const line = burst;
				const draft = draftAtStart;
				lastAt = now;
				burst = "";
				burstOther = false;
				if (!injected) return undefined;
				log(`burst chars=${line.length} gap=${gap.toFixed(1)}ms draft=${draft.length} line=${JSON.stringify(line.slice(0, 80))}`);
				if (draft.trim().length === 0) return undefined;
				ctx.ui.setEditorText(draft);
				const text = line.trim();
				if (text.length > 0) {
					if (ctx.isIdle()) pi.sendUserMessage(text);
					else pi.sendUserMessage(text, { deliverAs: "steer" });
				}
				ctx.ui.notify("Pane's message went to the agent. Your draft is still in the editor.", "info");
				log(`held draft, delivered line (${ctx.isIdle() ? "idle" : "steer"})`);
				return { consume: true };
			}

			if (!inBurst) {
				// First event of a new write: remember the editor as the person left it.
				draftAtStart = ctx.ui.getEditorText();
				burst = "";
				burstOther = false;
			}
			lastAt = now;
			const text = textOf(data);
			if (text === undefined) burstOther = true;
			else burst += text;
			return undefined;
		});
	}

	pi.on("session_start", (_event, ctx) => install(ctx));
	pi.on("session_shutdown", () => {
		unsubscribe?.();
		unsubscribe = undefined;
	});
}
