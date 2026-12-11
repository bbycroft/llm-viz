import { genModelViewMatrices, ICamera, ICameraPos, updateCamera } from "./Camera";
import { drawAllArrows } from "./components/Arrow";
import { drawBlockLabels } from "./components/SectionLabels";
import { drawModelCard } from "./components/ModelCard";
import { IGptModelLink, IGpuGptModel, IModelShape } from "./GptModel";
import { genGptModelLayout, IBlkDef, IGptModelLayout } from "./GptModelLayout";
import { drawText, IFontAtlasData, IFontOpts, measureText } from "./render/fontRender";
import { initRender, IRenderState, IRenderView, renderModel, resetRenderBuffers } from "./render/modelRender";
import { beginQueryAndGetPrevMs, endQuery } from "./render/queryManager";
import { SavedState } from "./SavedState";
import { isNotNil } from "@/src/utils/data";
import { Vec3, Vec4 } from "@/src/utils/vector";
import { initWalkthrough, runWalkthrough } from "./walkthrough/Walkthrough";
import { IColorMix } from "./Annotations";
import { Mat4f } from "@/src/utils/matrix";
import { runMouseHitTesting } from "./Interaction";
import { RenderPhase } from "./render/sharedRender";
import { drawBlockInfo } from "./components/BlockInfo";
import { NativeFunctions } from "./NativeBindings";
import { IWasmGptModel, stepWasmModel, syncWasmDataWithJsAndGpu } from "./GptModelWasm";
import { IMovementInfo, manageMovement } from "./components/MovementControls";
import { IBlockRender, initBlockRender } from "./render/blockRender";
import { ILayout } from "../utils/layout";
import { DimStyle } from "./walkthrough/WalkthroughTools";
import { Subscriptions } from "../utils/hooks";

export interface IProgramState {
    native: NativeFunctions | null;
    wasmGptModel: IWasmGptModel | null;
    stepModel: boolean;
    mouse: IMouseState;
    render: IRenderState;
    inWalkthrough: boolean;
    walkthrough: ReturnType<typeof initWalkthrough>;
    camera: ICamera;
    htmlSubs: Subscriptions;
    layout: IGptModelLayout;
    mainExample: IModelExample;
    examples: IModelExample[];
    currExampleId: number;
    shape: IModelShape;
    gptGpuModel: IGpuGptModel | null;
    jsGptModel: IGptModelLink | null;
    movement: IMovementInfo;
    display: IDisplayState;
    pageLayout: ILayout;
    markDirty: () => void;
}

export interface IModelExample {
    name: string;
    shape: IModelShape;
    enabled: boolean;
    layout?: IGptModelLayout;
    blockRender: IBlockRender;
    offset: Vec3;
    modelCardOffset: Vec3;
    camera?: ICameraPos;
}

export interface IMouseState {
    mousePos: Vec3;
}

export interface IDisplayState {
    tokenColors: IColorMix | null;
    tokenIdxColors: IColorMix | null;
    tokenOutputColors: IColorMix | null;
    tokenIdxModelOpacity?: number[];
    topOutputOpacity?: number;
    lines: string[];
    hoverTarget: IHoverTarget | null;
    blkIdxHover: number[] | null;
    dimHover: DimStyle | null;
}

export interface IHoverTarget {
    subCube: IBlkDef;
    mainCube: IBlkDef;
    mainIdx: Vec3;
}

