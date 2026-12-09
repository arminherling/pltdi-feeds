import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseFeedText } from "../build/parse-feed.js";
import { selectSiteEntries } from "../build/select-entries.js";
import { renderEntry } from "../web/js/entry-markup.js";

const builtAtText = "2026-12-09T14:01:12Z";
const builtAt = new Date(builtAtText);
const feedsDirectory = new URL("fixtures/feeds/", import.meta.url);

async function parseFeedFixture(fileName) {
    return parseFeedText(await readFile(new URL(fileName, feedsDirectory), "utf8"));
}

function rawItem(title, publishedText) {
    return { title, link: `https://example.com/${encodeURIComponent(title)}`, published: new Date(publishedText) };
}

test("entries from several feeds are sorted newest first", () => {
    const feeds = [{ name: "Feed A" }, { name: "Feed B" }];
    const rawItemsByFeed = [
        [rawItem("a1", "2026-12-01T10:00:00Z"), rawItem("a2", "2026-11-20T10:00:00Z")],
        [rawItem("b1", "2026-12-05T10:00:00Z"), rawItem("b2", "2026-11-25T10:00:00Z")],
    ];

    const entries = selectSiteEntries({ feeds, rawItemsByFeed, builtAt });

    assert.deepEqual(
        entries.map((entry) => [entry.title, entry.source, entry.published]),
        [
            ["b1", "Feed B", "2026-12-05T10:00:00Z"],
            ["a1", "Feed A", "2026-12-01T10:00:00Z"],
            ["b2", "Feed B", "2026-11-25T10:00:00Z"],
            ["a2", "Feed A", "2026-11-20T10:00:00Z"],
        ],
    );
});

test("a feed with more than five entries keeps its five newest", () => {
    const feeds = [{ name: "Feed A" }];
    const rawItemsByFeed = [[
        rawItem("third", "2026-12-03T10:00:00Z"),
        rawItem("seventh", "2026-11-01T10:00:00Z"),
        rawItem("first", "2026-12-05T10:00:00Z"),
        rawItem("sixth", "2026-11-10T10:00:00Z"),
        rawItem("second", "2026-12-04T10:00:00Z"),
        rawItem("fifth", "2026-11-20T10:00:00Z"),
        rawItem("fourth", "2026-12-01T10:00:00Z"),
    ]];

    const entries = selectSiteEntries({ feeds, rawItemsByFeed, builtAt });

    assert.deepEqual(entries.map((entry) => entry.title), ["first", "second", "third", "fourth", "fifth"]);
});

test("an item without a readable date gets the build time", async () => {
    const feeds = [{ name: "Date forms" }];
    const rawItemsByFeed = [await parseFeedFixture("dates.rss")];

    const entries = selectSiteEntries({ feeds, rawItemsByFeed, builtAt });

    const publishedByTitle = Object.fromEntries(entries.map((entry) => [entry.title, entry.published]));
    assert.equal(publishedByTitle["no date"], builtAtText);
    assert.equal(publishedByTitle["not a date"], builtAtText);
});

test("the age of an entry is a time element with the date in UTC", () => {
    const feeds = [{ name: "Feed A" }];
    const rawItemsByFeed = [[rawItem("zone -0600", "Mon, 07 Dec 2026 12:40:33 -0600")]];

    const [entry] = selectSiteEntries({ feeds, rawItemsByFeed, builtAt });
    const markup = renderEntry(entry, 1, builtAt);

    assert.match(markup, /<time\b[^>]*\bdatetime="2026-12-07T18:40:33Z"[^>]*>1 d ago<\/time>/);
});
