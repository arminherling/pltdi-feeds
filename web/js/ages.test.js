import { test } from "node:test";
import assert from "node:assert/strict";
import { updateAges } from "./ages.js";
import { absoluteTime } from "./format.js";

function timeElement(dateTime, textContent) {
    return { dateTime, textContent, title: `${dateTime.slice(0, 10)} ${dateTime.slice(11, 16)} UTC` };
}

test("the ages and the header age count from the time the page is opened", () => {
    const headerAge = timeElement("2026-12-09T14:01:12Z", "just now");
    const entryAge = timeElement("2026-12-09T11:30:00Z", "2 h ago");

    updateAges([headerAge, entryAge], new Date("2026-12-09T14:21:12Z"));

    assert.deepEqual(
        [headerAge.textContent, entryAge.textContent],
        ["20 min ago", "2 h ago"],
    );
    assert.deepEqual([headerAge.title, entryAge.title], [absoluteTime("2026-12-09T14:01:12Z"), absoluteTime("2026-12-09T11:30:00Z")]);
});