export function initProgramState(canvasEl: HTMLCanvasElement, fontAtlasData: IFontAtlasData): IProgramState {

    let render = initRender(canvasEl, fontAtlasData);
    let walkthrough = initWalkthrough();

    let prevState = SavedState.state;
    let camera: ICamera = {
        angle: prevState?.camera.angle ?? new Vec3(296, 16, 13.5),
        center: prevState?.camera.center ?? new Vec3(-8.4, 0, -481.5),
        transition: {},
        modelMtx: new Mat4f(),
        viewMtx: new Mat4f(),
        lookAtMtx: new Mat4f(),
        camPos: new Vec3(),
        camPosModel: new Vec3(),
    }

    let shape: IModelShape = {
        B: 1,
        T: 11,
        C: 48,
        nHeads: 3,
        A: 48 / 3,
        nBlocks: 3,
        vocabSize: 3,
    };

    let gpt2ShapeSmall: IModelShape = {
        B: 1,
        T: 1024,
        C: 768,
        nHeads: 12,
        A: 768 / 12,
        nBlocks: 12,
        vocabSize: 50257,
    };

    let gpt2ShapeLarge: IModelShape = {
        B: 1,
        T: 1024,
        C: 1600,
        nHeads: 25,
        A: 1600 / 25,
        nBlocks: 48,
        vocabSize: 50257,
    };

    let gpt3Shape: IModelShape = {
        B: 1,
        T: 1024,
        C: 12288,
        nHeads: 96,
        A: 12288 / 96,
        nBlocks: 96,
        vocabSize: 50257,
    };

    let qwen3_4bShape: IModelShape = {
        B: 1,
        T: 1024,
        C: 2560,
        nHeads: 32,
        nKvHeads: 8,
        mlpHidden: 9728,
        A: 2560 / 32,
        nBlocks: 36,
        vocabSize: 151936,
    };

    let qwen25_7bShape: IModelShape = {
        B: 1,
        T: 1024,
        C: 3584,
        nHeads: 28,
        nKvHeads: 4,
        mlpHidden: 18944,
        A: 3584 / 28,
        nBlocks: 28,
        vocabSize: 152064,
    };

    let llama3_8bShape: IModelShape = {
        B: 1,
        T: 1024,
        C: 4096,
        nHeads: 32,
        nKvHeads: 8,
        mlpHidden: 14336,
        A: 4096 / 32,
        nBlocks: 32,
        vocabSize: 128256,
    };

    let qwen25_14bShape: IModelShape = {
        B: 1,
        T: 1024,
        C: 5120,
        nHeads: 40,
        nKvHeads: 8,
        mlpHidden: 13824,
        A: 5120 / 40,
        nBlocks: 48,
        vocabSize: 152064,
    };

    let qwen38_27bShape: IModelShape = {
        B: 1,
        T: 1024,
        C: 5120,
        nHeads: 40,
        nKvHeads: 8,
        mlpHidden: 17408,
        A: 5120 / 40,
        nBlocks: 64,
        vocabSize: 151936,
    };

    function makeCamera(center: Vec3, angle: Vec3): ICameraPos {
        return { center, angle };
    }

    let delta = new Vec3(10000, 0, 0);

    return {
        native: null,
        wasmGptModel: null,
        render: render!,
        inWalkthrough: true,
        walkthrough,
        camera,
        shape: shape,
        layout: genGptModelLayout(shape),
        currExampleId: -1,
        mainExample: {
            name: 'nano-gpt',
            enabled: true,
            shape: shape,
            offset: new Vec3(),
            modelCardOffset: new Vec3(),
            blockRender: null!,
            camera: makeCamera(new Vec3(42.771, 0.000, -569.287), new Vec3(284.959, 26.501, 12.867)),
        },
        examples: [{
            name: 'GPT-2 (small)',
            enabled: true,
            shape: gpt2ShapeSmall,
            offset: delta.mul(-5),
            modelCardOffset: delta.mul(-2.0),
            blockRender: initBlockRender(render?.ctx ?? null),
            camera: makeCamera(new Vec3(-65141.321, 0.000, -69843.439), new Vec3(224.459, 24.501, 1574.240)),
        }, {
            name: 'GPT-2 (XL)',
            enabled: true,
            shape: gpt2ShapeLarge,
            offset: delta.mul(20),
            modelCardOffset: delta.mul(0.5),
            blockRender: initBlockRender(render?.ctx ?? null),
            camera: makeCamera(new Vec3(237902.688, 0.000, -47282.484), new Vec3(311.959, 23.501, 1382.449)),
        }, {
            name: 'GPT-3',
            enabled: false,
            shape: gpt3Shape,
            offset: delta.mul(50.0),
            modelCardOffset: delta.mul(15.0),
            blockRender: initBlockRender(render?.ctx ?? null),
            camera: makeCamera(new Vec3(837678.163, 0.000, -485242.286), new Vec3(238.959, 10.501, 12583.939)),
        }, {
            name: 'Qwen3-4B (GQA)',
            enabled: false,
            shape: qwen3_4bShape,
            offset: delta.mul(290.0),
            modelCardOffset: delta.mul(4.5),
            blockRender: initBlockRender(render?.ctx ?? null),
        }, {
            name: 'Qwen2.5-Coder-7B',
            enabled: false,
            shape: qwen25_7bShape,
            offset: delta.mul(365.0),
            modelCardOffset: delta.mul(6.0),
            blockRender: initBlockRender(render?.ctx ?? null),
        }, {
            name: 'Llama-3.1-8B',
            enabled: false,
            shape: llama3_8bShape,
            offset: delta.mul(445.0),
            modelCardOffset: delta.mul(7.0),
            blockRender: initBlockRender(render?.ctx ?? null),
        }, {
            name: 'Qwen2.5-Coder-14B',
            enabled: false,
            shape: qwen25_14bShape,
            offset: delta.mul(535.0),
            modelCardOffset: delta.mul(14.0),
            blockRender: initBlockRender(render?.ctx ?? null),
        }, {
            name: 'Qwen3.8-27B',
            enabled: false,
            shape: qwen38_27bShape,
            offset: delta.mul(655.0),
            modelCardOffset: delta.mul(22.0),
            blockRender: initBlockRender(render?.ctx ?? null),
        }],
        gptGpuModel: null,
        jsGptModel: null,
        stepModel: false,
        markDirty: () => { },
        htmlSubs: new Subscriptions(),
        mouse: {
            mousePos: new Vec3(),
        },
        movement: {
            action: null,
            actionHover: null,
            target: [0, 0],
            depth: 1,
            cameraLerp: null,
         },
        display: {
            tokenColors: null,
            tokenIdxColors: null,
            tokenOutputColors: null,
            lines: [],
            hoverTarget: null,
            dimHover: null,
            blkIdxHover: null,
        },
        pageLayout: {
            height: 0,
            width: 0,
            isDesktop: true,
            isPhone: true,
        }
    };
}

