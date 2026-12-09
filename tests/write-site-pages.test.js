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
