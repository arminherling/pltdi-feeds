import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseFeedText } from "../build/parse-feed.js";

const feedsDirectory = new URL("fixtures/feeds/", import.meta.url);

async function readFeedFixture(fileName) {
    return await readFile(new URL(fileName, feedsDirectory), "utf8");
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
