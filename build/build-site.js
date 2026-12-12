import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fetchFeed, fetchSiteIcon } from "./fetch-feeds.js";
import { parseFeedBody } from "./parse-feed.js";
import { readFeedList } from "./read-feed-list.js";
import { selectSiteEntries } from "./select-entries.js";
import { siteHomeUrl } from "./web-url.js";
import { copyWebFiles, writeSiteIcons, writeSitePages } from "./write-site-pages.js";
import { utcDatetimeText } from "../web/js/format.js";

const repositoryFeedListPath = fileURLToPath(new URL("../feeds.json", import.meta.url));
const repositoryWebDirectory = fileURLToPath(new URL("../web", import.meta.url));

function failureListText(failures, feedCount) {
    const lines = failures.map((failure) => `${failure.feed.url}: ${failure.reason}`);
    return `${failures.length} of ${feedCount} feeds failed:\n${lines.join("\n")}`;
}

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
                failures.push({ feed: response.feed, reason: error.message });
            }
        } else {
            failures.push({ feed: response.feed, reason: response.reason });
        }
        rawItemsByFeed.push(items);
    }
    if (failures.length === feeds.length) {
        throw new Error(failureListText(failures, feeds.length));
    }
    return { rawItemsByFeed, failures };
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

export async function buildSite({ feedListPath, builtAt, outputDirectory, fetchIcon = fetchSiteIcon }) {
    const feeds = await readFeedList(feedListPath);
    const { rawItemsByFeed, failures } = await readAllFeeds(feeds);
    const entries = selectSiteEntries({ feeds, rawItemsByFeed, builtAt });
    const { siteCount, iconCount } = await addSiteIcons({ entries, fetchIcon, outputDirectory });
    await writeSitePages({ entries, builtAt, feedCount: feeds.length, outputDirectory });
    await copyWebFiles({ webDirectory: repositoryWebDirectory, outputDirectory });
    return { feeds, rawItemsByFeed, failures, entryCount: entries.length, siteCount, iconCount };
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
        const { feeds, rawItemsByFeed, failures, entryCount, siteCount, iconCount } = await buildSite({ feedListPath: repositoryFeedListPath, builtAt, outputDirectory: options.output });
        feeds.forEach((feed, feedIndex) => {
            console.log(`${feed.name}: ${rawItemsByFeed[feedIndex].length} items`);
        });
        console.log(`read ${feeds.length} feeds, ${failures.length} failed`);
        if (failures.length > 0) {
            console.log(failureListText(failures, feeds.length));
        }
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
