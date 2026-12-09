// Peephole optimizer for generated APGsembly state transitions.
//
// Fuses NOP-returning transitions into unconditional (*) target states when their
// actions use disjoint components, then removes states unreachable from INITIAL.

import { mergeActions } from "../apgl/action_optimizer/mod.ts";
import { Action, NopAction } from "../deps.ts";
import { INITIAL_STATE, Line } from "./transpiler.ts";

/**
 * Returns true if the actions' only returning action is NOP (all other actions do not return a value).
 * Only such transitions can safely absorb a target state's actions without altering the
 * return value observed by the target's successor state.
 */
function returnsOnlyViaNop(actions: readonly Action[]): boolean {
    let hasNop = false;
    for (const action of actions) {
        if (action instanceof NopAction) {
            hasNop = true;
        } else if (action.doesReturnValue()) {
            return false;
        }
    }
    return hasNop;
}

/**
 * Applies cross-jump NOP transition fusion and dead-state elimination to APGsembly lines.
 */
export function optimizeAPGsemblyLines(lines: readonly Line[]): Line[] {
    // Group lines by currentState to find single-transition unconditional (*) target states.
    const byState = new Map<string, Line[]>();
    for (const line of lines) {
        const list = byState.get(line.inner.currentState);
        if (list !== undefined) {
            list.push(line);
        } else {
            byState.set(line.inner.currentState, [line]);
        }
    }

    const mergeableTarget = new Map<
        string,
        { readonly line: Line; readonly actions: readonly Action[] }
    >();
    for (const [state, stateLines] of byState) {
        if (state === INITIAL_STATE || stateLines.length !== 1) {
            continue;
        }
        const target = stateLines[0];
        if (
            target === undefined ||
            target.inner.prevOutput !== "*" ||
            target.inner.nextState === state
        ) {
            continue;
        }
        const parsed = target.getParsedActions();
        if (parsed === null) {
            continue;
        }
        mergeableTarget.set(state, { line: target, actions: parsed });
    }

    // Fuse each eligible transition forward across mergeable target states.
    const fusedLines: Line[] = lines.map((line) => {
        if (
            line.inner.currentState === INITIAL_STATE ||
            line.inner.prevOutput === "ZZ"
        ) {
            return line;
        }

        let currentParsed = line.getParsedActions();
        if (currentParsed === null) {
            return line;
        }

        let nextState = line.inner.nextState;
        let changed = false;
        const visited = new Set<string>([line.inner.currentState]);

        while (returnsOnlyViaNop(currentParsed)) {
            if (visited.has(nextState)) {
                break;
            }
            const target = mergeableTarget.get(nextState);
            if (target === undefined) {
                break;
            }
            const merged = mergeActions(currentParsed, target.actions);
            if (merged === undefined) {
                break;
            }
            visited.add(nextState);
            currentParsed = merged;
            nextState = target.line.inner.nextState;
            changed = true;
        }

        if (!changed) {
            return line;
        }

        return new Line(
            {
                currentState: line.inner.currentState,
                prevOutput: line.inner.prevOutput,
                nextState,
                actions: currentParsed.map((action) => action.pretty()),
            },
            currentParsed,
        );
    });

    // Remove states unreachable from INITIAL_STATE.
    const fusedByState = new Map<string, Line[]>();
    for (const line of fusedLines) {
        const list = fusedByState.get(line.inner.currentState);
        if (list !== undefined) {
            list.push(line);
        } else {
            fusedByState.set(line.inner.currentState, [line]);
        }
    }

    const reachable = new Set<string>([INITIAL_STATE]);
    const queue: string[] = [INITIAL_STATE];
    while (queue.length > 0) {
        const state = queue.shift();
        if (state === undefined) break;
        const outgoing = fusedByState.get(state);
        if (outgoing === undefined) continue;
        for (const line of outgoing) {
            const next = line.inner.nextState;
            if (!reachable.has(next)) {
                reachable.add(next);
                queue.push(next);
            }
        }
    }

    return fusedLines.filter((line) => reachable.has(line.inner.currentState));
}
