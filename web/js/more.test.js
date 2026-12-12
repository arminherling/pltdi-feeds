import { test } from "node:test";
import assert from "node:assert/strict";
import { moreAction } from "./more.js";

const builtAtText = "2026-12-09T14:01:12Z";

function numbersFrom(first, last) {
    const numbers = [];
    for (let number = first; number <= last; number += 1) {
        numbers.push(number);
    }
    return numbers;
}

function siteWithEntries(count) {
    const entries = [];
    for (let number = 1; number <= count; number += 1) {
        entries.push({ title: `entry ${number}`, link: `https://example.com/entry-${number}`, published: "2026-12-01T00:00:00Z", preview: "", icon: "" });
    }
    return { builtAt: builtAtText, feedCount: 1, entries };
}

test("the last click adds the rest of the entries and shows the end text", () => {
    const action = moreAction({ loadResult: { ok: true, site: siteWithEntries(85) }, shownCount: 60, pageBuiltAt: builtAtText });

    assert.equal(action.kind, "addEntries");
    assert.deepEqual([...action.entryMarkup.matchAll(/<li value="(\d+)">/g)].map((match) => Number(match[1])), numbersFrom(61, 85));
    assert.equal(action.moreAreaMarkup, `<p class="more-area">End of the list. All 85 entries are shown.</p>`);
});

test("a failed load of entries json gives the action follow the link", () => {
    const action = moreAction({ loadResult: { ok: false }, shownCount: 40, pageBuiltAt: builtAtText });

    assert.deepEqual(action, { kind: "followLink" });
});

test("entries json of another build gives the action follow the link", () => {
    const newerSite = { ...siteWithEntries(85), builtAt: "2026-12-09T14:37:05Z" };

    const action = moreAction({ loadResult: { ok: true, site: newerSite }, shownCount: 40, pageBuiltAt: builtAtText });

    assert.deepEqual(action, { kind: "followLink" });
});
