import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fetchFeed, fetchSiteIcon } from "./fetch-feeds.js";
import { parseFeedBody } from "./parse-feed.js";
import { readFeedList } from "./read-feed-list.js";
import { firstSeenOfUndatedItems, selectSiteEntries } from "./select-entries.js";
import { readStateFile, writeStateFile } from "./state-file.js";
import { siteHomeUrl } from "./web-url.js";
import { copyWebFiles, writeSiteIcons, writeSitePages } from "./write-site-pages.js";
import { utcDatetimeText } from "../web/js/format.js";

const repositoryFeedListPath = fileURLToPath(new URL("../feeds.json", import.meta.url));
const repositoryWebDirectory = fileURLToPath(new URL("../web", import.meta.url));

function failureListText(failures, feedCount) {
    const lines = failures.map((failure) => `${failure.url}: ${failure.reason}`);
    return `${failures.length} of ${feedCount} feeds failed:\n${lines.join("\n")}`;
}

function feedResultOf(response) {
    if (response.status !== "ok") {
        return { ...response, items: [] };
    }
    let parsedFeed = undefined;
    try {
        parsedFeed = parseFeedBody(response.body);
    } catch (error) {
        return { feed: response.feed, status: "failed", reason: error.message, items: [] };
    }
    if (parsedFeed.items.length === 0) {
        return { feed: response.feed, status: "failed", reason: "no items", items: [] };
    }
    const { feed, etag, lastModified } = response;
    return { feed, status: "ok", etag, lastModified, siteUrl: parsedFeed.siteLink, items: parsedFeed.items };
}

function failuresOf(feedResults) {
    const failedResults = feedResults.filter((feedResult) => feedResult.status === "failed");
    return failedResults.map((feedResult) => ({ name: feedResult.feed.name, url: feedResult.feed.url, reason: feedResult.reason }));
}

async function readAllFeeds({ feeds, feedStates, feedTimeoutMilliseconds }) {
    const responses = await Promise.all(feeds.map((feed) => fetchFeed(feed, { feedState: feedStates[feed.url], timeoutMilliseconds: feedTimeoutMilliseconds })));
    const feedResults = responses.map(feedResultOf);
    const failures = failuresOf(feedResults);
    if (failures.length === feeds.length) {
        throw new Error(failureListText(failures, feeds.length));
    }
    let downloadedByteCount = 0;
    for (const response of responses) {
        if (response.status === "ok") {
            downloadedByteCount += response.body.length;
        }
    }
    return { feedResults, downloadedByteCount };
}

function stateEntryOf(entry) {
    return { key: entry.key, title: entry.title, link: entry.link, published: entry.published, preview: entry.preview };
}

function newestFeedEntries({ feed, items, firstSeen, builtAt }) {
    return selectSiteEntries({ feeds: [feed], rawItemsByFeed: [items], firstSeenByFeed: [firstSeen], builtAt }).map(stateEntryOf);
}

function nextFeedState({ feedResult, previousFeedState, builtAt, firstSeen, entries }) {
    if (feedResult.status === "ok") {
        return { etag: feedResult.etag, lastModified: feedResult.lastModified, siteUrl: feedResult.siteUrl, failingSince: null, firstSeen, entries };
    }
    const previous = { etag: null, lastModified: null, siteUrl: null, failingSince: null, ...previousFeedState };
    let failingSince = null;
    if (feedResult.status === "failed") {
        failingSince = previous.failingSince ?? utcDatetimeText(builtAt);
    }
    return { etag: previous.etag, lastModified: previous.lastModified, siteUrl: previous.siteUrl, failingSince, firstSeen, entries };
}

function sourceOf({ feedResult, feedState, entries }) {
    const { feed } = feedResult;
    let reason = null;
    if (feedResult.status === "failed") {
        reason = feedResult.reason;
    }
    const entryCount = entries.filter((entry) => entry.source === feed.name).length;
    return { name: feed.name, url: feed.url, siteUrl: feedState.siteUrl, entryCount, failingSince: feedState.failingSince, reason };
}

