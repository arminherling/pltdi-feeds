import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fetchFeed } from "./fetch-feeds.js";
import { parseFeedText } from "./parse-feed.js";
import { readFeedList } from "./read-feed-list.js";
import { copyWebFiles, writeSitePages } from "./write-site-pages.js";

const repositoryFeedListPath = fileURLToPath(new URL("../feeds.json", import.meta.url));
const repositoryWebDirectory = fileURLToPath(new URL("../web", import.meta.url));

export async function buildSite({ feedListPath, builtAt, outputDirectory }) {
    const [feed, ...skippedFeeds] = await readFeedList(feedListPath);
    const response = await fetchFeed(feed);
    if (response.status !== "ok") {
        throw new Error(`the feed ${feed.url} failed: ${response.reason}`);
    }
    const entries = parseFeedText(response.body.toString("utf8"));
    await writeSitePages({ entries, builtAt, feedCount: 1, outputDirectory });
    await copyWebFiles({ webDirectory: repositoryWebDirectory, outputDirectory });
    return { feed, entryCount: entries.length, skippedFeeds };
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
        const { feed, entryCount, skippedFeeds } = await buildSite({ feedListPath: repositoryFeedListPath, builtAt, outputDirectory: options.output });
        for (const skippedFeed of skippedFeeds) {
            console.warn(`skipped the feed ${skippedFeed.name}, the build reads only the first feed of feeds.json`);
        }
        console.log(`wrote ${entryCount} entries of ${feed.name} to ${options.output} at ${builtAt.toISOString()}`);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

if (import.meta.main) {
    await runFromCommandLine();
}
