import { mergeActionAPGLExpr, optimize } from "./mod.ts";
import { assertEquals, test } from "../../deps_test.ts";
import {
    ActionAPGLExpr,
    IfAPGLExpr,
    LoopAPGLExpr,
    SeqAPGLExpr,
    WhileAPGLExpr,
} from "../ast/mod.ts";

test("optimize empty", () => {
    const before = new SeqAPGLExpr([]);
    const after = new SeqAPGLExpr([]);
    assertEquals(optimize(before), after);
});

test("optimize invalid action", () => {
    const before = new SeqAPGLExpr([new ActionAPGLExpr(["__NOT_ACTION__"])]);
    const after = new SeqAPGLExpr([]);
    assertEquals(optimize(before), after);
});

test("optimize right empty", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U1"]),
        new ActionAPGLExpr([]),
    ]);
    const after = new SeqAPGLExpr([new ActionAPGLExpr(["TDEC U1"])]);
    assertEquals(optimize(before), after);
});

test("optimize right HALT_OUT", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U1"]),
        new ActionAPGLExpr(["HALT_OUT"]),
    ]);
    assertEquals(optimize(before), before);
});

test("optimize right HALT_OUT 2", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["HALT_OUT"]),
    ]);
    assertEquals(optimize(before), before);
});

test("optimize left HALT_OUT", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["HALT_OUT"]),
        new ActionAPGLExpr(["TDEC U1"]),
    ]);
    assertEquals(optimize(before), before);
});

test("optimize left HALT_OUT 2", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["HALT_OUT"]),
        new ActionAPGLExpr(["INC U1", "NOP"]),
    ]);
    assertEquals(optimize(before), before);
});

test("optimize one nop", () => {
    const before = new SeqAPGLExpr([new ActionAPGLExpr(["NOP"])]);
    assertEquals(optimize(before), before);
});

test("optimize two nop", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["NOP"]),
        new ActionAPGLExpr(["NOP"]),
    ]);
    const after = new SeqAPGLExpr([new ActionAPGLExpr(["NOP"])]);
    assertEquals(optimize(before), after);
});

test("optimize three nop", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["NOP"]),
        new ActionAPGLExpr(["NOP"]),
        new ActionAPGLExpr(["NOP"]),
    ]);
    const after = new SeqAPGLExpr([new ActionAPGLExpr(["NOP"])]);
    assertEquals(optimize(before), after);
});