async function addSiteIcons({ entries, fetchIcon, outputDirectory }) {
    const homeUrls = [...new Set(entries.map((entry) => siteHomeUrl(entry.link)))];
    const icons = await Promise.all(homeUrls.map(fetchIcon));
    const iconPathByHomeUrl = await writeSiteIcons({ icons, outputDirectory });
    for (const entry of entries) {
        const iconPath = iconPathByHomeUrl.get(siteHomeUrl(entry.link));
        if (iconPath !== undefined) {
            entry.icon = iconPath;
        }
    }
    return { siteCount: homeUrls.length, iconCount: iconPathByHomeUrl.size };
}

export async function buildSite({ feedListPath, builtAt, outputDirectory, fetchIcon = fetchSiteIcon, statePath, feedTimeoutMilliseconds = 10_000 }) {
    const feeds = await readFeedList(feedListPath);
    let previousFeedStates = {};
    if (statePath !== undefined) {
        previousFeedStates = await readStateFile(statePath);
    }
    const { feedResults, downloadedByteCount } = await readAllFeeds({ feeds, feedStates: previousFeedStates, feedTimeoutMilliseconds });

    const previousEntriesByFeed = [];
    const firstSeenByFeed = [];
    const feedStates = {};
    for (const feedResult of feedResults) {
        const { feed } = feedResult;
        const previousFeedState = previousFeedStates[feed.url];
        let firstSeen = previousFeedState?.firstSeen ?? {};
        let entries = previousFeedState?.entries ?? [];
        if (feedResult.status === "ok") {
            firstSeen = firstSeenOfUndatedItems(feedResult.items, firstSeen, builtAt);
            entries = newestFeedEntries({ feed, items: feedResult.items, firstSeen, builtAt });
            previousEntriesByFeed.push([]);
        } else {
            previousEntriesByFeed.push(entries);
        }
        firstSeenByFeed.push(firstSeen);
        feedStates[feed.url] = nextFeedState({ feedResult, previousFeedState, builtAt, firstSeen, entries });
    }

    const rawItemsByFeed = feedResults.map((feedResult) => feedResult.items);
    const entries = selectSiteEntries({ feeds, rawItemsByFeed, previousEntriesByFeed, firstSeenByFeed, builtAt });
    const { siteCount, iconCount } = await addSiteIcons({ entries, fetchIcon, outputDirectory });
    const failures = failuresOf(feedResults);
    const sources = feedResults.map((feedResult) => sourceOf({ feedResult, feedState: feedStates[feedResult.feed.url], entries }));
    await writeSitePages({ entries, builtAt, feedCount: feeds.length, failures, sources, outputDirectory });
    await copyWebFiles({ webDirectory: repositoryWebDirectory, outputDirectory });
    if (statePath !== undefined) {
        await writeStateFile(statePath, feedStates);
    }
    return { feedResults, failures, downloadedByteCount, entryCount: entries.length, siteCount, iconCount };
}

function feedLogLine(feedResult) {
    switch (feedResult.status) {
        case "ok": {
            return `${feedResult.feed.name}: ${feedResult.items.length} items`;
        }
        case "notModified": {
            return `${feedResult.feed.name}: not modified`;
        }
        default: {
            return `${feedResult.feed.name}: failed, ${feedResult.reason}`;
        }
    }
}

async function runFromCommandLine() {
    const { values: options } = parseArgs({
        options: {
            output: { type: "string" },
            state: { type: "string" },
        },
    });
    if (options.output === undefined) {
        console.error("usage: node build/build-site.js --output <folder> [--state <file>]");
        process.exit(2);
    }

    const builtAt = new Date();
    try {
        const { feedResults, failures, downloadedByteCount, entryCount, siteCount, iconCount } = await buildSite({
            feedListPath: repositoryFeedListPath,
            builtAt,
            outputDirectory: options.output,
            statePath: options.state,
        });
        for (const feedResult of feedResults) {
            console.log(feedLogLine(feedResult));
        }
        const notModifiedCount = feedResults.filter((feedResult) => feedResult.status === "notModified").length;
        console.log(`read ${feedResults.length} feeds, ${notModifiedCount} not modified, ${failures.length} failed`);
        if (failures.length > 0) {
            console.log(failureListText(failures, feedResults.length));
        }
        console.log(`downloaded ${downloadedByteCount} bytes of feeds`);
        console.log(`icons for ${iconCount} of ${siteCount} sites`);
        console.log(`wrote ${entryCount} entries to ${options.output} at ${utcDatetimeText(builtAt)}`);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

if (import.meta.main) {
    await runFromCommandLine();
}
