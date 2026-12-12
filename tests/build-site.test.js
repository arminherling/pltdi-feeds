import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite } from "../build/build-site.js";
import { startLocalHttpServer } from "./support/local-http-server.js";

const builtAt = new Date("2026-12-09T14:01:12Z");
const caracalFixture = new URL("fixtures/feeds/caracal-blog.rss", import.meta.url);
const rustFixture = new URL("fixtures/feeds/rust-blog.atom", import.meta.url);

async function fetchNoIcon(homeUrl) {
    return { homeUrl, status: "none" };
}

async function buildWithFeedList(feeds, fetchIcon = fetchNoIcon) {
    const workDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        const feedListPath = join(workDirectory, "feeds.json");
        const outputDirectory = join(workDirectory, "site");
        await writeFile(feedListPath, JSON.stringify(feeds), "utf8");
        await buildSite({ feedListPath, builtAt, outputDirectory, fetchIcon });
        let iconFiles = [];
        try {
            iconFiles = await readdir(join(outputDirectory, "icons"));
        } catch {
            // the build created no icons folder
        }
        return { page: await readFile(join(outputDirectory, "index.html"), "utf8"), iconFiles };
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
}

async function startFeedServer() {
    const feedBodies = {
        "/caracal.rss": await readFile(caracalFixture),
        "/rust.atom": await readFile(rustFixture),
    };
    return await startLocalHttpServer((request, response) => {
        response.writeHead(200, { "Content-Type": "application/xml" });
        response.end(feedBodies[request.url]);
    });
}

test("the front page lists the titles of all feeds in feeds json newest first", async () => {
    const server = await startFeedServer();
    try {
        const { page } = await buildWithFeedList([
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

test("the front page shows the icon of each site that has one", async () => {
    const server = await startFeedServer();
    const requestedHomeUrls = [];
    async function fetchRustIcon(homeUrl) {
        requestedHomeUrls.push(homeUrl);
        if (homeUrl === "https://blog.rust-lang.org/") {
            return { homeUrl, status: "ok", bytes: Buffer.from("<svg/>"), extension: "svg" };
        }
        return { homeUrl, status: "none" };
    }
    try {
        const { page, iconFiles } = await buildWithFeedList([
            { name: "Caracal Blog", url: `${server.url}/caracal.rss` },
            { name: "Rust blog", url: `${server.url}/rust.atom` },
        ], fetchRustIcon);

        assert.deepEqual(requestedHomeUrls.sort(), ["https://blog.rust-lang.org/", "https://caracal-lang.org/"]);
        assert.deepEqual(iconFiles, ["blog.rust-lang.org.svg"]);
        assert.equal([...page.matchAll(/<img class="entry-icon" src="icons\/blog\.rust-lang\.org\.svg"/g)].length, 4);
        assert.equal([...page.matchAll(/<span class="entry-icon"><\/span>/g)].length, 5);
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
