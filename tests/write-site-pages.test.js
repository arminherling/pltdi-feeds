import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeSitePages } from "../build/write-site-pages.js";

const builtAtText = "2026-12-09T14:01:12Z";
const builtAt = new Date(builtAtText);

async function writeAndReadIndexPage(entries) {
    const outputDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        await writeSitePages({ entries, builtAt, outputDirectory });
        return await readFile(join(outputDirectory, "index.html"), "utf8");
    } finally {
        await rm(outputDirectory, { recursive: true, force: true });
    }
}

test("an index page without entries shows no entries yet and the build time", async () => {
    const page = await writeAndReadIndexPage([]);

    assert.match(page, /<title>PLTDI Feeds<\/title>/);
    assert.match(page, /No entries yet\./);

    const buildTime = page.match(/<time\s[^>]*datetime="([^"]*)"[^>]*>([^<]*)<\/time>/);
    assert.ok(buildTime !== null, "the index page has no time element");
    assert.equal(buildTime[1], builtAtText);
    assert.equal(buildTime[2], "2026-12-09 14:01 UTC");
});

test("a title with angle brackets is HTML encoded in the page", async () => {
    const page = await writeAndReadIndexPage([
        { title: "Generic <T> & Box<U>", link: "https://example.com/generics" },
    ]);

    assert.match(page, />Generic &lt;T&gt; &amp; Box&lt;U&gt;</);
    assert.doesNotMatch(page, /<T>/);
});

test("a link with a quote is HTML encoded in the page", async () => {
    const page = await writeAndReadIndexPage([
        { title: "A quote in the link", link: "https://example.com/\"onmouseover=\"alert(1)" },
    ]);

    assert.match(page, /href="https:\/\/example\.com\/&quot;onmouseover=&quot;alert\(1\)"/);
    assert.doesNotMatch(page, /"onmouseover="/);
});
