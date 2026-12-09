import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite } from "../build/build-site.js";
import { startLocalHttpServer } from "./support/local-http-server.js";

const builtAt = new Date("2026-12-09T14:01:12Z");
const caracalFixture = new URL("fixtures/feeds/caracal-blog.rss", import.meta.url);
const rustFixture = new URL("fixtures/feeds/rust-blog.atom", import.meta.url);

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

test("the front page lists the titles of all feeds in feeds json newest first", async () => {
    const feedBodies = {
        "/caracal.rss": await readFile(caracalFixture),
        "/rust.atom": await readFile(rustFixture),
    };
    const server = await startLocalHttpServer((request, response) => {
        response.writeHead(200, { "Content-Type": "application/xml" });
        response.end(feedBodies[request.url]);
    });
    try {
        const page = await buildWithFeedList([
            { name: "Caracal Blog", url: `${server.url}/caracal.rss` },
            { name: "Rust blog", url: `${server.url}/rust.atom` },
        ]);

        const titles = [...page.matchAll(/<li\b[^>]*>.*?<a\s[^>]*>([^<]*)<\/a>/g)].map((match) => match[1]);
        assert.equal(titles.length, 9);
        assert.equal(titles[0], "Announcing Rust 1.100.1");
        assert.equal(titles[4], "Devlog #5 Three-ish years of Caracal");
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