export function computeExampleCameraFit(example: IModelExample): ICameraPos {
    if (example.camera) {
        return example.camera;
    }
    let layout = example.layout;
    if (!layout || !layout.cubes.length) {
        return {
            center: new Vec3(example.offset.x, 0, -150000),
            angle: new Vec3(238, 15, 3500),
        };
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let c of layout.cubes) {
        if (c.x < minX) minX = c.x;
        if (c.x + c.dx > maxX) maxX = c.x + c.dx;
        if (c.y < minY) minY = c.y;
        if (c.y + c.dy > maxY) maxY = c.y + c.dy;
    }
    let width = maxX - minX;
    let height = maxY - minY;
    // Bias center slightly toward the Transformer columns so zoom-in lands on geometry rather than Token Embed whitespace
    let centerX = example.offset.x + minX + width * 0.66;
    let centerZ = -(minY + maxY) * 0.38;
    let span = Math.max(width * 0.85, height * 1.18);
    let dist = span / (2 * Math.tan(20 * Math.PI / 180));
    return {
        center: new Vec3(centerX, 0, centerZ),
        angle: new Vec3(238.9, 13.5, Math.max(400, dist / 200)),
    };
}

export function focusAllModelsPanorama(state: IProgramState) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let allLayouts = [state.layout, ...state.examples.map(ex => {
        if (!ex.enabled) ex.enabled = true;
        if (!ex.layout) ex.layout = genGptModelLayout(ex.shape, null, ex.offset);
        return ex.layout;
    })];
    let offsets = [new Vec3(), ...state.examples.map(ex => ex.offset)];
    allLayouts.forEach((layout, idx) => {
        let off = offsets[idx];
        for (let c of layout.cubes) {
            let x0 = c.x + off.x, x1 = c.x + c.dx + off.x;
            let y0 = c.y, y1 = c.y + c.dy;
            if (x0 < minX) minX = x0;
            if (x1 > maxX) maxX = x1;
            if (y0 < minY) minY = y0;
            if (y1 > maxY) maxY = y1;
        }
    });
    let width = maxX - minX;
    let height = maxY - minY;
    let dist = Math.max(width * 0.72, height * 1.15) / (2 * Math.tan(20 * Math.PI / 180));
    state.currExampleId = -99;
    state.camera.desiredCamera = {
        center: new Vec3((minX + maxX) * 0.5, 0, -(minY + maxY) * 0.35),
        angle: new Vec3(260, 12, Math.min(95000, dist / 200)),
    };
    state.markDirty();
}

