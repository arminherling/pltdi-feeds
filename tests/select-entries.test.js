import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseFeedText } from "../build/parse-feed.js";
import { formatPreview, selectSiteEntries, toPlainText } from "../build/select-entries.js";
import { renderEntry } from "../web/js/entry-markup.js";

const builtAtText = "2026-12-09T14:01:12Z";
const builtAt = new Date(builtAtText);
const feedsDirectory = new URL("fixtures/feeds/", import.meta.url);

async function parseFeedFixture(fileName) {
    return parseFeedText(await readFile(new URL(fileName, feedsDirectory), "utf8"));
}

function rawItem(title, publishedText) {
    return {
        title,
        link: `https://example.com/${encodeURIComponent(title)}`,
        published: new Date(publishedText),
        guid: "",
        descriptionHtml: "",
        contentHtml: "",
    };
}

async function previewsOfPreviewFixture() {
    const items = await parseFeedFixture("previews.rss");
    return Object.fromEntries(items.map((item) => [item.title, formatPreview(toPlainText(item.descriptionHtml))]));
}

async function selectFixtureEntries(fileName) {
    return selectSiteEntries({ feeds: [{ name: fileName }], rawItemsByFeed: [await parseFeedFixture(fileName)], builtAt });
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

test("html tags are removed from a preview and its entities are decoded", async () => {
    const previews = await previewsOfPreviewFixture();

    assert.equal(previews["tags and entities"], "Generics in C++ & Rust: the compiler\u2019s view of templates");
});

test("the contents of script and style are dropped from a preview", async () => {
    const previews = await previewsOfPreviewFixture();

    assert.equal(previews["script"], "Text before the script and text after the script");
    assert.equal(previews["style"], "Text before the style and text after the style");
});

test("a block tag between two words leaves a space", async () => {
    const previews = await previewsOfPreviewFixture();

    assert.equal(previews["paragraph between two words"], "The first paragraph ends here the second paragraph starts here");
});

test("a space before a comma or a period in a preview is removed", () => {
    assert.equal(
        formatPreview("the first line , the second line . A .NET library"),
        "the first line, the second line. A .NET library",
    );
});

test("a preview longer than 320 characters is cut at a space and ends with an ellipsis", () => {
    assert.equal(formatPreview("word ".repeat(100)), `${"word ".repeat(63)}word…`);
});

test("a cut drops at most 20 characters to end at a space", async () => {
    const previews = await previewsOfPreviewFixture();

    assert.equal(previews["no space near the cut"], `${"word ".repeat(59)}${"x".repeat(25)}…`);
});

test("a preview shorter than 20 characters is dropped", async () => {
    const previews = await previewsOfPreviewFixture();

    assert.equal(previews["nineteen characters"], "");
    assert.equal(previews["comments"], "");
    assert.equal(formatPreview("Twenty characters ok"), "Twenty characters ok");
});

test("an RSS item without a description takes its preview from content encoded", async () => {
    const entries = await selectFixtureEntries("content-encoded.rss");

    assert.deepEqual(
        entries.map((entry) => entry.preview),
        [
            "The first post has its text only in content encoded.",
            "The second post also has no description element.",
        ],
    );
});

test("an Atom entry with xhtml content gives a preview", async () => {
    const entries = await selectFixtureEntries("wingolog.atom");

    assert.equal(entries.length, 3);
    assert.match(entries[0].preview, /^Good evening! Long time no type\. I am feeling a lightness/);
    assert.ok(entries.every((entry) => !/[<>]/.test(entry.preview)));
});

test("a long HTML post gives a plain preview of at most 321 characters", async () => {
    const entries = await selectFixtureEntries("llvm-blog.rss");

    assert.equal(entries.length, 3);
    for (const entry of entries) {
        assert.ok(Array.from(entry.preview).length <= 321, `the preview of "${entry.title}" is too long`);
        assert.ok(entry.preview.endsWith("…"), `the preview of "${entry.title}" is not cut`);
        assert.doesNotMatch(entry.preview, /[<>]|&[#a-z0-9]+;/i);
    }
});

test("a title with HTML entities shows the characters", () => {
    const items = parseFeedText(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Titles</title>
    <item>
      <title>Tom &amp;amp; Jerry&amp;#8217;s cartoon</title>
      <link>https://example.com/tom-and-jerry</link>
      <pubDate>Mon, 07 Dec 2026 08:00:00 +0000</pubDate>
    </item>
  </channel>
</rss>
`);

    const [entry] = selectSiteEntries({ feeds: [{ name: "Titles" }], rawItemsByFeed: [items], builtAt });

    assert.equal(entry.title, "Tom & Jerry’s cartoon");
});

test("two items with the same guid in one feed are one entry", async () => {
    const entries = await selectFixtureEntries("guid-repeat.rss");

    assert.deepEqual(entries.map((entry) => entry.title), ["post 18", "post 17 at its new address"]);
});

test("a date after the build time becomes the build time", async () => {
    const entries = await selectFixtureEntries("dates.rss");

    const futureEntry = entries.find((entry) => entry.title === "one day after the build time");
    assert.equal(futureEntry.published, builtAtText);
});
