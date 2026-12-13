import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite } from "../build/build-site.js";
import { startLocalHttpServer } from "./support/local-http-server.js";

const builtAtText = "2026-12-09T14:01:12Z";
const builtAt = new Date(builtAtText);
const caracalFixture = new URL("fixtures/feeds/caracal-blog.rss", import.meta.url);
const rustFixture = new URL("fixtures/feeds/rust-blog.atom", import.meta.url);
const datesFixture = new URL("fixtures/feeds/dates.rss", import.meta.url);
const emptyFixture = new URL("fixtures/feeds/empty.rss", import.meta.url);
const previousStateFixture = new URL("fixtures/previous/state.json", import.meta.url);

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
        const feedBody = feedBodies[request.url];
        if (feedBody === undefined) {
            response.writeHead(500);
            response.end();
            return;
        }
        response.writeHead(200, { "Content-Type": "application/xml" });
        response.end(feedBody);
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

test("a build where every feed fails stops and writes no site", async () => {
    const server = await startFeedServer();
    const workDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    const feedUrls = [`${server.url}/first.rss`, `${server.url}/second.rss`];
    try {
        const feedListPath = join(workDirectory, "feeds.json");
        const outputDirectory = join(workDirectory, "site");
        await writeFile(feedListPath, JSON.stringify(feedUrls.map((url, index) => ({ name: `Feed ${index + 1}`, url }))), "utf8");

        await assert.rejects(
            buildSite({ feedListPath, builtAt, outputDirectory, fetchIcon: fetchNoIcon }),
            (error) => {
                for (const feedUrl of feedUrls) {
                    assert.ok(error.message.includes(`${feedUrl}: HTTP 500`), `the message "${error.message}" has no line for ${feedUrl}`);
                }
                return true;
            },
        );
        assert.deepEqual(await readdir(workDirectory), ["feeds.json"]);
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
        await server.close();
    }
});

function answerWith(status, body, headers = {}) {
    return (request, response) => {
        response.writeHead(status, headers);
        response.end(body);
    };
}

function answerNever() {
}

async function previousStateText(serverUrl) {
    const text = await readFile(previousStateFixture, "utf8");
    return text.replaceAll("http://feed-server", serverUrl);
}

async function buildAfterPreviousBuild({ routes = {}, stateText, feedTimeoutMilliseconds = 10_000, buildTimes = [builtAt] } = {}) {
    const routeByPath = {};
    const server = await startLocalHttpServer((request, response) => {
        const route = routeByPath[request.url];
        if (route === undefined) {
            answerWith(404, "")(request, response);
            return;
        }
        route(request, response);
    });
    const workDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        const xml = { "Content-Type": "application/xml" };
        routeByPath["/caracal.rss"] = answerWith(200, await readFile(caracalFixture), xml);
        routeByPath["/rust.atom"] = answerWith(200, await readFile(rustFixture), xml);
        routeByPath["/dates.rss"] = answerWith(200, await readFile(datesFixture), xml);
        Object.assign(routeByPath, routes);

        const statePath = join(workDirectory, "state", "state.json");
        if (stateText === undefined) {
            stateText = await previousStateText(server.url);
        }
        if (stateText !== null) {
            await mkdir(join(workDirectory, "state"));
            await writeFile(statePath, stateText, "utf8");
        }
        const feeds = [
            { name: "Caracal Blog", url: `${server.url}/caracal.rss` },
            { name: "Rust blog", url: `${server.url}/rust.atom` },
            { name: "Dates", url: `${server.url}/dates.rss` },
        ];
        const feedListPath = join(workDirectory, "feeds.json");
        const outputDirectory = join(workDirectory, "site");
        await writeFile(feedListPath, JSON.stringify(feeds), "utf8");
        const stateTexts = [];
        for (const buildTime of buildTimes) {
            await buildSite({ feedListPath, builtAt: buildTime, outputDirectory, fetchIcon: fetchNoIcon, statePath, feedTimeoutMilliseconds });
            stateTexts.push(await readFile(statePath, "utf8"));
        }
        return {
            feedUrls: feeds.map((feed) => feed.url),
            site: JSON.parse(await readFile(join(outputDirectory, "entries.json"), "utf8")),
            sourcesPage: await readFile(join(outputDirectory, "sources.html"), "utf8"),
            state: JSON.parse(stateTexts.at(-1)),
            stateTexts,
        };
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
        await server.close();
    }
}

function entriesOfSource(site, source) {
    return site.entries.filter((entry) => entry.source === source).map((entry) => [entry.title, entry.icon]);
}

const previousCaracalEntries = [["previous Caracal entry one", ""], ["previous Caracal entry two", ""]];

test("a feed that answers HTTP 500 keeps its entries from the previous build", async () => {
    const { feedUrls, site } = await buildAfterPreviousBuild({ routes: { "/caracal.rss": answerWith(500, "") } });

    assert.deepEqual(entriesOfSource(site, "Caracal Blog"), previousCaracalEntries);
    assert.deepEqual(site.failures, [{ name: "Caracal Blog", url: feedUrls[0], reason: "HTTP 500" }]);
});

test("a feed that does not answer in time keeps its entries from the previous build", async () => {
    const { site } = await buildAfterPreviousBuild({ routes: { "/caracal.rss": answerNever }, feedTimeoutMilliseconds: 200 });

    assert.deepEqual(entriesOfSource(site, "Caracal Blog"), previousCaracalEntries);
    assert.deepEqual(site.failures.map((failure) => failure.reason), ["timeout after 0.2 s"]);
});

