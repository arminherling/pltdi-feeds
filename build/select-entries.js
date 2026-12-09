import { utcDatetimeText } from "../web/js/format.js";

const entriesPerFeed = 5;

function newestFirst(first, second) {
    return second.publishedTime - first.publishedTime;
}

export function selectSiteEntries({ feeds, rawItemsByFeed, builtAt }) {
    const selectedEntries = [];
    feeds.forEach((feed, feedIndex) => {
        const feedEntries = rawItemsByFeed[feedIndex].map((item) => {
            let published = item.published;
            if (published === null) {
                published = builtAt;
            }
            return { title: item.title, link: item.link, source: feed.name, published, publishedTime: published.getTime() };
        });
        feedEntries.sort(newestFirst);
        selectedEntries.push(...feedEntries.slice(0, entriesPerFeed));
    });
    selectedEntries.sort(newestFirst);

    return selectedEntries.map((entry) => ({
        title: entry.title,
        link: entry.link,
        source: entry.source,
        published: utcDatetimeText(entry.published),
    }));
}
