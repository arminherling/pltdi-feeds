import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite } from "../build/build-site.js";
import { startLocalHttpServer } from "./support/local-http-server.js";

const builtAt = new Date("2026-12-09T14:01:12Z");
const caracalFixture = new URL("fixtures/feeds/caracal-blog.rss", import.meta.url);

async function buildWithFeedList(feeds) {
    const workDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        const feedListPath = join(workDirectory, "feeds.json");
        const outputDirectory = join(workDirectory, "site");
        await writeFile(feedListPath, JSON.stringify(feeds), "utf8");
        await buildSite({ feedListPath, builtAt, outputDirectory });
        return await readFile(join(outputDirectory, "index.html"), "utf8");
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
}

test("the front page lists the titles of the first feed in feeds json", async () => {
    const feedBody = await readFile(caracalFixture);
    const server = await startLocalHttpServer((request, response) => {
        response.writeHead(200, { "Content-Type": "application/rss+xml" });
        response.end(feedBody);
    });
    try {
        const page = await buildWithFeedList([{ name: "Caracal Blog", url: `${server.url}/feed.rss` }]);

        const titles = [...page.matchAll(/<li\b[^>]*>\s*<a\s[^>]*>([^<]*)<\/a>/g)].map((match) => match[1]);
        assert.equal(titles.length, 5);
        assert.equal(titles[0], "Devlog #5 Three-ish years of Caracal");
    } finally {
        await server.close();
    }
});

test("a feed that returns HTTP 500 stops the build with the feed url in the message", async () => {
    const server = await startLocalHttpServer((request, response) => {
        response.writeHead(500);
        response.end();
    });
    const feedUrl = `${server.url}/feed.rss`;
    try {
        await assert.rejects(
            buildWithFeedList([{ name: "A failing feed", url: feedUrl }]),
            (error) => {
                assert.ok(error.message.includes(feedUrl), `the message "${error.message}" has no feed url`);
                assert.ok(error.message.includes("HTTP 500"), `the message "${error.message}" has no status`);
                return true;
            },
        );
    } finally {
        await server.close();
    }
});
