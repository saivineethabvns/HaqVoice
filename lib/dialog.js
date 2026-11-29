// The conversation logic, as pure functions so it can be tested without a browser or a database.
//
//   understand()    a new utterance, or the answer to a follow-up question
//   stateFor()      what to do with an already-parsed sentence (ask, confirm, balance, unknown)
//   answerConfirm() the answer to "Is this correct?": yes, no, or a correction like "nahi, 900 rupaye"
import { parseUtterance, mergeDraft, applyCorrection, parseYesNo, dateFromString } from "./parser.js";
import { confirmPrompt, askMissing, ambiguousNumber, MSG } from "./messages.js";

const moneyOf = (p) => (p.intent === "work" ? p.rate : p.intent === "payment" ? p.amount : undefined);
const fieldOf = (p) => (p.intent === "work" ? "rate" : "amount");

/**
 * If the recogniser's other guesses read the money differently (800 vs 1800), return the two candidates.
 * We never silently pick one: the worker is asked about that number only.
 */
function findAmbiguity(parsed, alternatives, opts) {
  const top = moneyOf(parsed);
  if (top === undefined) return null;
  for (const alt of alternatives) {
    const other = parseUtterance(alt, opts);
    if (other.intent === parsed.intent && moneyOf(other) !== undefined && moneyOf(other) !== top) {
      return { field: fieldOf(parsed), values: [top, moneyOf(other)] };
    }
  }
  return null;
}

/**
 * Decide the next step for a parsed sentence, whoever parsed it (the rules or the optional AI model).
 * Balance replies need the database, so the caller builds that one.
 * @returns {{ state: 'confirm'|'ask'|'balance'|'unknown', parsed: object, reply: object|null }}
 */
export function stateFor(parsed, today) {
  if (parsed.intent === "balance") return { state: "balance", parsed, reply: null };

  if (parsed.intent === "work" || parsed.intent === "payment") {
    if (parsed.ambiguity) return { state: "ask", parsed, reply: ambiguousNumber(parsed.ambiguity.field, parsed.ambiguity.values) };
    if (parsed.missing.length > 0) return { state: "ask", parsed, reply: askMissing(parsed.missing[0]) };
    return { state: "confirm", parsed, reply: confirmPrompt(parsed, today) };
  }

  return { state: "unknown", parsed, reply: parsed.missing.includes("speech") ? MSG.nothingHeard : MSG.notUnderstood };
}

export function understand({ text, alternatives = [], draft, contractors = [], today, hint }) {
  const opts = { contractors, hint, today: dateFromString(today) };

  let parsed;
  if (draft) {
    parsed = mergeDraft(draft, text, opts);
  } else {
    parsed = parseUtterance(text, opts);
    if ((parsed.intent === "work" || parsed.intent === "payment") && parsed.missing.length === 0) {
      const amb = findAmbiguity(parsed, alternatives.slice(1), opts);
      if (amb) parsed.ambiguity = amb;
    }
  }
  return stateFor(parsed, today);
}

/** @returns {{ answer: 'yes'|'no'|'corrected'|null, parsed?: object, reply?: object }} */
export function answerConfirm({ text, parsed, contractors = [], today }) {
  const answer = parseYesNo(text);
  if (answer === "yes") return { answer: "yes" };

  const corrected = applyCorrection(parsed, text, { contractors, today: dateFromString(today) });
  if (corrected) return { answer: "corrected", parsed: corrected, reply: confirmPrompt(corrected, today) };
  if (answer === "no") return { answer: "no" };
  return { answer: null, reply: MSG.sayYesNo };
}