export function focusModelExample(state: IProgramState, egIndex: number) {
    let example = state.examples[egIndex] ?? state.mainExample;
    if (!example) return;
    if (!example.enabled) {
        example.enabled = true;
    }
    if (egIndex >= 0 && !example.layout) {
        example.layout = genGptModelLayout(example.shape, null, example.offset);
    }
    state.currExampleId = egIndex;
    state.camera.desiredCamera = computeExampleCameraFit(example);
    state.markDirty();
}

export function runProgram(view: IRenderView, state: IProgramState) {
    let timer0 = performance.now();

    if (!state.render) {
        return;
    }

    resetRenderBuffers(state.render);
    state.render.sharedRender.activePhase = RenderPhase.Opaque;
    state.display.lines = [];
    state.display.hoverTarget = null;
    state.display.tokenColors = null;
    state.display.tokenIdxColors = null;

    if (state.wasmGptModel && state.jsGptModel) {
        syncWasmDataWithJsAndGpu(state.wasmGptModel, state.jsGptModel);
    }

    if (state.stepModel && state.wasmGptModel && state.jsGptModel) {
        state.stepModel = false;
        stepWasmModel(state.wasmGptModel, state.jsGptModel);
    }

    // generate the base model, incorporating the gpu-side model if available
    state.layout = genGptModelLayout(state.shape, state.jsGptModel);

    // @TODO: handle different models in the same scene.
    // Maybe need to copy a lot of different things like the entire render state per model?
    for (let example of state.examples) {
        if (example.enabled && !example.layout) {
            let layout = genGptModelLayout(example.shape, null, example.offset);
            example.layout = layout;
        }
    }

    genModelViewMatrices(state, state.layout!);

    let queryRes = beginQueryAndGetPrevMs(state.render.queryManager, 'render');
    if (isNotNil(queryRes)) {
        state.render.lastGpuMs = queryRes;
    }

    state.render.renderTiming = false; // state.pageLayout.isDesktop;

    // will modify layout; view; render a few things.
    if (state.inWalkthrough) {
        runWalkthrough(state, view);
    }

    updateCamera(state, view);

    drawBlockInfo(state);
    // these will get modified by the walkthrough (stored where?)
    drawAllArrows(state.render, state.layout);

    drawModelCard(state, state.layout, 'nano-gpt', new Vec3());
    // drawTokens(state.render, state.layout, state.display);

    for (let example of state.examples) {
        if (example.enabled && example.layout) {
            drawModelCard(state, example.layout, example.name, example.offset.add(example.modelCardOffset));
        }
    }

    // manageMovement(state, view);
    runMouseHitTesting(state);
    state.render.sharedRender.activePhase = RenderPhase.Opaque;
    drawBlockLabels(state.render, state.layout);

    let lineNo = 1;
    let tw = state.render.size.x;
    state.render.sharedRender.activePhase = RenderPhase.Overlay2D;
    for (let line of state.display.lines) {
        let opts: IFontOpts = { color: new Vec4(), size: 14 };
        let w = measureText(state.render.modelFontBuf, line, opts);
        drawText(state.render.modelFontBuf, line, tw - w - 4, lineNo * opts.size * 1.3 + 4, opts)
        lineNo++;
    }

    // render everything; i.e. here's where we actually do gl draw calls
    // up until now, we've just been putting data in cpu-side buffers
    renderModel(state);

    endQuery(state.render.queryManager, 'render');
    state.render.gl.flush();

    state.render.lastJsMs = performance.now() - timer0;
}