test("a feed without items keeps its entries from the previous build", async () => {
    const { site } = await buildAfterPreviousBuild({ routes: { "/caracal.rss": answerWith(200, await readFile(emptyFixture)) } });

    assert.deepEqual(entriesOfSource(site, "Caracal Blog"), previousCaracalEntries);
    assert.deepEqual(site.failures.map((failure) => failure.reason), ["no items"]);
});

test("an answer 304 to the ETag and the Last-Modified of the previous build keeps the entries of that feed", async () => {
    const caracalBody = await readFile(caracalFixture);
    function answerNotModifiedToPreviousValues(request, response) {
        const previousValues = [request.headers["if-none-match"], request.headers["if-modified-since"]];
        if (previousValues[0] === "\"caracal-1\"" && previousValues[1] === "Wed, 09 Dec 2026 13:00:00 GMT") {
            answerWith(304, "")(request, response);
            return;
        }
        answerWith(200, caracalBody)(request, response);
    }

    const { site } = await buildAfterPreviousBuild({ routes: { "/caracal.rss": answerNotModifiedToPreviousValues } });

    assert.deepEqual(entriesOfSource(site, "Caracal Blog"), previousCaracalEntries);
    assert.deepEqual(site.failures, []);
});

test("the state keeps the ETag, the Last-Modified, the site link and the entries of each feed", async () => {
    const { feedUrls, state } = await buildAfterPreviousBuild({
        routes: {
            "/caracal.rss": answerWith(200, await readFile(caracalFixture), { ETag: "\"caracal-2\"", "Last-Modified": "Sat, 12 Dec 2026 09:00:00 GMT" }),
            "/rust.atom": answerWith(503, ""),
            "/dates.rss": answerWith(500, ""),
        },
    });
    const [caracalState, rustState] = feedUrls.map((feedUrl) => state.feeds[feedUrl]);

    for (const feedUrl of feedUrls) {
        assert.deepEqual(Object.keys(state.feeds[feedUrl]), ["etag", "lastModified", "siteUrl", "failingSince", "firstSeen", "entries"]);
    }
    assert.deepEqual(
        [caracalState.etag, caracalState.lastModified, caracalState.siteUrl],
        ["\"caracal-2\"", "Sat, 12 Dec 2026 09:00:00 GMT", "https://caracal-lang.org/blog/"],
    );
    assert.deepEqual(caracalState.entries.map((entry) => entry.title).slice(0, 2), ["Devlog #5 Three-ish years of Caracal", "Devlog #4 Error reports and the IR layer"]);
    assert.deepEqual(Object.keys(caracalState.entries[0]), ["key", "title", "link", "published", "preview"]);
    assert.deepEqual(
        [rustState.etag, rustState.lastModified, rustState.siteUrl, rustState.entries.map((entry) => entry.title)],
        ["\"rust-1\"", "Wed, 09 Dec 2026 12:00:00 GMT", "https://blog.rust-lang.org/", ["previous Rust entry"]],
    );
});

test("a feed that fails again keeps the time of its first failure", async () => {
    const { feedUrls, state, sourcesPage } = await buildAfterPreviousBuild({
        routes: {
            "/rust.atom": answerWith(503, ""),
            "/dates.rss": answerWith(500, ""),
        },
    });

    assert.deepEqual(feedUrls.map((feedUrl) => state.feeds[feedUrl].failingSince), [null, "2026-12-09T13:31:12Z", builtAtText]);
    const sourcesText = sourcesPage.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    assert.match(sourcesText, /Rust blog 1 entry \S+\/rust\.atom failing since 2026-12-09 13:31 UTC ?: HTTP 503/);
    assert.match(sourcesText, /Dates 1 entry \S+\/dates\.rss failing since 2026-12-09 14:01 UTC ?: HTTP 500/);
});

test("a second build with the same feeds writes the same state", async () => {
    const thirtyMinutesLater = new Date(builtAt.getTime() + 30 * 60 * 1000);

    const { stateTexts } = await buildAfterPreviousBuild({ buildTimes: [builtAt, thirtyMinutesLater] });

    assert.equal(stateTexts[1], stateTexts[0]);
});

test("a first build without previous state starts empty", async () => {
    const conditionalHeaders = [];
    const caracalBody = await readFile(caracalFixture);
    function answerAndKeepConditionalHeaders(request, response) {
        conditionalHeaders.push(request.headers["if-none-match"], request.headers["if-modified-since"]);
        answerWith(200, caracalBody)(request, response);
    }

    const { site } = await buildAfterPreviousBuild({ routes: { "/caracal.rss": answerAndKeepConditionalHeaders }, stateText: null });

    assert.deepEqual(conditionalHeaders, [undefined, undefined]);
    assert.deepEqual(site.failures, []);
    assert.equal(site.entries.filter((entry) => entry.title.startsWith("previous")).length, 0);
    assert.equal(entriesOfSource(site, "Caracal Blog").length, 5);
});

test("an entry without a feed date keeps the time it was first seen", async () => {
    const { feedUrls, site, state } = await buildAfterPreviousBuild();

    const publishedByTitle = Object.fromEntries(site.entries.filter((entry) => entry.source === "Dates").map((entry) => [entry.title, entry.published]));
    assert.equal(publishedByTitle["no date"], "2026-12-08T00:00:00Z");
    assert.equal(publishedByTitle["not a date"], builtAtText);
    assert.deepEqual(state.feeds[feedUrls[2]].firstSeen, {
        "example.com/future": builtAtText,
        "example.com/no-date": "2026-12-08T00:00:00Z",
        "example.com/not-a-date": builtAtText,
    });
});

test("a previous state that is not valid json stops the build", async () => {
    await assert.rejects(
        buildAfterPreviousBuild({ stateText: "{ not json" }),
        (error) => {
            assert.match(error.message, /the previous state is not valid: .*state\.json/);
            return true;
        },
    );
});
