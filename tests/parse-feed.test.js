import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { parseFeedBody, parseFeedText } from "../build/parse-feed.js";

const feedsDirectory = new URL("fixtures/feeds/", import.meta.url);

async function readFeedFixture(fileName) {
    return await readFile(new URL(fileName, feedsDirectory), "utf8");
}

async function readFeedFixtureBytes(fileName) {
    return await readFile(new URL(fileName, feedsDirectory));
}

function publishedByTitle(items) {
    const published = {};
    for (const item of items) {
        let dateText = "none";
        if (item.published !== null) {
            dateText = item.published.toISOString();
        }
        published[item.title] = dateText;
    }
    return published;
}

test("an RSS 2.0 file gives one entry per item with its title and link", async () => {
    const items = parseFeedText(await readFeedFixture("caracal-blog.rss"));

    assert.deepEqual(
        items.map((item) => [item.title, item.link]),
        [
            ["Devlog #5 Three-ish years of Caracal", "https://caracal-lang.org/blog/devlog-5-three-ish-years-of-caracal/"],
            ["Devlog #4 Error reports and the IR layer", "https://caracal-lang.org/blog/devlog-4-error-reports-and-the-ir-layer/"],
            ["Devlog #3 Types", "https://caracal-lang.org/blog/devlog-3-types/"],
            ["Devlog #2 Side quest", "https://caracal-lang.org/blog/devlog-2-side-quest/"],
            ["Devlog #1 Hello World", "https://caracal-lang.org/blog/devlog-1-hello-world/"],
        ],
    );
});

test("an item without a link gives no entry", () => {
    const items = parseFeedText(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Two items</title>
    <item>
      <title>An item without a link</title>
      <guid isPermaLink="false">item-1</guid>
    </item>
    <item>
      <title>An item with a link</title>
      <link>https://example.com/item-2</link>
    </item>
  </channel>
</rss>
`);

    assert.deepEqual(
        items.map((item) => item.title),
        ["An item with a link"],
    );
});

test("an item with a javascript link gives no entry", () => {
    const items = parseFeedText(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Three items</title>
    <item>
      <title>A javascript link</title>
      <link>javascript:alert(1)</link>
    </item>
    <item>
      <title>A javascript link in capitals after a space</title>
      <link> JavaScript:alert(2)</link>
    </item>
    <item>
      <title>An https link</title>
      <link>https://example.com/item-3</link>
    </item>
  </channel>
</rss>
`);

    assert.deepEqual(
        items.map((item) => item.title),
        ["An https link"],
    );
});

test("an Atom file gives one entry per entry element with its title link and date", async () => {
    const items = parseFeedText(await readFeedFixture("rust-blog.atom"));

    assert.deepEqual(
        items.map((item) => [item.title, item.link, item.published.toISOString()]),
        [
            ["Announcing Rust 1.100.1", "https://blog.rust-lang.org/2026/11/27/Rust-1.100.1/", "2026-11-27T00:00:00.000Z"],
            ["Enabling the parallel frontend on nightly", "https://blog.rust-lang.org/2026/11/16/enabling-parallel-frontend-on-nightly/", "2026-11-16T00:00:00.000Z"],
            ["Announcing Rust 1.100.0", "https://blog.rust-lang.org/2026/11/12/Rust-1.100.0/", "2026-11-12T00:00:00.000Z"],
            ["Google Summer of Code 2026 results", "https://blog.rust-lang.org/2026/11/11/gsoc-2026-results/", "2026-11-11T00:00:00.000Z"],
        ],
    );
});

test("an Atom entry with an enclosure link before its alternate link uses the alternate link", () => {
    const items = parseFeedText(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Links</title>
  <entry>
    <title>An episode</title>
    <link rel="enclosure" href="https://example.com/episode.mp3"/>
    <link rel="alternate" href="https://example.com/episode"/>
    <updated>2026-12-01T00:00:00Z</updated>
  </entry>
</feed>
`);

    assert.deepEqual(
        items.map((item) => item.link),
        ["https://example.com/episode"],
    );
});

test("RSS 2.0 dates with a numeric zone, GMT, UT or a one-digit day are read as UTC", async () => {
    const published = publishedByTitle(parseFeedText(await readFeedFixture("dates.rss")));

    assert.equal(published["zone +0000"], "2026-12-07T12:40:33.000Z");
    assert.equal(published["zone -0600"], "2026-12-07T18:40:33.000Z");
    assert.equal(published["zone GMT"], "2025-07-13T07:00:00.000Z");
    assert.equal(published["zone UT"], "2025-07-14T08:30:00.000Z");
    assert.equal(published["one-digit day and no seconds"], "2026-12-07T12:40:00.000Z");
});

test("an Atom entry with only an updated date uses that date", async () => {
    const published = publishedByTitle(parseFeedBody(await readFeedFixtureBytes("swift.atom.gz")).items);

    assert.equal(published["What's new in Swift: November 2026 Edition"], "2026-11-11T09:00:00.000Z");
    assert.equal(published["Swift 6.4 Released"], "2026-09-15T07:30:00.000Z");
});

test("a gzip body is decompressed before the parser reads it", async () => {
    const compressedBody = await readFeedFixtureBytes("swift.atom.gz");
    assert.equal(compressedBody.subarray(0, 2).toString("hex"), "1f8b");

    const { items } = parseFeedBody(compressedBody);

    assert.deepEqual(items, parseFeedText(gunzipSync(compressedBody).toString("utf8")));
    assert.deepEqual(
        items.map((item) => item.title),
        [
            "What's new in Swift: November 2026 Edition",
            "GSoC 2026 Showcase",
            "What's new in Swift: September 2026 Edition",
            "Swift 6.4 Released",
        ],
    );
});

test("a file that is not XML is the error not a valid feed", async () => {
    const text = await readFeedFixture("not-a-feed.html");

    assert.throws(() => parseFeedText(text), /not a valid feed/);
});

test("the site link of a feed is the channel link or the alternate link of the feed", async () => {
    const rssFeed = parseFeedBody(await readFeedFixtureBytes("caracal-blog.rss"));
    const atomFeed = parseFeedBody(await readFeedFixtureBytes("rust-blog.atom"));
    const atomFeedWithOnlySelfLink = parseFeedBody(Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom"><link rel="self" href="https://example.com/feed.xml"/></feed>`));

    assert.deepEqual(
        [rssFeed.siteLink, atomFeed.siteLink, atomFeedWithOnlySelfLink.siteLink],
        ["https://caracal-lang.org/blog/", "https://blog.rust-lang.org/", null],
    );
});
