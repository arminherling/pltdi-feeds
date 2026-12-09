import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fetchFeed } from "./fetch-feeds.js";
import { parseFeedBody } from "./parse-feed.js";
import { readFeedList } from "./read-feed-list.js";
import { selectSiteEntries } from "./select-entries.js";
import { copyWebFiles, writeSitePages } from "./write-site-pages.js";
import { utcDatetimeText } from "../web/js/format.js";

const repositoryFeedListPath = fileURLToPath(new URL("../feeds.json", import.meta.url));
const repositoryWebDirectory = fileURLToPath(new URL("../web", import.meta.url));

async function readAllFeeds(feeds) {
    const responses = await Promise.all(feeds.map(fetchFeed));
    const rawItemsByFeed = [];
    const failures = [];
    for (const response of responses) {
        let items = [];
        if (response.status === "ok") {
            try {
                items = parseFeedBody(response.body);
            } catch (error) {
                failures.push(`${response.feed.url}: ${error.message}`);
            }
        } else {
            failures.push(`${response.feed.url}: ${response.reason}`);
        }
        rawItemsByFeed.push(items);
    }
    if (failures.length > 0) {
        throw new Error(`${failures.length} of ${feeds.length} feeds failed:\n${failures.join("\n")}`);
    }
    return rawItemsByFeed;
}

export async function buildSite({ feedListPath, builtAt, outputDirectory }) {
    const feeds = await readFeedList(feedListPath);
    const rawItemsByFeed = await readAllFeeds(feeds);
    const entries = selectSiteEntries({ feeds, rawItemsByFeed, builtAt });
    await writeSitePages({ entries, builtAt, feedCount: feeds.length, outputDirectory });
    await copyWebFiles({ webDirectory: repositoryWebDirectory, outputDirectory });
    return { feeds, rawItemsByFeed, entryCount: entries.length };
}

async function runFromCommandLine() {
    const { values: options } = parseArgs({
        options: {
            output: { type: "string" },
        },
    });
    if (options.output === undefined) {
        console.error("usage: node build/build-site.js --output <folder>");
        process.exit(2);
    }

    const builtAt = new Date();
    try {
        const { feeds, rawItemsByFeed, entryCount } = await buildSite({ feedListPath: repositoryFeedListPath, builtAt, outputDirectory: options.output });
        feeds.forEach((feed, feedIndex) => {
            console.log(`${feed.name}: ${rawItemsByFeed[feedIndex].length} items`);
        });
        console.log(`read ${feeds.length} feeds, 0 failed`);
        console.log(`wrote ${entryCount} entries to ${options.output} at ${utcDatetimeText(builtAt)}`);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

if (import.meta.main) {
    await runFromCommandLine();
}
