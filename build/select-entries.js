import { Parser } from "htmlparser2";
import { utcDatetimeText } from "../web/js/format.js";
import { canonicalLink } from "./web-url.js";

const entriesPerFeed = 50;
const previewCharacterLimit = 320;
const shortestPreviewLength = 20;
const longestDroppedTail = 20;

const blockTags = new Set([
    "br", "p", "div", "li", "tr", "td",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "section", "article", "header",
    "footer", "ul", "ol", "table", "pre",
]);

function isSkippedTag(name) {
    return name === "script" || name === "style";
}

export function toPlainText(html) {
    const parts = [];
    let skippedTagDepth = 0;
    const parser = new Parser({
        onopentagname(name) {
            if (isSkippedTag(name)) {
                skippedTagDepth += 1;
            } else if (blockTags.has(name)) {
                parts.push(" ");
            }
        },
        onclosetag(name) {
            if (isSkippedTag(name)) {
                if (skippedTagDepth > 0) {
                    skippedTagDepth -= 1;
                }
            } else if (blockTags.has(name)) {
                parts.push(" ");
            }
        },
        ontext(text) {
            if (skippedTagDepth === 0) {
                parts.push(text);
            }
        },
    });
    parser.end(html);
    return parts.join("").replace(/\s+/g, " ").trim();
}

function cutWithEllipsis(characters, limit) {
    let cut = limit;
    const lowestCut = Math.max(limit - longestDroppedTail, Math.floor(limit / 2));
    for (let index = limit - 1; index >= lowestCut; index -= 1) {
        if (characters[index] === " ") {
            cut = index;
            break;
        }
    }
    return characters.slice(0, cut).join("").replace(/[ ,;:.\-]+$/, "") + "…";
}

export function formatPreview(text) {
    const joinedText = text.replace(/ ([,.;:!?])(?= |$)/g, "$1");
    const characters = Array.from(joinedText);
    if (characters.length < shortestPreviewLength) {
        return "";
    }
    if (characters.length <= previewCharacterLimit) {
        return joinedText;
    }
    return cutWithEllipsis(characters, previewCharacterLimit);
}

function previewOf(item) {
    let text = toPlainText(item.descriptionHtml);
    if (text === "") {
        text = toPlainText(item.contentHtml);
    }
    return formatPreview(text);
}

function newestFirst(first, second) {
    return second.publishedTime - first.publishedTime;
}

function hasUsableDate(item, builtAt) {
    return item.published !== null && item.published.getTime() <= builtAt.getTime();
}

function publishedOrFirstSeen(item, firstSeenText, builtAt) {
    if (hasUsableDate(item, builtAt)) {
        return item.published;
    }
    if (firstSeenText !== undefined) {
        return new Date(firstSeenText);
    }
    return builtAt;
}

export function firstSeenOfUndatedItems(rawItems, previousFirstSeen, builtAt) {
    const firstSeen = {};
    for (const item of rawItems) {
        if (hasUsableDate(item, builtAt)) {
            continue;
        }
        const key = canonicalLink(item.link);
        firstSeen[key] = previousFirstSeen[key] ?? utcDatetimeText(builtAt);
    }
    return firstSeen;
}

function keepNewestOfEachGroup(candidates, groupKeyOf) {
    const newestByGroupKey = new Map();
    for (const candidate of candidates) {
        const groupKey = groupKeyOf(candidate);
        const newest = newestByGroupKey.get(groupKey);
        if (groupKey !== "" && (newest === undefined || candidate.publishedTime > newest.publishedTime)) {
            newestByGroupKey.set(groupKey, candidate);
        }
    }
    const keptCandidates = new Set(newestByGroupKey.values());
    return candidates.filter((candidate) => groupKeyOf(candidate) === "" || keptCandidates.has(candidate));
}

function linkGroupKey(candidate) {
    return candidate.key;
}

function guidGroupKey(candidate) {
    if (candidate.item === undefined || candidate.item.guid === "") {
        return "";
    }
    return `${candidate.feedIndex}\n${candidate.item.guid}`;
}

function siteEntryOf(candidate) {
    if (candidate.previousEntry !== undefined) {
        return { ...candidate.previousEntry, source: candidate.source, icon: "" };
    }
    return {
        key: candidate.key,
        title: toPlainText(candidate.item.title),
        link: candidate.item.link,
        source: candidate.source,
        published: utcDatetimeText(candidate.published),
        preview: previewOf(candidate.item),
        icon: "",
    };
}

export function selectSiteEntries({ feeds, rawItemsByFeed, previousEntriesByFeed = [], firstSeenByFeed = [], builtAt }) {
    const candidates = [];
    feeds.forEach((feed, feedIndex) => {
        const firstSeen = firstSeenByFeed[feedIndex] ?? {};
        for (const item of rawItemsByFeed[feedIndex]) {
            const key = canonicalLink(item.link);
            const published = publishedOrFirstSeen(item, firstSeen[key], builtAt);
            candidates.push({ item, feedIndex, source: feed.name, key, published, publishedTime: published.getTime() });
        }
        for (const previousEntry of previousEntriesByFeed[feedIndex] ?? []) {
            const published = new Date(previousEntry.published);
            candidates.push({ previousEntry, feedIndex, source: feed.name, key: previousEntry.key, published, publishedTime: published.getTime() });
        }
    });
    const uniqueCandidates = keepNewestOfEachGroup(keepNewestOfEachGroup(candidates, linkGroupKey), guidGroupKey);

    const selectedEntries = [];
    for (let feedIndex = 0; feedIndex < feeds.length; feedIndex += 1) {
        const feedEntries = uniqueCandidates.filter((candidate) => candidate.feedIndex === feedIndex);
        feedEntries.sort(newestFirst);
        selectedEntries.push(...feedEntries.slice(0, entriesPerFeed));
    }
    selectedEntries.sort(newestFirst);

    return selectedEntries.map(siteEntryOf);
}