test("optimize two inc", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "INC U2", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize three inc", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
        new ActionAPGLExpr(["INC U3", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "INC U2", "INC U3", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize four inc", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
        new ActionAPGLExpr(["INC U3", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "INC U2", "INC U3", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize independent BReg push1 interleaving", () => {
    // [INC B1, SET B1, INC B2, SET B2] packs into 2 steps instead of 3.
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC B1", "NOP"]),
        new ActionAPGLExpr(["SET B1", "NOP"]),
        new ActionAPGLExpr(["INC B2", "NOP"]),
        new ActionAPGLExpr(["SET B2", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC B1", "INC B2", "NOP"]),
        new ActionAPGLExpr(["SET B1", "SET B2", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize preserves final returning action in last slot", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U0", "NOP"]),
        new ActionAPGLExpr(["INC U0", "NOP"]),
        new ActionAPGLExpr(["TDEC U1"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U0", "NOP"]),
        new ActionAPGLExpr(["INC U0", "TDEC U1"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize two tdec", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U1"]),
        new ActionAPGLExpr(["TDEC U2"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U1"]),
        new ActionAPGLExpr(["TDEC U2"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize inc and tdec", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["TDEC U2"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "TDEC U2"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize tdec and inc", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U2"]),
        new ActionAPGLExpr(["INC U1", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U2", "INC U1"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize inc twice", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U1", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U1", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize inner", () => {
    const inner1 = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
    ]);
    const inner2 = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "INC U2", "NOP"]),
    ]);
    {
        const before = new SeqAPGLExpr([inner1]);
        const after = new SeqAPGLExpr([inner2]);
        assertEquals(optimize(before), after);
    }
    {
        const before = new LoopAPGLExpr(inner1);
        const after = new LoopAPGLExpr(inner2);
        assertEquals(optimize(before), after);
    }
    {
        const before = new WhileAPGLExpr("Z", inner1, inner1);
        const after = new WhileAPGLExpr("Z", inner2, inner2);
        assertEquals(optimize(before), after);
    }
    {
        const before = new IfAPGLExpr(inner1, inner1, inner1);
        const after = new IfAPGLExpr(inner2, inner2, inner2);
        assertEquals(optimize(before), after);
    }
});

test("optimize loop", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
        new LoopAPGLExpr(new SeqAPGLExpr([])),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "INC U2", "NOP"]),
        new LoopAPGLExpr(new SeqAPGLExpr([])),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize loop between", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new LoopAPGLExpr(new SeqAPGLExpr([])),
        new ActionAPGLExpr(["INC U2", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U1", "NOP"]),
        new LoopAPGLExpr(new SeqAPGLExpr([])),
        new ActionAPGLExpr(["INC U2", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize loop inner", () => {
    const before = new LoopAPGLExpr(
        new SeqAPGLExpr([
            new ActionAPGLExpr(["INC U1", "NOP"]),
            new ActionAPGLExpr(["INC U2", "NOP"]),
        ]),
    );

    const after = new LoopAPGLExpr(
        new SeqAPGLExpr([
            new ActionAPGLExpr(["INC U1", "INC U2", "NOP"]),
        ]),
    );
    assertEquals(optimize(before), after);
});

// TODO
// test("not optimize if condition ", () => {
//     const before = new IfAPGLExpr(
//         new SeqAPGLExpr([
//             new ActionAPGLExpr(["INC U1", "NOP"]),
//             new ActionAPGLExpr(["INC U2", "NOP"]),
//         ]),
//         new ActionAPGLExpr(["NOP"]),
//         new ActionAPGLExpr(["NOP"]),
//     );

//     assertEquals(optimize(before), before);
// });

test("mergeActionAPGLExpr 1", () => {
    assertEquals(
        mergeActionAPGLExpr(
            new ActionAPGLExpr(["INC U1", "NOP"]),
            new ActionAPGLExpr(["INC U2", "NOP"]),
        ),
        new ActionAPGLExpr(["INC U1", "INC U2", "NOP"]),
    );
});

test("mergeActionAPGLExpr 2", () => {
    assertEquals(
        mergeActionAPGLExpr(
            new ActionAPGLExpr(["TDEC U1", "NOP"]),
            new ActionAPGLExpr(["TDEC U2", "NOP"]),
        ),
        undefined,
    );
});

test("mergeActionAPGLExpr 3", () => {
    assertEquals(
        mergeActionAPGLExpr(
            new ActionAPGLExpr(["INC U1", "NOP"]),
            new ActionAPGLExpr(["INC U1", "NOP"]),
        ),
        undefined,
    );
});

test("optimize B2D parallel axes and SET B2D barrier", () => {
    // INC B2DX and INC B2DY can run together, but SET B2D blocks INC B2DY after it.
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC B2DX", "NOP"]),
        new ActionAPGLExpr(["INC B2DY", "NOP"]),
        new ActionAPGLExpr(["SET B2D", "NOP"]),
        new ActionAPGLExpr(["INC B2DY", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC B2DX", "INC B2DY", "NOP"]),
        new ActionAPGLExpr(["SET B2D", "NOP"]),
        new ActionAPGLExpr(["INC B2DY", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize preserves OUTPUT order while packing independent registers", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["OUTPUT 1", "NOP"]),
        new ActionAPGLExpr(["INC U0", "NOP"]),
        new ActionAPGLExpr(["OUTPUT 2", "NOP"]),
        new ActionAPGLExpr(["INC U1", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["OUTPUT 1", "INC U0", "INC U1", "NOP"]),
        new ActionAPGLExpr(["OUTPUT 2", "NOP"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize keeps ADD actions ordered on same component", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["ADD A1", "NOP"]),
        new ActionAPGLExpr(["ADD B0"]),
        new ActionAPGLExpr(["INC U0", "NOP"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["ADD A1", "INC U0", "NOP"]),
        new ActionAPGLExpr(["ADD B0"]),
    ]);
    assertEquals(optimize(before), after);
});

test("optimize keeps HALT_OUT as a scheduling barrier", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["INC U0", "NOP"]),
        new ActionAPGLExpr(["HALT_OUT"]),
        new ActionAPGLExpr(["INC U1", "NOP"]),
    ]);
    assertEquals(optimize(before), before);
});

test("optimize multiple returning actions preserves order and final return slot", () => {
    const before = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U0"]),
        new ActionAPGLExpr(["INC U0", "NOP"]),
        new ActionAPGLExpr(["TDEC U1"]),
        new ActionAPGLExpr(["INC U2", "NOP"]),
        new ActionAPGLExpr(["TDEC U2"]),
    ]);

    const after = new SeqAPGLExpr([
        new ActionAPGLExpr(["TDEC U0", "INC U2"]),
        new ActionAPGLExpr(["INC U0", "TDEC U1"]),
        new ActionAPGLExpr(["TDEC U2"]),
    ]);
    assertEquals(optimize(before), after);
});
