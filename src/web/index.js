// @ts-check

import { $$ } from "./util/selector.js";
import { downloadBlob } from "./util/download.js";

import { initEditor, initMonaco } from "./apgm_monaco/init.js";
import { setupCopy } from "./copy.js";

import { formatAPGsembly, integration } from "../integration/mod.ts";

initMonaco();

const $examplesButton = $$("#examples", HTMLButtonElement);
const $examples = document.querySelectorAll(".js_example");

const $output = $$("#output", HTMLTextAreaElement);

const $compile = $$("#compile", HTMLButtonElement);

const $run = $$("#run", HTMLButtonElement);

const $copy = $$("#copy", HTMLButtonElement);

const $download = $$("#download", HTMLButtonElement);

const $prefixInput = $$("#prefix_input", HTMLInputElement);

const $watchMode = $$("#watch_mode", HTMLInputElement);

const $disableOptimization = $$("#disable_optimization", HTMLInputElement);

const $apgmInput = $$("#apgm_input", HTMLElement);

const $configButton = $$("#config_button", HTMLButtonElement);

const editor = initEditor($apgmInput);

/**
 * @param {Error & { apgmSpan?: import('../apgm/ast/core.ts').APGMSourceSpan }} e
 */
export function showError(e) {
    try {
        if (!e.apgmSpan) {
            return;
        }

        editor.setMarker({
            message: e.message,
            startLineNumber: e.apgmSpan.start.line,
            startColumn: e.apgmSpan.start.column,
            endLineNumber: e.apgmSpan.end.line,
            endColumn: e.apgmSpan.end.column,
        });

        // ウォッチモードではエラーで移動しない
        if (!$watchMode.checked) {
            editor.revealLine(e.apgmSpan.start.line);
        }
    } catch (_e) {
        // ignore
    }
}

/** @type {string | undefined} */
let lastErrorSpanKey = undefined;

/**
 * @param {Error & { apgmSpan?: import('../apgm/ast/core.ts').APGMSourceSpan }} e
 */
const getErrorSpanKey = (e) => {
    if (!e.apgmSpan) {
        return "";
    }
    const { start, end } = e.apgmSpan;
    return `${start.line}:${start.column}-${end.line}:${end.column}`;
};

const resetError = () => {
    editor.setMarker(undefined);
    lastErrorSpanKey = undefined;
    $output.classList.remove("is-invalid");
    $apgmInput.style.borderColor = "";
    $output.style.borderColor = "";
    $compile.style.backgroundColor = "";
};

const compile = (withReaction = true) => {
    const input = editor.getValue();
    try {
        /**
         * @type {import('../integration/mod.ts').IntegrationOptions}
         */
        const options = {};
        if ($prefixInput.value.trim() !== "") {
            options.prefix = $prefixInput.value.trim();
        }

        options.noOptimize = $disableOptimization.checked;

        /**
         * @type {string}
         */
        const result = formatAPGsembly(integration(input, options).join("\n"));
        if (
            !withReaction &&
            !$output.classList.contains("is-invalid") &&
            $output.value === result
        ) {
            return;
        }
        resetError();
        $output.value = result;
        $download.disabled = false;
        $copy.disabled = false;
        if (withReaction) {
            $compile.style.backgroundColor = "var(--bs-success)";
        }
        $output.style.borderColor = "var(--bs-success)";
        setTimeout(() => {
            $output.style.borderColor = "";
            if (withReaction) {
                $compile.style.backgroundColor = "";
            }
        }, 500);
    } catch (err) {
        const e = err instanceof Error ? err : new Error("unknown error");
        const spanKey = getErrorSpanKey(e);
        if (
            !withReaction &&
            $output.classList.contains("is-invalid") &&
            $output.value === e.message
        ) {
            if (lastErrorSpanKey !== spanKey) {
                editor.setMarker(undefined);
                showError(e);
                lastErrorSpanKey = spanKey;
            }
            return;
        }
        resetError();
        $output.value = e.message;
        $output.classList.add("is-invalid");
        $download.disabled = true;
        $copy.disabled = true;
        if (withReaction) {
            $apgmInput.style.borderColor = "var(--bs-danger)";
            $apgmInput.style.borderWidth = "2px";
        }
        showError(e);
        lastErrorSpanKey = spanKey;
    }
};

$compile.addEventListener("click", () => {
    compile();
});

$run.addEventListener("click", () => {
    compile();
    if (!$copy.disabled) {
        const url = new URL(
            "https://rei1024.github.io/apgsembly-emulator/",
        );
        localStorage.setItem("initial_code", $output.value);
        open(url, undefined, "noreferrer=yes,noopener=yes");
    }
});

setupCopy($copy, () => $output.value.trim());

$download.addEventListener("click", () => {
    downloadBlob(new Blob([$output.value]), "output.apg");
});

const DATA_DIR = (import.meta.env.BASE_URL ?? "./") + "data/";

$examples.forEach((example) => {
    if (!(example instanceof HTMLElement)) {
        throw Error("example is not HTMLElement");
    }
    example.addEventListener("click", () => {
        fetch(DATA_DIR + example.dataset["src"])
            .then((x) => x.text())
            .then((str) => {
                editor.setValue(str);
                editor.scrollToTop();
                setTimeout(() => {
                    compile();
                }, 0);
            });
    });
});

const watchMode = "apgm_watch_mode";

/** @type {number | undefined} */
let id = undefined;

function updateWatchMode() {
    if ($watchMode.checked) {
        id = setInterval(() => {
            compile(false);
        }, 500);
        $compile.disabled = true;
        localStorage.setItem(watchMode, "on");
    } else {
        clearInterval(id);
        $compile.disabled = false;
        localStorage.removeItem(watchMode);
    }
}

$watchMode.addEventListener("change", () => {
    updateWatchMode();
});

$compile.disabled = false;
$run.disabled = false;
$examplesButton.disabled = false;
$configButton.disabled = false;
$copy.disabled = false;
$download.disabled = false;

try {
    if (localStorage.getItem(watchMode) === "on") {
        $watchMode.checked = true;
        updateWatchMode();
    }
} catch (error) {
    console.error(error);
}
