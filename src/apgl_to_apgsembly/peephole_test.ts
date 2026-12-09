import { assertEquals, runAPGsembly, test } from "../deps_test.ts";
import { Line, transpileAPGL } from "./transpiler.ts";
import { optimizeAPGsemblyLines } from "./peephole.ts";
import {
    ActionAPGLExpr,
    BreakAPGLExpr,
    IfAPGLExpr,
    LoopAPGLExpr,
    SeqAPGLExpr,
} from "../apgl/ast/mod.ts";

test("peephole fuses NOP back-edge into loop header READ and removes dead NOP transitions", () => {
    // Classic reverseAll(B0, B1) loop pattern:
    //   STATE_1;  *; STATE_2; READ B0
    //   STATE_2;  Z; STATE_3; TDEC B0
    //   STATE_2; NZ; STATE_4; TDEC B0, INC B1
    //   STATE_3;  Z; STATE_END; NOP
    //   STATE_3; NZ; STATE_1; INC B1, NOP   -> should fuse into INC B1, READ B0 -> STATE_2
    //   STATE_4;  *; STATE_1; SET B1, NOP   -> should fuse into SET B1, READ B0 -> STATE_2
    const lines = [
        new Line({ currentState: "INITIAL", prevOutput: "ZZ", nextState: "STATE_1", actions: ["NOP"] }),
        new Line({ currentState: "STATE_1", prevOutput: "*", nextState: "STATE_2", actions: ["READ B0"] }),
        new Line({ currentState: "STATE_2", prevOutput: "Z", nextState: "STATE_3", actions: ["TDEC B0"] }),
        new Line({ currentState: "STATE_2", prevOutput: "NZ", nextState: "STATE_4", actions: ["TDEC B0", "INC B1"] }),
        new Line({ currentState: "STATE_3", prevOutput: "Z", nextState: "STATE_END", actions: ["NOP"] }),
        new Line({ currentState: "STATE_3", prevOutput: "NZ", nextState: "STATE_1", actions: ["INC B1", "NOP"] }),
        new Line({ currentState: "STATE_4", prevOutput: "*", nextState: "STATE_1", actions: ["SET B1", "NOP"] }),
        new Line({ currentState: "STATE_END", prevOutput: "*", nextState: "STATE_END", actions: ["HALT"] }),
    ];

    const optimized = optimizeAPGsemblyLines(lines);
    const byKey = new Map(
        optimized.map((l) => [`${l.inner.currentState}:${l.inner.prevOutput}`, l.inner]),
    );

    assertEquals(byKey.get("STATE_3:NZ"), {
        currentState: "STATE_3",
        prevOutput: "NZ",
        nextState: "STATE_2",
        actions: ["INC B1", "READ B0"],
    });
    assertEquals(byKey.get("STATE_4:*"), {
        currentState: "STATE_4",
        prevOutput: "*",
        nextState: "STATE_2",
        actions: ["SET B1", "READ B0"],
    });
});

test("peephole does not fuse returning non-NOP action into another state", () => {
    // STATE_1 returns Z/NZ from TDEC U0; fusing INC U1, NOP from STATE_2 would change
    // the return value observed by STATE_3 from Z (NOP) to Z/NZ (TDEC U0).
    const lines = [
        new Line({ currentState: "INITIAL", prevOutput: "ZZ", nextState: "STATE_1", actions: ["NOP"] }),
        new Line({ currentState: "STATE_1", prevOutput: "*", nextState: "STATE_2", actions: ["TDEC U0"] }),
        new Line({ currentState: "STATE_2", prevOutput: "*", nextState: "STATE_3", actions: ["INC U1", "NOP"] }),
        new Line({ currentState: "STATE_3", prevOutput: "Z", nextState: "STATE_END", actions: ["OUTPUT 1", "NOP"] }),
        new Line({ currentState: "STATE_3", prevOutput: "NZ", nextState: "STATE_END", actions: ["OUTPUT 2", "NOP"] }),
        new Line({ currentState: "STATE_END", prevOutput: "*", nextState: "STATE_END", actions: ["HALT"] }),
    ];

    const optimized = optimizeAPGsemblyLines(lines);
    const src = [
        "#COMPONENTS U0-1, OUTPUT",
        '#REGISTERS {"U0": 1}',
        ...optimized.map((l) => `${l.inner.currentState}; ${l.inner.prevOutput}; ${l.inner.nextState}; ${l.inner.actions.join(", ")}`),
    ].join("\n");
    const machine = runAPGsembly(src);
    assertEquals(machine.actionExecutor.output.getString(), "1");
});

test("peephole preserves semantics on a loop with break and reduces step count", () => {
    const expr = new SeqAPGLExpr([
        new LoopAPGLExpr(
            new IfAPGLExpr(
                new ActionAPGLExpr(["TDEC U0"]),
                new BreakAPGLExpr(1),
                new ActionAPGLExpr(["INC U1", "NOP"]),
            ),
        ),
    ]);

    const unoptimized = transpileAPGL(expr, { noOptimize: true });
    const optimized = transpileAPGL(expr);

    const run = (body: string[]) => {
        const src = [
            "#COMPONENTS U0-1",
            '#REGISTERS {"U0": 10}',
            ...body,
        ].join("\n");
        const m = runAPGsembly(src);
        return {
            u1: m.actionExecutor.uRegMap.get(1)?.value ?? 0,
            steps: m.stepCount,
        };
    };

    const resUnoptimized = run(unoptimized);
    const resOptimized = run(optimized);
    assertEquals(resOptimized.u1, 10);
    assertEquals(resUnoptimized.u1, 10);
    assertEquals(resOptimized.steps < resUnoptimized.steps, true);
});
