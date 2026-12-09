import { ActionAPGLExpr, APGLExpr, SeqAPGLExpr } from "../ast/mod.ts";
import { Action, HaltOutAction, NopAction, parseAction } from "../../deps.ts";

/**
 * アクションの統合による最適化
 */
export function optimize(expr: APGLExpr): APGLExpr {
    return expr.transform(optimizeOnce);
}

function optimizeOnce(expr: APGLExpr): APGLExpr {
    return expr instanceof SeqAPGLExpr ? optimizeSeqAPGLExpr(expr) : expr;
}

export function mergeActionAPGLExpr(
    a: ActionAPGLExpr,
    b: ActionAPGLExpr,
): ActionAPGLExpr | undefined {
    const mergedActions = merge(toActions(a), toActions(b));
    return mergedActions === undefined ? undefined : fromActions(mergedActions);
}

export function mergeActions(
    as: readonly Action[],
    bs: readonly Action[],
): Action[] | undefined {
    return merge(as, bs);
}

const NOP_CACHE = new NopAction();

function merge(
    as: readonly Action[],
    bs: readonly Action[],
): Action[] | undefined {
    if (as.length === 0) {
        return bs.slice();
    }

    if (bs.length === 0) {
        return as.slice();
    }

    if (as.some((x) => x instanceof HaltOutAction)) {
        return undefined;
    }

    if (bs.some((x) => x instanceof HaltOutAction)) {
        return undefined;
    }

    const asWithoutNOP = as.filter((x) => !(x instanceof NopAction));
    const bsWithoutNOP = bs.filter((x) => !(x instanceof NopAction));

    const asWithoutNOPNonReturn = asWithoutNOP.every((a) =>
        !a.doesReturnValue()
    );

    const bsWithoutNOPNonReturn = bsWithoutNOP.every((b) =>
        !b.doesReturnValue()
    );

    if (!asWithoutNOPNonReturn && !bsWithoutNOPNonReturn) {
        // 両方とも値を返していればマージ不可
        return undefined;
    }

    const distinctComponent = asWithoutNOP.every((a) => {
        return bsWithoutNOP.every((b) => {
            return !a.isSameComponent(b);
        });
    });

    if (!distinctComponent) {
        // 同じコンポーネントがあればマージ不可
        return undefined;
    }

    const merged = asWithoutNOP.concat(bsWithoutNOP);
    if (asWithoutNOPNonReturn && bsWithoutNOPNonReturn) {
        // 両方とも値を返さなければNOPを追加
        merged.push(NOP_CACHE);
    }

    return merged;
}

function toActions(actionExpr: ActionAPGLExpr): Action[] {
    return actionExpr.actions.flatMap((x) => {
        const a = parseAction(x);
        return a !== undefined ? [a] : [];
    });
}

function fromActions(actions: Action[]): ActionAPGLExpr {
    return new ActionAPGLExpr(actions.map((action) => action.pretty()));
}

/**
 * Schedules a contiguous run of non-HALT_OUT ActionAPGLExpr action lists using
 * ASAP per-component list scheduling: actions on independent components are packed
 * into the earliest compatible slot while strictly preserving per-component order,
 * returning-action order, and the final return value of the sequence.
 */
function scheduleActionRun(run: readonly Action[][]): ActionAPGLExpr[] {
    let sawNop = false;
    const allActions: Action[] = [];

    for (const actions of run) {
        for (const action of actions) {
            if (action instanceof NopAction) {
                sawNop = true;
            } else {
                allActions.push(action);
            }
        }
    }

    if (allActions.length === 0) {
        return sawNop ? [fromActions([NOP_CACHE])] : [];
    }

    // If the last action list ends with a non-NOP returning action, reserve it for the
    // final slot so the sequence's return value is preserved.
    let finalReturning: Action | undefined = undefined;
    const lastList = run[run.length - 1];
    if (lastList !== undefined) {
        const lastRet = lastList.find(
            (a) => !(a instanceof NopAction) && a.doesReturnValue(),
        );
        if (lastRet !== undefined) {
            const idx = allActions.lastIndexOf(lastRet);
            if (idx !== -1) {
                allActions.splice(idx, 1);
                finalReturning = lastRet;
            }
        }
    }

    const slots: { actions: Action[]; hasReturn: boolean }[] = [];

    const placeInSlot = (action: Action, minSlot: number) => {
        const isRet = action.doesReturnValue();
        let target = minSlot;
        while (target < slots.length) {
            const slot = slots[target];
            if (slot === undefined) break;
            const conflict = (isRet && slot.hasReturn) ||
                slot.actions.some((existing) => existing.isSameComponent(action));
            if (!conflict) {
                slot.actions.push(action);
                if (isRet) {
                    slot.hasReturn = true;
                }
                return target;
            }
            target++;
        }
        slots.push({ actions: [action], hasReturn: isRet });
        return target;
    };

    let lastReturningSlot = -1;
    for (const action of allActions) {
        // Must come strictly after any earlier action on the same component.
        let minSlot = 0;
        for (let i = slots.length - 1; i >= 0; i--) {
            const slot = slots[i];
            if (
                slot !== undefined &&
                slot.actions.some((existing) => existing.isSameComponent(action))
            ) {
                minSlot = i + 1;
                break;
            }
        }
        if (action.doesReturnValue() && lastReturningSlot + 1 > minSlot) {
            minSlot = lastReturningSlot + 1;
        }
        const placed = placeInSlot(action, minSlot);
        if (action.doesReturnValue()) {
            lastReturningSlot = placed;
        }
    }

    if (finalReturning !== undefined) {
        // Place the final returning action in the last slot (or a new slot after it).
        const minSlot = Math.max(slots.length - 1, lastReturningSlot + 1, 0);
        placeInSlot(finalReturning, minSlot);
    }

    return slots.map((slot) => {
        if (!slot.hasReturn) {
            slot.actions.push(NOP_CACHE);
        }
        return fromActions(slot.actions);
    });
}

function optimizeSeqAPGLExpr(seqExpr: SeqAPGLExpr): SeqAPGLExpr {
    const newExprs: APGLExpr[] = [];
    let run: Action[][] = [];

    const flushRun = () => {
        if (run.length !== 0) {
            newExprs.push(...scheduleActionRun(run));
            run = [];
        }
    };

    for (const expr of seqExpr.exprs) {
        if (expr instanceof ActionAPGLExpr) {
            const actions: Action[] = toActions(expr);
            if (actions.some((x) => x instanceof HaltOutAction)) {
                flushRun();
                newExprs.push(fromActions(actions));
            } else if (actions.length !== 0) {
                run.push(actions);
            }
        } else {
            flushRun();
            newExprs.push(expr);
        }
    }

    flushRun();
    return new SeqAPGLExpr(newExprs);
}
